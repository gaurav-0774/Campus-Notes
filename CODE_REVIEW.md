# CampusNotes — Code Review

> Read-only audit at commit `89ae34d` (`main`). Findings are grouped by severity (**Critical**, **Important**, **Nice to have**), each with file path, line(s), problem, and exact fix.
>
> **Quick security baseline checks that passed:**
> - **Secrets in git:** Clean. Full `git log --all -p` and tracked files contain no `.env`, `.jks`, `.keystore`, `.pem`, `capgo.config.json`, or real API keys/DB credentials (only placeholders in `.env.example`, `README.md`, and `DEPLOY.md`).
> - **Password hash & email leakage:** Clean. `password` is excluded via `toPublicJSON()`, `formatPublicProfile()`, `formatPost()`, `formatComment()`, `formatAdminUser()`, and `.select("-password")` in auth middleware. `email` is returned only to the authenticated owner (`/auth/*`, `/users/me`) and to admins (`GET/PATCH /api/admin/users*`).
> - **Admin route protection:** All `/api/admin/*` routes sit behind `router.use(requireAuth, requireAdmin)`.
> - **Ownership checks:** `PUT /api/posts/:id`, `PATCH /api/posts/:id/archive`, `DELETE /api/posts/:id` verify `post.uploader.equals(req.user._id)`; `DELETE /api/comments/:id` verifies author or post owner.
> - **Upload validation:** Multer enforces 10 MB (posts) / 2 MB (avatars), extension + declared MIME check, **and** binary magic-byte inspection (`detectMimeFromBuffer`) for PDF/JPG/PNG/WEBP, overriding `req.file.mimetype` with the detected type.
> - **Mongo operator injection & regex escaping:** `sanitizeInputs` strips `$`, `.`, and prototype keys; `escapeRegex` is applied to search filters.
> - **XSS:** No `dangerouslySetInnerHTML`, `innerHTML`, or `eval` found in client code.

---

## Critical

### 1. `GET /api/posts/:id/download` bypasses `isArchived` / `isHidden` access control (and buffers whole file in RAM)
- **File:** [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L664-L715)
- **Category:** Security + Bugs + Performance
- **Problem:**
  1. Unlike `GET /api/posts/:id` (lines 257–289) and `GET /api/posts/:id/comments` (lines 576–599), `GET /api/posts/:id/download` has **no `optionalAuth`** and **does not check `post.isArchived` or `post.isHidden`**. Any anonymous user with a post ID can download copyrighted, inappropriate, auto-hidden, or owner-archived attachments.
  2. It omits `ensureDbReady(res)`, so when MongoDB is disconnected it hangs until Mongoose times out and returns `500` instead of `503`.
  3. It loads the entire remote Cloudinary file (up to 10 MB per request) into Node heap via `remoteResponse.arrayBuffer()` + `Buffer.from()` with no timeout, risking OOM under concurrent downloads on Render's free tier.
  4. No URL hostname allowlist before `fetch(post.fileUrl)` (defense-in-depth against SSRF if DB data were ever tampered with).
- **Exact Fix:**
  Add `optionalAuth`, `ensureDbReady(res)`, visibility authorization, an allowed Cloudinary host check with timeout, and stream the remote response instead of buffering it:
  ```js
  import { Readable } from "stream";

  router.get("/:id/download", optionalAuth, async (req, res, next) => {
    try {
      if (!ensureDbReady(res)) return;
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(404).json({ message: "Post not found." });
      }

      const post = await Post.findById(req.params.id).lean();
      if (!post) {
        return res.status(404).json({ message: "Post not found." });
      }

      const isOwner = Boolean(
        req.user && post.uploader && String(post.uploader) === String(req.user._id)
      );
      const isAdmin = req.user?.role === "admin";
      if ((post.isArchived || post.isHidden) && !isOwner && !isAdmin) {
        return res.status(404).json({ message: "Post not found." });
      }

      if (post.storage === "local") {
        const safeName = path.basename(post.fileUrl);
        const localPath = path.join(UPLOADS_DIR, safeName);
        await fs.access(localPath);
        return res.download(localPath, post.fileName);
      }

      const parsedUrl = new URL(post.fileUrl);
      if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname.endsWith(".cloudinary.com")) {
        return res.status(502).json({ message: FRIENDLY_SERVER_ERROR });
      }

      const remoteResponse = await fetch(parsedUrl, {
        signal: AbortSignal.timeout(30000),
      });
      if (!remoteResponse.ok || !remoteResponse.body) {
        return res.status(502).json({ message: FRIENDLY_SERVER_ERROR });
      }

      const fallbackName = String(post.fileName || "campusnotes-file").replace(
        /["\\;\r\n]/g,
        "_"
      );
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Content-Length");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(post.fileName || fallbackName)}`
      );
      res.setHeader("Content-Type", post.mimeType || "application/octet-stream");
      const contentLength = remoteResponse.headers.get("content-length");
      if (contentLength) res.setHeader("Content-Length", contentLength);

      return Readable.fromWeb(remoteResponse.body).pipe(res);
    } catch (error) {
      if (error.code === "ENOENT") {
        return res.status(404).json({ message: "Not found" });
      }
      return next(error);
    }
  });
  ```
  *(Note: if `GET /api/posts/:id/download` stays public for visible posts, native/web `<a href>` downloads continue to work seamlessly; for owners/admins downloading their own archived/hidden posts via browser link, fetch with the `Authorization` header as a Blob or issue a short-lived signed download token.)*

### 2. Service worker caches authenticated `/api/posts/*` responses (including private `/api/posts/mine` and archived/hidden posts) across users
- **File:** [vite.config.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/vite.config.js#L48-L65)
- **Category:** Security + Offline/PWA
- **Problem:**
  1. `url.pathname.startsWith("/api/posts")` matches **`/api/posts/mine?status=active`**, **`/api/posts/mine?status=archived`**, **`/api/posts/:id`** (including archived/hidden posts viewed by owner/admin), and **`/api/posts/:id/comments`**.
  2. Workbox `StaleWhileRevalidate` keys Cache Storage (`campusnotes-api-posts`) by URL only, ignoring the `Authorization` header. On a shared browser/device, User B can receive User A's cached private archived posts, hidden posts, and personalized `isLiked` / `isSaved` flags.
  3. `statuses: [0, 200]` permits caching opaque (`status 0`) responses.
  4. `StaleWhileRevalidate` returns stale feed data after likes, edits, archives, deletes, or uploads until background revalidation finishes.
- **Exact Fix:**
  Stop caching authenticated/private routes in Workbox (the app already caches default public feed pages in IndexedDB via `offlineDb.js`). Either remove the `runtimeCaching` entry completely, or restrict it strictly to unauthenticated public list requests using `NetworkFirst` and `statuses: [200]` (and clear the cache on logout):
  ```js
  runtimeCaching: [
    {
      urlPattern: ({ url, request }) =>
        request.method === "GET" &&
        url.pathname === "/api/posts" &&
        !request.headers.get("authorization"),
      handler: "NetworkFirst",
      options: {
        cacheName: "campusnotes-api-posts-public",
        networkTimeoutSeconds: 8,
        expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 },
        cacheableResponse: { statuses: [200] },
      },
    },
  ],
  ```

### 3. Admin "Delete user" deletes Cloudinary/local files **before** the database transaction commits
- **File:** [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L706-L802)
- **Category:** Data Integrity + Bugs
- **Problem:** `fileMetasToDelete` is permanently deleted from Cloudinary/disk at lines 708–715 **before** `runInOptionalTransaction(...)` runs at line 717. If MongoDB throws a transient error, loses connection, or aborts the transaction, the user and all of their posts remain in MongoDB pointing to permanently deleted 404 files/avatars.
- **Exact Fix:**
  Commit the MongoDB cascade deletion **first**, and delete stored files only **after** `runInOptionalTransaction` resolves (logging failures or recording them in a cleanup queue/field for retry):
  ```js
  // 1. Run DB transaction first (atomic on Atlas replica set)
  await runInOptionalTransaction(async (session) => {
    // ...steps a) through e) unchanged...
  });

  // 2. Delete stored files only after DB commit succeeds (with bounded concurrency)
  const CONCURRENCY = 5;
  for (let i = 0; i < fileMetasToDelete.length; i += CONCURRENCY) {
    const batch = fileMetasToDelete.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(batch.map((meta) => deleteStoredFile(meta)));
    for (const r of results) {
      if (r.status === "rejected") {
        console.error("[Admin Delete User File]", r.reason);
      }
    }
  }
  ```

### 4. `network_security_config.xml` is never attached in `AndroidManifest.xml` (cleartext HTTP allowed on Android 8.0–8.1)
- **File:** [AndroidManifest.xml](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/src/main/AndroidManifest.xml#L3-L9), [network_security_config.xml](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/src/main/res/xml/network_security_config.xml#L1-L4), [variables.gradle](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/variables.gradle#L2)
- **Category:** Security (Android)
- **Problem:** `network_security_config.xml` defines `<base-config cleartextTrafficPermitted="false" />`, and `DEPLOY.md` states cleartext HTTP is disabled. However, `AndroidManifest.xml` never references `android:networkSecurityConfig="@xml/network_security_config"` (nor `android:usesCleartextTraffic="false"`). Because `minSdkVersion = 26`, Android 8.0 (API 26) and 8.1 (API 27) devices allow cleartext HTTP by default.
- **Exact Fix:**
  Add `android:networkSecurityConfig` and `android:usesCleartextTraffic="false"` to `<application>` in `client/android/app/src/main/AndroidManifest.xml`:
  ```xml
  <application
      android:allowBackup="false"
      android:usesCleartextTraffic="false"
      android:networkSecurityConfig="@xml/network_security_config"
      android:icon="@mipmap/ic_launcher"
      android:label="@string/app_name"
      android:roundIcon="@mipmap/ic_launcher_round"
      android:supportsRtl="true"
      android:theme="@style/AppTheme">
  ```
  *(Setting `android:allowBackup="false"` also prevents ADB/cloud backups from extracting WebView `localStorage` containing the JWT token — see Important #22.)*

---

## Important

### 5. IndexedDB `feed_cache` and Workbox caches are not cleared on logout / auth expiry
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L295-L316) and [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L1212-L1228)
- **Category:** Security + Offline/PWA + Bugs
- **Problem:**
  1. `handleLogout()` (lines 1212–1228) does **not** clear IndexedDB `feed_cache` (which can hold cached `post_${id}` details of archived/hidden posts viewed by an owner/admin, plus personalized `isLiked`/`isSaved` flags on `page_1`/`page_2`), nor does it delete Workbox Cache Storage.
  2. `handleLogout()` also fails to reset `commentSheetPost`, `sheetComments`, `editingPost`, `deletingPost`, `reportTarget`, `publicUser`, `publicPosts`, `detailPost`, `pendingPath`, and `authPrompt` (unlike `subscribeAuthExpired` which clears modals/sheet).
  3. On a shared device, downloaded `offline_posts` blobs also remain readable to the next user unless explicitly cleared or scoped by user.
- **Exact Fix:**
  Add `clearFeedCache()` in `client/src/utils/offlineDb.js`:
  ```js
  export async function clearFeedCache() {
    const db = await getDb();
    await db.clear(STORE_FEED_CACHE);
  }
  ```
  Share a single `clearSessionState()` helper between `handleLogout` and `subscribeAuthExpired` in `App.jsx` that clears all modal/sheet/detail/public-profile state, calls `clearFeedCache()`, and removes any Workbox API cache (`caches?.delete("campusnotes-api-posts")` / `"campusnotes-api-posts-public"`). Decide explicitly whether `offline_posts` should be cleared on logout or scoped per `userId` (or prompt the user on logout).

### 6. Opening `/post/:id` online overwrites cached comments with `[]`
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L757)
- **Category:** Bugs + Offline/PWA
- **Problem:** `loadPostDetailData()` runs `await savePostDetailCache(postData.post, [])`, wiping any previously cached comments for that post every time the user visits `/post/:id` online. When they later go offline and open the Comments bottom sheet, cached comments are gone.
- **Exact Fix:**
  Preserve existing cached comments in `offlineDb.js` or read them before saving:
  ```js
  const existingCache = await getCachedPostDetail(postData.post.id);
  await savePostDetailCache(postData.post, existingCache?.comments || []);
  ```

### 7. Non-string input accepted on password change, comments, and reports (`String(obj)` -> `"[object Object]"`)
- **File:** [users.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/users.js#L216-L243), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L510-L511), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L625), [comments.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/comments.js#L30-L31)
- **Category:** Security (Input Validation)
- **Problem:** `PUT /api/users/me/password` checks `!currentPassword || !newPassword` and calls `String(newPassword)`. Passing `{ newPassword: { foo: 1 } }` evaluates to `"[object Object]"` (length 15 >= 6) and sets the user's password to that literal string. Same pattern on `note` and `text` in report/comment routes.
- **Exact Fix:**
  Enforce `typeof ... === "string"` explicitly on all fields:
  ```js
  const currentPassword = typeof req.body.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = typeof req.body.newPassword === "string" ? req.body.newPassword : "";
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: "Current password and new password are required." });
  }
  if (newPassword.length < 6 || newPassword.length > 72) {
    return res.status(400).json({ message: "New password must be between 6 and 72 characters long." });
  }
  ```
  *(Capping at 72 chars also matches bcrypt's 72-byte limit.)* Replace `String(req.body.note || "").trim()` / `String(req.body.text || "").trim()` with `asTrimmedString(...)` from `formatters.js`.

### 8. Missing stricter rate limits on password change, avatar upload, comments, reports, and downloads
- **File:** [users.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/users.js#L68-L73), [users.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/users.js#L212), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L496), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L612), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L664), [comments.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/comments.js#L11)
- **Category:** Security (Rate Limiting)
- **Problem:** All these routes only inherit the global `500 req / 15 min` `apiLimiter`:
  - `PUT /api/users/me/password` allows 500 current-password guesses per 15 min.
  - `PUT /api/users/me` allows 500 × 2 MB Cloudinary avatar uploads per 15 min.
  - `POST /api/posts/:id/comments`, `POST /api/posts/:id/report`, and `POST /api/comments/:id/report` allow high-rate spam/abuse.
  - `GET /api/posts/:id/download` allows hammering Render + Cloudinary bandwidth.
- **Exact Fix:**
  Apply existing `authLimiter` to `PUT /api/users/me/password`, `uploadLimiter` to `PUT /api/users/me`, and add a dedicated `interactionLimiter` (e.g., 60 / 15 min keyed by `req.user?._id || req.ip` for authenticated routes) on comments, reports, and downloads.

### 9. JWT hardening: no algorithm pin, no token invalidation on password change, no `JWT_SECRET` length check
- **File:** [auth.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/middleware/auth.js#L33-L57), [auth.js (route)](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/auth.js#L13-L19), [index.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L228-L233)
- **Category:** Security (JWT)
- **Problem:**
  1. `jwt.verify(token, secret)` does not pin `algorithms: ["HS256"]`.
  2. When a user changes their password (`PUT /api/users/me/password`), previously issued 7-day JWTs remain valid.
  3. If a malformed JWT contains a non-ObjectId `decoded.userId`, `User.findById` throws a `CastError` which falls through to the global handler and returns `404 Not found` instead of `401`.
  4. Startup does not check `JWT_SECRET` minimum length (e.g., `>= 32` chars).
- **Exact Fix:**
  - Add `passwordChangedAt: { type: Date, default: null }` to `User`, set it on password change, and reject tokens where `decoded.iat * 1000 < user.passwordChangedAt.getTime()`.
  - Verify `jwt.verify(token, secret, { algorithms: ["HS256"] })` and check `mongoose.Types.ObjectId.isValid(decoded.userId)` before `User.findById`, returning `401` if invalid.
  - Enforce `process.env.JWT_SECRET.trim().length >= 32` on startup in production.

### 10. Unbounded search terms & full collection scans on `GET /api/posts` (ignores `post_text_search` index)
- **File:** [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L59-L119), [Post.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/Post.js#L119-L122)
- **Category:** Security (DoS) + Data + Performance
- **Problem:**
  1. `?search=` has no length or term-count limit. Passing 500 space-separated words creates a 500-clause `$and` with 1,500 `$regex` scans across the whole collection.
  2. `Post` declares a text index `post_text_search` (`title`, `subject`, `tags`) that is **never used**, wasting Atlas storage and write overhead.
  3. `GET /api/posts` re-runs 3 `Post.distinct(...)` queries on **every** page load, search keystroke, and `Load more` pagination call.
  4. `page` has no upper bound (huge `?page=99999999` triggers massive `skip` scans).
- **Exact Fix:**
  - Cap `search` length (e.g., `.slice(0, 100)`), cap terms to `.slice(0, 6)`, and cap `page` (e.g., `Math.min(1000, ...)`).
  - Either switch search to `{ $text: { $search: search } }` or drop the unused `post_text_search` index (substring matching via regex vs word-stemmed `$text` is a UX choice).
  - Run `Post.distinct(...)` only when `page === 1` and cache results in memory for 60 s (invalidate on post create/edit/archive/delete/hide).

### 11. Missing MongoDB indexes & inconsistent `syncIndexes()`
- **File:** [User.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/User.js#L71-L76), [Post.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/Post.js#L52-L57), [Comment.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/Comment.js#L5-L15), [Report.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/Report.js#L49-L54), [index.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L236-L242)
- **Category:** Data + Performance
- **Problem:**
  - `User`: missing indexes on `savedPosts` (full scan on every bookmark/post delete) and `createdAt` (used by `GET /api/admin/users` sort).
  - `Post`: missing index on `likes` (full scan during admin delete user), and no indexes on `course`, `year`, `subject`, `type` for feed filters.
  - `Comment`: missing index on `author` (used in `GET /api/admin/users` aggregation and `DELETE /api/admin/users/:id`); `{ post: 1 }` is redundant with `{ post: 1, createdAt: -1 }`.
  - `Report`: missing index on `reporter` (used in `DELETE /api/admin/users/:id`) and compound `{ status: 1, createdAt: -1 }` (used in `GET /api/admin/reports`).
  - `server/src/index.js:238` only calls `syncIndexes()` on `Post` and `Report`, omitting `User`, `Comment`, and `AdminLog`.
- **Exact Fix:**
  Add the missing indexes in the respective schemas, remove the redundant `index: true` on `Comment.post`, and include all models in `syncIndexes()` (or manage indexes via migration in production).

### 12. Malformed URL percent-encoding crashes the app on startup
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L101-L108)
- **Category:** Bugs & Edge Cases
- **Problem:** `parseRoute()` calls `decodeURIComponent(userMatch[1])` and `decodeURIComponent(postMatch[1])` without a `try/catch`. Visiting `/post/%ZZ` or `/user/%E0%A4%A` throws `URIError` synchronously inside `useState`, crashing into `ErrorBoundary`.
- **Exact Fix:**
  ```js
  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  const userMatch = cleanPath.match(/^\/user\/([^/]+)$/);
  if (userMatch) {
    const userId = safeDecode(userMatch[1]);
    return userId ? { name: "public-profile", userId } : { name: "not-found" };
  }
  const postMatch = cleanPath.match(/^\/post\/([^/]+)$/);
  if (postMatch) {
    const postId = safeDecode(postMatch[1]);
    return postId ? { name: "post-detail", postId } : { name: "not-found" };
  }
  ```

### 13. Race conditions & broken optimistic rollbacks in `App.jsx`
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L1413-L1850)
- **Category:** Bugs & Edge Cases
- **Problem:**
  1. `handleToggleLike`, `handleToggleSave`, `handleEditPostSave`, `handleToggleArchive`, `handleConfirmDelete`, and `handleDeleteComment` snapshot entire arrays before `await` and restore the full snapshot on error. If two requests overlap (e.g., liking Post A and Post B quickly) and A fails, B's succeeded update is silently reverted.
  2. `commentSheetPost` is not rolled back in `handleToggleLike`, `handleToggleSave`, or `handleEditPostSave`; `myActivePosts`, `myArchivedPosts`, and `publicPosts` are not rolled back in `handleDeleteComment`.
  3. `handleEditPostSave` (line 1640) calls `setEditingPost(null)` **before** `await updatePost(...)`, making `EditPostModal`'s `saving` spinner and inline error banner completely dead code. Same for `handleConfirmDelete` (line 1810) setting `setDeletingPost(null)` before `await deletePost(...)`, so `deleteLoading` never displays.
- **Exact Fix:**
  On failure, revert **only the specific affected `post.id` / `comment.id`** using functional state updates (`setPosts(prev => ...)`), include `commentSheetPost` and all post lists in rollback, and close `EditPostModal` / `ConfirmModal` only after the request resolves (keeping errors inline on failure).

### 14. Reconnecting online (`online` event) unmounts the current page and discards form drafts
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L896-L955)
- **Category:** Bugs & Edge Cases
- **Problem:** Every browser `online` event calls `initializeApp()`, which calls `setAuthChecking(true)` (line 897). That replaces the entire app shell with `"Loading CampusNotes..."` and unmounts whichever page the user is on (losing unsaved text in `UploadForm`, `ProfilePage` edit form, or `CommentSheet`).
- **Exact Fix:**
  Add a `{ silent = false }` parameter to `initializeApp`: when triggered by the `online` event while already initialized, skip `setAuthChecking(true)` and validate `/auth/me` silently in the background.

### 15. `loadFeed` offline fallback skips local filtering
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L550-L558)
- **Category:** Bugs & Edge Cases + Offline/PWA
- **Problem:** When `fetchPosts` throws `ApiUnreachableError` while offline, the fallback calls `setPosts(cached.posts)` directly without running `filterOfflinePostsLocally(...)` (unlike line 493), showing unfiltered posts when search/filters are active.
- **Exact Fix:**
  ```js
  const filtered = filterOfflinePostsLocally(cached.posts, {
    search,
    activeFilters,
    activeSort,
  });
  setPosts(filtered);
  setFeedTotal(filtered.length);
  setFeedHasMore(false);
  ```

### 16. Capgo `"App updated"` toast fires on `"set"` (before restart) and suppresses the post-restart toast
- **File:** [native.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/native.js#L26-L78)
- **Category:** Bugs & Edge Cases (OTA)
- **Problem:** `maybeNotifyApplied` records `bundle.id` in `localStorage` and calls `onAppUpdated()` on the `"set"` event (which happens when Capgo stages a bundle for the *next* app launch), **as well as** inside `notifyAppReady()`. Firing on `"set"` tells users the app has updated before it actually reloads, and prevents the toast from showing once the new bundle actually boots.
- **Exact Fix:**
  Remove the `maybeNotifyApplied(event.data?.bundle)` call from the `"set"` event handler and call it **only** after `CapacitorUpdater.notifyAppReady()` resolves on the freshly booted bundle (or label `"set"` separately as `"Update downloaded — restarts next time you open the app"`).

### 17. Admin search race condition + missing pagination on `/admin/posts` and `/admin/users` + orphaned pending report mismatch
- **File:** [AdminPage.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/AdminPage.jsx#L106-L150), [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L172-L202), [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L374-L379), [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L510-L515)
- **Category:** Bugs + Data
- **Problem:**
  1. `AdminPage.jsx` has no request ID guard in `loadPosts`/`loadUsers` — typing quickly can let an older search response overwrite a newer one.
  2. `GET /api/admin/posts` and `GET /api/admin/users` hardcode `.limit(100)` with no pagination, hiding older posts/users once the app exceeds 100 entries.
  3. `GET /api/admin/reports` silently drops reports where `rep.post` or `rep.comment` is `null` (deleted externally), while `GET /api/admin/stats` still counts them in `pendingReports`.
  4. `PATCH /api/admin/reports/:id` (`action: "ban_uploader"`) and `PATCH /api/admin/users/:id/ban` allow banning **other admins** (unlike `DELETE /api/admin/users/:id`, which blocks deleting admins).
  5. `PATCH /api/admin/reports/:id` (`action: "dismiss"`) unconditionally unhides the post even if an admin had manually hidden it for another reason.
- **Exact Fix:**
  Add `postsReqIdRef` / `usersReqIdRef` guards in `AdminPage.jsx`; add `page` / `limit` pagination to admin posts/users endpoints; filter/clean orphaned reports (or include `post: { $ne: null }` / delete reports on comment/post delete consistently in both user and admin delete paths); require demotion before banning another admin; track `autoHidden: Boolean` or only unhide on dismiss when `hiddenReason` starts with `"Auto-hidden"`.

### 18. `usePwaInstall` fails to clear spent `deferredPrompt` after user dismisses native prompt
- **File:** [usePwaInstall.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/usePwaInstall.js#L103-L115)
- **Category:** Bugs & Edge Cases (PWA)
- **Problem:** Calling `deferredPrompt.prompt()` consumes the browser's `BeforeInstallPromptEvent` permanently. If the user clicks **Cancel** (`outcome === "dismissed"`), `deferredPrompt` stays non-null, so clicking `"Install app"` later from `/profile` calls `.prompt()` again, throws, and shows a fallback message.
- **Exact Fix:**
  Clear `setDeferredPrompt(null)` unconditionally after `await deferredPrompt.userChoice`:
  ```js
  const choice = await deferredPrompt.userChoice;
  setDeferredPrompt(null);
  if (choice?.outcome === "accepted") {
    setIsInstalled(true);
    return "accepted";
  }
  return "dismissed";
  ```

### 19. N+1 DB updates inside `DELETE /api/admin/users/:id` transaction + non-atomic like/save toggles
- **File:** [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L737-L760), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L421-L492)
- **Category:** Performance + Bugs (Race Conditions)
- **Problem:**
  1. `DELETE /api/admin/users/:id` runs 2 sequential `Post.updateOne` calls per post inside a `for` loop inside a MongoDB transaction — if a user commented on hundreds of posts, the transaction can time out. Line 757 also scans all posts with `likesCount < 0` instead of scoping to affected post IDs.
  2. `POST /api/posts/:id/like` and `POST /api/posts/:id/save` read first, then update, then conditionally `await post.save()`, creating race windows on rapid double-taps.
- **Exact Fix:**
  Use `Post.bulkWrite(...)` with `updateOne` ops (including aggregation pipeline updates `[{ $set: { commentsCount: { $max: [0, { $subtract: ["$commentsCount", decrementBy] }] } } }]`) to decrement and clamp in one batch. For likes/saves, use atomic aggregation pipeline updates or recompute `likesCount` via `Post.findByIdAndUpdate` with `$size: "$likes"`.

### 20. Missing security headers on Vercel frontend & unnecessary `credentials: true` + `http://localhost` in production CORS
- **File:** [vercel.json](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/vercel.json#L1-L41), [index.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L50-L85)
- **Category:** Security (CORS & Headers)
- **Problem:**
  1. `client/vercel.json` defines no security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `X-Frame-Options` / `Content-Security-Policy`, `Permissions-Policy`).
  2. `server/src/index.js:50-54` allows `http://localhost` even when `NODE_ENV=production` (Capacitor Android uses `https://localhost` since `androidScheme: "https"`).
  3. `cors({ credentials: true })` is unnecessary because the API uses `Authorization: Bearer` headers, never cookies.
- **Exact Fix:**
  Add baseline headers on `source: "/(.*)"` in `client/vercel.json` (ensuring `img-src`, `connect-src`, and `frame-src` allow your Render API, Cloudinary, and `blob:` URLs for offline PDFs/images). Remove `http://localhost` from production `androidWebViewOrigins` and set `credentials: false`.

### 21. Unoptimized images & large monolithic bundle (no code splitting)
- **File:** [PostCard.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/PostCard.jsx#L265-L271), [Avatar.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/Avatar.jsx#L21-L27), [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L33-L49)
- **Category:** Performance
- **Problem:**
  1. Feed images and avatars load original full-resolution Cloudinary assets (up to 10 MB for note images, 2 MB for avatars) without Cloudinary resize/format transforms (`f_auto,q_auto,w_800` or `w_128,h_128,c_fill`). `PostCard` images also omit `aspect-ratio` / dimensions, causing layout shift (CLS).
  2. Every page (`AdminPage` 900 lines, `ProfilePage` 668 lines, `OfflinePage` 297 lines, `UploadForm` 337 lines) is eagerly imported into the main bundle.
- **Exact Fix:**
  Add a `getOptimizedImageUrl(url, transform)` helper injecting `/upload/f_auto,q_auto,w_800/` (for post previews) and `/upload/f_auto,q_auto,w_128,h_128,c_fill/` (for avatars) for Cloudinary URLs. Wrap heavy routes (`AdminPage`, `OfflinePage`, `UploadForm`, `ProfilePage`) with `React.lazy()` + `<Suspense>`.

### 22. `AndroidManifest.xml` permissions, `file_paths.xml`, and unverified R8/ProGuard release rules
- **File:** [AndroidManifest.xml](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/src/main/AndroidManifest.xml#L35-L44), [file_paths.xml](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/src/main/res/xml/file_paths.xml#L1-L7), [build.gradle](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/build.gradle#L25-L27), [proguard-rules.pro](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/proguard-rules.pro#L1-L21)
- **Category:** Security + Reliability (Android)
- **Problem:**
  1. `AndroidManifest.xml` declares `CAMERA` and `READ_MEDIA_IMAGES` even though the app uses standard HTML `<input type="file">` and no `@capacitor/camera` plugin.
  2. `file_paths.xml` exposes root paths (`path="."`) for `external-path`, `cache-path`, `files-path`, and `external-files-path` instead of restricting to `campusnotes-share/`.
  3. Release builds enable `minifyEnabled true` with an empty default `proguard-rules.pro` — unverified whether R8 strips anything needed by `@capgo/capacitor-updater` or Capacitor plugins.
  4. `MainActivity.java:12` calls `EdgeToEdge.enable(this)` while `capacitor.config.json:24` sets `StatusBar.overlaysWebView: false` — potentially conflicting on Android 15–16 (`targetSdkVersion = 37`).
- **Exact Fix:**
  Remove unneeded permissions (test camera/file picker on Android 12–16 first), narrow `file_paths.xml` to `<cache-path name="share" path="campusnotes-share/" />` (plus Documents if needed), and test a signed release APK on a real device to verify R8 and edge-to-edge/status-bar insets.

---

## Nice to Have

### 23. `ota-upload.mjs` passes `CAPGO_API_KEY` via CLI argument (`--apikey`)
- **File:** [ota-upload.mjs](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/scripts/ota-upload.mjs#L30-L43)
- **Problem:** Passing `--apikey <key>` exposes the key in OS process listings (`ps`). Also invokes `npx --yes @capgo/cli@8.132.3` dynamically.
- **Exact Fix:** Install `@capgo/cli` as a pinned `devDependency` and check whether the CLI accepts an env var (e.g. `CAPGO_API_KEY`) or stdin/config file (**unverified** which env name `@capgo/cli@8.132.3` reads).

### 24. `offlineDb.js` memoizes a failed `openDB` promise forever
- **File:** [offlineDb.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/offlineDb.js#L13-L35)
- **Problem:** If `openDB()` rejects once, `dbPromise` stays rejected for the lifetime of the tab.
- **Exact Fix:** Attach `.catch((err) => { dbPromise = null; throw err; })` and reset `dbPromise = null` inside the `blocking()`/`terminated()` callbacks.

### 25. Cloudinary Admin `usage()` called uncached on every `/api/admin/stats` load; `512 MB` DB limit hardcoded
- **File:** [admin.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L74-L120)
- **Problem:** `cloudinary.api.usage()` is rate-limited by Cloudinary (Admin API hourly quota) and called on every Admin Panel visit; MongoDB limit is hardcoded to `512 * 1024 * 1024`.
- **Exact Fix:** Cache `getCloudinaryUsage()` in memory for 5 minutes and read `MONGO_STORAGE_LIMIT_MB` from env (defaulting to `512`).

### 26. `POST /api/posts/:id/report` allows reporting an already-hidden post; `POST /api/comments/:id/report` ignores archived/hidden parent posts
- **File:** [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L502-L505), [comments.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/comments.js#L19-L22)
- **Problem:** Minor moderation edge cases when someone hits the API directly by ID.
- **Exact Fix:** Return `404` on `POST /api/posts/:id/report` if `post.isHidden`, and fetch the parent `Post` in `POST /api/comments/:id/report` to return `404` if archived/hidden.

### 27. `formatPost` exposes internal storage metadata publicly
- **File:** [formatters.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/utils/formatters.js#L121-L132)
- **Problem:** Every public post response includes `storage`, `cloudinaryPublicId`, `cloudinaryResourceType`, and `hiddenReason`, none of which the client reads.
- **Exact Fix:** Omit `storage`, `cloudinaryPublicId`, `cloudinaryResourceType` from `formatPost()`, and include `hiddenReason` only when the viewer is the owner or an admin.

### 28. `multer` limit error detection relies on URL substring check; weak `User.email` regex; `fileName` stored unsanitized
- **File:** [index.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L146-L152), [User.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/User.js#L18), [posts.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/posts.js#L217)
- **Problem:** `req.originalUrl?.includes("/users/me")` is fragile; `/^\S+@\S+\.\S+$/` accepts `a@b.c`; `req.file.originalname` is persisted verbatim without length/control-char stripping.
- **Exact Fix:** Check `err.field === "avatar"` for the 2 MB error message; tighten email validation; truncate/strip control chars from `req.file.originalname` before saving.

### 29. Duplicated code, dead code, missing tests & documentation drift
- **Dead / unused exports & CSS:**
  - `checkApiHealth()` in [health.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/api/health.js#L56) — never imported.
  - `getOfflinePostIds()` in [offlineDb.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/offlineDb.js#L95) — never imported.
  - Unused CSS classes in [index.css](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/index.css#L243): `.composer-strip` (line 243), `.clear-all-btn` (line 496), `.empty-comments-text` (line 1892).
  - Unused backend endpoint `DELETE /api/users/me/avatar` ([users.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/users.js#L176-L209)) — client uses `PUT /api/users/me` with `removeAvatar: "true"`.
  - Unused params: `_actionLabel` (`posts.js:33`), `_mimeType` (`cloudinary.js:29`); dead `image/gif` branch (`storage.js:20`); identical ternary branches `mimeType === "application/pdf" ? ["image", "raw"] : ["image", "raw"]` (`cloudinary.js:68-72`).
- **Duplicated logic:**
  - `escapeRegex` (`posts.js:29`, `admin.js:18`).
  - `deletePostAndRelated` (`admin.js:22`) vs inline delete (`posts.js:380`).
  - `YEAR_OPTIONS` / `DEFAULT_YEARS` across `AuthForm.jsx`, `UploadForm.jsx`, `ProfilePage.jsx`, `FeedControls.jsx`.
  - `formatBytes` / `formatStorageBytes` / `formatFileSize` across 5 components.
  - `formatMemberSince` in `ProfilePage.jsx` & `PublicProfilePage.jsx`.
  - `REPORT_REASONS` in `Report.js` & `ReportModal.jsx`.
  - Custom window events (`campusnotes:toast`) in `OfflinePage`, `PostCard`, `PostDetailPage` vs `onToast` prop in `AdminPage`.
- **Architecture & quality:**
  - `App.jsx` (2,394 lines), `index.css` (2,313 lines), `AdminPage.jsx` (900 lines), `admin.js` (812 lines), `posts.js` (718 lines) would benefit from splitting into feature hooks/contexts and server controllers/services.
  - `AdminPage.jsx:497` silently caps displayed report notes at `.slice(0, 3)` with no `"+N more"` indicator.
  - `AdminLog` has no read endpoint (`GET /api/admin/logs`) to review deletions in the UI.
  - `CommentSheet`, `ConfirmModal`, `EditPostModal`, `ReportModal` lack focus trapping/restoration for keyboard/screen-reader accessibility.
  - `confirmAction` / `logoutModalOpen` / `confirmClearOpen` are not wired into Android's `registerAndroidBackHandler` (`App.jsx:351-377`).
  - No automated test suite, ESLint, or Prettier configured.
  - **Doc mismatches:** `README.md:140` says `/api/health` returns `{"status":"ok","db":"connected"}` (actually `{"status":"ok"}`); `README.md` folder tree omits `android/`, `CommentSheet.jsx`, `AdminLog.js`, `ota-upload.mjs`, `usePwaInstall.js`, etc.; `README.md` Android section gives Windows PowerShell commands only; `DEPLOY.md` uses two different Render URLs (`campusnotes-api.onrender.com` vs `campus-notes-1500.onrender.com`).
  - **Fix:** Extract shared `constants.js`/`format.js` helpers, remove dead code/CSS, unify `onToast` props, add Vitest/Supertest smoke tests for auth/ownership/download/delete-user cascade, and update `README.md` & `DEPLOY.md`.

### 30. Minor edge cases in `syncOutbox`, `handleRetryOutboxItem`, and `FeedControls`
- **File:** [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L797-L865), [App.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L1268-L1308), [FeedControls.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/FeedControls.jsx#L178)
- **Problem:**
  1. `handleUploaded` and `syncOutbox` prepend newly uploaded posts to `posts` even when search/filters or `sort=likes` are active (flashing briefly until refetch on `/`).
  2. `handleRetryOutboxItem` lacks a per-item ref lock to prevent double-submitting if tapped twice before re-render.
  3. `FeedControls` hides active filter chips while the drawer is expanded (`!filtersExpanded && chips.length > 0`).
  4. `pendingPath` in `App.jsx:1197` isn't cleared if the user cancels auth and navigates elsewhere before logging in later.
- **Exact Fix:** Track active upload IDs in a `Set` ref; only prepend to `posts` when on the default unfiltered `newest` feed; clear `pendingPath` when navigating away from `/login` or `/signup`.

### 31. `JWT_SECRET` check only runs in production; rate limits are in-memory
- **File:** [index.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L217-L234), [security.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/middleware/security.js#L47-L73)
- **Problem:** Missing `JWT_SECRET` in dev fails per request instead of failing fast on startup. In-memory rate limits reset on Render restarts and don't share state across instances; campus NAT Wi-Fi can also cause multiple students to share 1 IP (30 auth attempts / 15 min).
- **Exact Fix:** Validate `JWT_SECRET` on startup in all environments, and consider keying authenticated limiters by `req.user._id` (or Redis store if scaling past 1 instance).

---

## Status Check of Requested Items

| Item | Status | Evidence & Caveats |
| --- | --- | --- |
| **1. Admin "Delete user" with cascade** | **Implemented (with caveat)** | [admin.js:626-810](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/routes/admin.js#L626-L810), [AdminLog.js](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/models/AdminLog.js), [AdminPage.jsx:828-875](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/AdminPage.jsx#L828-L875), [ConfirmModal.jsx](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/ConfirmModal.jsx). Blocks self & other admins; requires typing exact email; cascades posts, saved refs, comments + counts, likes + counts, savesCount, reports, files/avatar, and writes `AdminLog`. **Caveat:** Deletes files *before* DB commit (Critical #3), N+1 decrement loop (Important #19), missing indexes (Important #11), no UI to view `AdminLog`. |
| **2. Comments bottom sheet** | **Implemented** | [CommentSheet.jsx:1-436](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/CommentSheet.jsx#L1-L436), [App.jsx:2320-2345](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L2320-L2345). 250 ms slide animation, drag-handle swipe-dismiss (80 px), `visualViewport` keyboard sizing, Escape & Android back handling, skeleton/empty/error states, report & delete. **Caveat:** Online `/post/:id` load wipes cached comments (`App.jsx:757`, Important #6); no focus trap. |
| **3. Expandable search filters** | **Implemented** | [FeedControls.jsx:1-321](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/FeedControls.jsx#L1-L321). Compact search bar with inline filter toggle pill + count badge, animated grid-rows drawer, opens on focus/click/toggle, closes on outside tap or `Done`, chips shown when collapsed, type/course/year/subject/sort + `Clear all`, `+ Upload Note` CTA for logged-in users. **Caveat:** Backend search uses unbounded unindexed regexes (Important #10). |
| **4. Removed greeting card** | **Partially (logged-in removed; logged-out remains)** | Commit `0889474` removed the logged-in `.composer-strip` (`"Hi, <firstName>"`) from `App.jsx` and moved `+ Upload Note` into `FeedControls`. The logged-out `.welcome-strip` (`"Share & discover campus notes"` + `Join Now`) is **still present** at [App.jsx:2208-2222](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/App.jsx#L2208-L2222), and dead `.composer-strip` CSS remains in [index.css:243](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/index.css#L243). |
| **5. Install banner rules** | **Implemented (with minor bug)** | [usePwaInstall.js:1-136](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/usePwaInstall.js#L1-L136), [PwaPrompts.jsx:1-81](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/components/PwaPrompts.jsx#L1-L81). Shown only when non-native, not installed/standalone, `beforeinstallprompt` captured, `visitCount >= 2`, and not dismissed within 30 days. Profile shows `Install app` on non-native non-installed web builds. **Caveat:** Spent `deferredPrompt` isn't cleared on native dismiss (Important #18). |
| **6. Cloudinary-only uploads in production** | **Implemented (code-verified; live env unverified)** | [index.js:217-227](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/index.js#L217-L227) exits on boot if `NODE_ENV=production` and Cloudinary vars are missing; [storage.js:43-49](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/server/src/utils/storage.js#L43-L49) throws `500` instead of writing to local disk in prod; `/uploads` static route & dir creation skipped in prod. Live Render env & Cloudinary PDF delivery toggle are **unverified**. |
| **7. Capgo live updates** | **Configured in code (cloud/device unverified)** | [capacitor.config.json:11-15](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/capacitor.config.json#L11-L15), [native.js:18-88](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/src/utils/native.js#L18-L88), [ota-upload.mjs](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/scripts/ota-upload.mjs), [capacitor.build.gradle:17](file:///home/gaurav/PC%20%26%20Work/Work%20/antigravity/Campus-Notes/client/android/app/capacitor.build.gradle#L17). **Caveat:** Toast timing bug on `"set"` event (Important #16), `--apikey` passed on CLI (Nice to have #23), empty `proguard-rules.pro` with `minifyEnabled true` (Important #22), live Capgo dashboard & `client/.env.app` **unverified**. |
