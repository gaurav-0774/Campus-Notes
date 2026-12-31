# CampusNotes — Project Context

> Generated from a read-only inspection of the repository at commit `89ae34d` (`main`). Everything below reflects what exists in code. Items outside the repository (live cloud dashboards, gitignored env files, compiled APKs, runtime device behavior) are explicitly marked **unverified**.

---

## 1. Overview

**CampusNotes** is a mobile-first MERN + Progressive Web App (PWA) + Capacitor Android application where college students share lecture notes and past question papers (PDF, JPG, PNG, WEBP) in an Instagram-style feed, with likes, bookmarks, comments, offline reading/queued uploads via IndexedDB, community reporting, and an admin moderation panel.

- **Web / PWA:** React + Vite SPA deployed to Vercel with `vite-plugin-pwa` (Workbox) and `idb` (IndexedDB).
- **Backend API:** Node.js (ESM) + Express + Mongoose REST API deployed to Render, backed by MongoDB Atlas and Cloudinary.
- **Android App:** Same React/Vite frontend wrapped with Capacitor 9 (`com.campusnotes.app`), configured for HTTPS production API access and Capgo live OTA web bundle updates (`@capgo/capacitor-updater`).

---

## 2. Tech Stack

### Backend (`server/package.json`)
- **Runtime:** Node.js (ES Modules, `"type": "module"`, `node --watch` for dev — Node version constraint not pinned in `package.json`; **unverified** required minimum version, though `node --watch` requires Node 18.11+/20+).
- **Framework:** `express` `^4.21.2`
- **Database / ODM:** `mongoose` `^8.10.0` (MongoDB Atlas in prod, local/Atlas in dev)
- **Auth & Security:** `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, `helmet` `^9.0.0`, `cors` `^2.8.5`, `express-rate-limit` `^8.7.6`
- **Uploads & Storage:** `multer` `^2.5.0` (in-memory storage + custom magic-byte check), `cloudinary` `^2.5.1` (required in production; local disk fallback in `server/uploads/` during dev)
- **Config:** `dotenv` `^16.4.7`
- **Tests / Linting:** None configured.

### Frontend (`client/package.json`)
- **UI & Build:** `react` `^18.3.1`, `react-dom` `^18.3.1`, `vite` `^6.0.11`, `@vitejs/plugin-react` `^4.3.4`
- **Routing:** Custom History API router in `client/src/App.jsx` (`parseRoute` + `popstate`, no `react-router`).
- **Styling:** Single plain CSS stylesheet (`client/src/index.css`, 2,313 lines, CSS custom properties, no Tailwind/CSS-in-JS).
- **PWA & Offline:** `vite-plugin-pwa` `^2.0.0` (Workbox, `registerType: "prompt"`, `injectRegister: null`), `idb` `^8.0.4`
- **Native / Android (Capacitor 9):**
  - `@capacitor/core` `^9.2.1`, `@capacitor/android` `^9.2.1`, `@capacitor/cli` `^9.2.1`
  - `@capacitor/app` `^9.0.3` (back button, exit app)
  - `@capacitor/browser` `^9.0.3` (open online files in Custom Tabs / system browser)
  - `@capacitor/filesystem` `^9.0.0` (save copies to `Documents/CampusNotes/` and `Cache/campusnotes-share/`)
  - `@capacitor/share` `^9.0.3` (native open/share sheet for downloaded/offline files)
  - `@capacitor/splash-screen` `^9.0.3`
  - `@capacitor/status-bar` `^9.0.3`
  - `@capgo/capacitor-updater` `^9.1.9` (OTA web bundle updates)
  - `@capacitor/assets` `^4.0.0` (devDependency for generating icons/splashes)
- **Android Native Config (`client/android/`):**
  - `applicationId`: `com.campusnotes.app`
  - `versionCode`: `3`, `versionName`: `"1.1.0"` (note: `client/package.json` is `"1.1.1"`)
  - `minSdkVersion`: `26`, `compileSdkVersion`: `37`, `targetSdkVersion`: `37`
  - Java compatibility: `JavaVersion.VERSION_21`
  - Gradle wrapper: `gradle-9.8.2-all.zip`, AGP: `9.4.1`
  - `minifyEnabled true` on release builds
- **Tests / Linting:** Only default Capacitor template Java tests (`ExampleUnitTest.java`, `ExampleInstrumentedTest.java`); no JS/React tests or ESLint/Prettier config.

---

## 3. Folder Structure

```text
Campus-Notes/
├── .gitignore
├── DEPLOY.md
├── README.md
├── server/
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── scripts/
│   │   └── makeAdmin.js            # CLI script to promote an existing user to admin
│   ├── uploads/
│   │   └── .gitkeep                # Dev-only local upload fallback directory
│   └── src/
│       ├── index.js                # Express app, CORS, Helmet, health check, error handler, startup
│       ├── config/
│       │   ├── cloudinary.js       # Cloudinary upload/delete/usage helpers
│       │   └── db.js               # Mongoose connectDB() singleton + loopback DNS fallback
│       ├── middleware/
│       │   ├── auth.js             # requireAuth, requireAdmin, optionalAuth
│       │   ├── security.js         # helmetMiddleware, sanitizeInputs, apiLimiter, authLimiter, uploadLimiter
│       │   └── upload.js           # Multer memoryStorage + magic-byte MIME verification
│       ├── models/
│       │   ├── AdminLog.js         # Audit log for admin user deletion
│       │   ├── Comment.js          # Post comments schema
│       │   ├── Post.js             # Notes & Question Paper posts schema + indexes
│       │   ├── Report.js           # Post & comment moderation reports schema
│       │   └── User.js             # Users schema + toPublicJSON()
│       ├── routes/
│       │   ├── admin.js            # /api/admin/* (stats, reports, posts, comments, users, delete cascade)
│       │   ├── auth.js             # /api/auth/* (signup, login, me)
│       │   ├── comments.js         # /api/comments/* (report, delete)
│       │   ├── posts.js            # /api/posts/* (feed, mine, CRUD, like, save, report, comments, download)
│       │   └── users.js            # /api/users/* (me, saved, profile edit, avatar delete, password, public profile)
│       └── utils/
│           ├── formatters.js       # asTrimmedString, normalizeTags, formatPost/Comment/PublicProfile/AdminUser
│           ├── http.js             # FRIENDLY_SERVER_ERROR, ensureDbReady()
│           └── storage.js          # saveUploadedFile(), deleteStoredFile(), UPLOADS_DIR
└── client/
    ├── .env.example
    ├── capacitor.config.json       # Capacitor + Capgo + SplashScreen + StatusBar config
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vercel.json                 # SPA rewrite + no-cache headers for sw.js, index.html, manifest
    ├── vite.config.js              # Vite + VitePWA manifest & Workbox runtime caching
    ├── assets/                     # Source icon/splash PNGs for @capacitor/assets
    ├── public/
    │   └── icons/                  # icon-192x192.png, icon-512x512.png, icon-maskable-512x512.png
    ├── scripts/
    │   └── ota-upload.mjs          # Uploads client/dist to Capgo production channel via @capgo/cli@8.132.3
    ├── android/                    # Generated Capacitor Android Gradle project
    │   ├── build.gradle
    │   ├── capacitor.settings.gradle
    │   ├── gradle.properties
    │   ├── settings.gradle
    │   ├── variables.gradle
    │   ├── gradlew / gradlew.bat
    │   ├── gradle/wrapper/
    │   └── app/
    │       ├── build.gradle
    │       ├── capacitor.build.gradle
    │       ├── proguard-rules.pro
    │       └── src/main/
    │           ├── AndroidManifest.xml
    │           ├── java/com/campusnotes/app/MainActivity.java
    │           └── res/ (drawables, mipmaps, layout, values, xml/file_paths.xml, xml/network_security_config.xml)
    └── src/
        ├── main.jsx                # React root wrapped in StrictMode + ErrorBoundary
        ├── App.jsx                 # Monolithic router, state store, handlers, layout shell (2,394 lines)
        ├── index.css               # Complete app stylesheet (2,313 lines)
        ├── api/
        │   ├── api.js              # Fetch wrapper, 60s timeout, GET retries, token/user storage, API functions
        │   └── health.js           # API_URL, SERVER_ORIGIN, warmBackend(), unused checkApiHealth()
        ├── components/
        │   ├── AdminPage.jsx       # Stats, storage meters, reports/posts/users tabs, delete user confirm (900 lines)
        │   ├── AuthForm.jsx        # Login / Signup form
        │   ├── Avatar.jsx          # Image avatar with initials fallback
        │   ├── CommentSheet.jsx    # Animated swipe-dismiss comments bottom sheet
        │   ├── ConfirmModal.jsx    # Reusable confirm dialog with optional typed-text confirmation
        │   ├── EditPostModal.jsx   # Edit title, subject, type, tags modal
        │   ├── ErrorBoundary.jsx   # Global React render error boundary
        │   ├── FeedControls.jsx    # Search bar + expandable filter/sort drawer + upload CTA
        │   ├── FeedList.jsx        # Feed skeleton, StatusCard errors, empty states, Load more button
        │   ├── OfflinePage.jsx     # Offline library list, storage usage, blob viewer (web iframe / native share)
        │   ├── PostCard.jsx        # Post card UI, 3-dot menu, likes/comments/saves, offline save, view/download
        │   ├── PostDetailPage.jsx  # Single post route + offline copy preview
        │   ├── ProfilePage.jsx     # Profile header, outbox, edit profile/avatar, change password, tabs, install, logout
        │   ├── PublicProfilePage.jsx # Public student profile (/user/:id)
        │   ├── PwaPrompts.jsx      # Web-only SW registration + update banner + bottom install card
        │   ├── ReportModal.jsx     # Post/comment report modal
        │   ├── SavedPage.jsx       # Bookmarked posts page (/saved)
        │   ├── StatusCard.jsx      # Friendly error / 404 card
        │   └── UploadForm.jsx      # Upload form with offline/transient-failure outbox fallback
        └── utils/
            ├── errors.js           # Plain-language error mapping + dev-only logging
            ├── files.js            # MIME/extension normalization for picked files
            ├── native.js           # Capacitor shell setup, Capgo updater, back button, native browser/file/share
            ├── offlineDb.js        # IndexedDB (campusnotes-offline v1): offline_posts, feed_cache, upload_outbox
            ├── time.js             # formatRelativeTime()
            └── usePwaInstall.js    # beforeinstallprompt, visit >= 2, 30-day dismiss, standalone detection
```

*(Note: `server/src/` has no separate `controllers/` directory; business logic lives directly inside `server/src/routes/*.js`. There is no `client/src/hooks/` directory; the sole custom hook is `client/src/utils/usePwaInstall.js`.)*

---

## 4. Verified Features

All features below were confirmed directly in source code:

### Authentication & Accounts
- Email/password signup (`name`, `email`, `password` min 6 chars, `course`, `year`) and login with `bcryptjs` (salt rounds: 10) and 7-day JWT (`localStorage` key `campusnotes_token`).
- Role support (`student`, `admin`) and immediate ban enforcement (`isBanned` re-checked from DB on every authenticated request; returns `403 "Your account has been suspended"`).
- Automatic logout & redirect to `/login` when an authenticated API call returns `401`.
- Logged-out welcome strip on `/` (`"Share & discover campus notes"` + `Join Now`). The old logged-in greeting card (`.composer-strip`) was removed in commit `0889474`.
- Profile editing (`name`, `course`, `year`, `bio` up to 160 chars, avatar upload JPG/PNG/WEBP max 2 MB, avatar removal) and password change (`currentPassword`, `newPassword`).
- No email verification or password reset flow exists.

### Client Routes (`client/src/App.jsx` `parseRoute`)
- `/` — Feed & discovery
- `/login`, `/signup` — Auth screen
- `/upload` — Upload note / question paper (auth required)
- `/saved` — Bookmarked posts (auth required)
- `/offline` — IndexedDB offline reading library (works logged-out and offline)
- `/profile` — Own profile, upload outbox, `My Posts` / `Archived` tabs, install option on web, logout (auth required)
- `/user/:id` — Public student profile & active visible posts (auth required)
- `/post/:id` — Post detail view + offline copy preview (accessible anonymously for active visible posts)
- `/admin` — Admin panel (auth + `role === "admin"` required)
- Any other path — Friendly 404 (`StatusCard`)

### Feed, Discovery & Engagement
- Debounced search (400 ms) matching multi-word terms across `title`, `subject`, and `tags` (server uses regex `$and`/`$or`, not the MongoDB text index).
- Expandable filter drawer (`FeedControls.jsx`) with Type (`Notes` / `Question Paper`), Course, Year, Subject, and Sort (`Newest` / `Most liked`); active filter count badge; removable chips shown when collapsed; `Clear all` button; `+ Upload Note` CTA for logged-in users.
- Pagination: `10` posts per page with `Load more` button.
- Optimistic Like toggle (1 per user via `$addToSet`/`$pull`) and Bookmark toggle (`User.savedPosts`), synced across feed, saved, profile, public profile, post detail, and comment sheet states.
- Comments bottom sheet (`CommentSheet.jsx`) usable from feed, saved, profile, public profile, and post detail without navigating away: slide-up/down 250 ms animation, swipe-down drag-handle dismiss (80 px), `visualViewport` keyboard sizing, body scroll lock, Escape/Android back dismiss, max 300 chars with counter shown past 220 chars, delete allowed for comment author or post owner.
- Post management (owner 3-dot menu): Edit (`title`, `subject`, `type`, `tags` — attachment immutable), Archive / Unarchive, Delete (with `ConfirmModal` + cleanup of comments, reports, saved refs, and stored file).
- Attachment viewing & download: web uses direct link (`target="_blank"`) + `/api/posts/:id/download`; native Android opens online URLs via `@capacitor/browser` and saves/shares files via `@capacitor/filesystem` + `@capacitor/share`.

### Upload & Offline / PWA
- Magic-byte file validation on the server (`PDF`, `JPG`, `PNG`, `WEBP` only; max 10 MB posts, 2 MB avatars) + client extension/MIME normalization (`normalizePickedFile` for Android WebView picks).
- Production enforces Cloudinary-only storage (server exits on startup if Cloudinary env vars are missing; local disk fallback and `/uploads` static route are dev-only).
- Cold-start resilience (`api.js`, `health.js`): silent `GET /api/health` warmup on startup, 60 s per-attempt timeout, automatic GET retries after 2 s, 5 s, 10 s on network/timeout/502/503/504, and `"Waking up the server..."` banner after 4 s.
- IndexedDB (`campusnotes-offline` v1) stores:
  - `offline_posts` — Downloaded post metadata + file `Blob` for offline viewing (with download progress bar, storage stats, per-item removal, and `Clear all`).
  - `feed_cache` — Cached default feed `page_1` and `page_2` (locally filterable offline) and `post_${id}` detail cache.
  - `upload_outbox` — Queued post uploads (scoped by `userId` on read) created while offline or when upload hits network/502/503/504 errors; auto-syncs on app boot online and on `online` event; manual retry/remove in `/profile`.
- PWA prompts (`PwaPrompts.jsx`, `usePwaInstall.js`): skipped inside Capacitor native builds; registers SW on web with update banner (`"New version available - Refresh"`); shows bottom install card only when non-native, not installed/standalone, `beforeinstallprompt` available, `visitCount >= 2`, and not dismissed in the last 30 days.

### Moderation & Admin Panel (`/admin`)
- Reporting: users can report others' posts or comments (reasons: `Spam`, `Copyrighted content`, `Inappropriate`, `Wrong or misleading`, `Other`; optional 200-char note; 1 report per user per target enforced by unique partial indexes). Posts automatically set `isHidden = true` at **5 pending reports**.
- Admin stats: `totalUsers`, `totalPosts`, `totalComments`, `pendingReports`, `postsLast7Days`, `totalFiles` (`totalPosts + totalAvatars`), MongoDB `db.stats()` (compared against a hardcoded 512 MB cap), and Cloudinary Admin API usage (bytes or credits).
- Reports tab: pending post reports grouped by post (reason counts + up to 3 notes previewed) with `Preview`, `Dismiss reports`, `Hide post`, `Delete post`, `Ban uploader`; pending comment reports with `Dismiss` and `Delete comment`. *(Backend also supports `resolve`, which has no UI button.)*
- Posts tab: search (limit 100, no pagination), `Hide` / `Unhide`, `Delete`.
- Users tab: search by name/email/course (limit 100, no pagination), shows email + post count + comment count, `Ban` / `Unban` (self blocked), `Promote Admin` / `Demote` (self blocked), and `Delete` (self and other admins blocked; requires typing the user's exact email; cascades posts, files/avatar, comments + count decrements, likes + counts, saved refs + counts, reports, and writes `AdminLog`).

### Native Android & Capgo Live Updates
- Status bar styled `#4f46e5` (`Style.Dark`, `overlaysWebView: false`), `SplashScreen.hide()`, `EdgeToEdge.enable(this)` in `MainActivity.java`.
- Hardware back button closes open edit/delete/report modals and comment sheet, navigates history, or exits app from `/`.
- Capgo updater (`@capgo/capacitor-updater`) dynamically imported on native builds only, configured for `autoUpdate: true`, `defaultChannel: "production"`, `resetWhenUpdate: true`, calls `notifyAppReady()`, listens to `updaterEvent`, and shows an `"App updated"` toast (see `CODE_REVIEW.md` for a timing bug on the `"set"` event).

---

## 5. API Endpoints

Base prefix: `/api`. Rate limits (per IP per 15 min, in-memory): global `apiLimiter` = `500` (applied to everything under `/api` **except** `/api/health`); `authLimiter` = `30`; `uploadLimiter` = `30`.

| Method | Path | Auth | Rate Limit | What it does |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | None | Connects DB if needed (2.5 s wait); returns `200 { status: "ok" }` or `503`. *(Note: does **not** return `db` field despite README.)* |
| `POST` | `/api/auth/signup` | Public | `authLimiter` (30) | Registers student (`name`, `email`, `password`, `course`, `year`), returns `201 { token, user }`. |
| `POST` | `/api/auth/login` | Public | `authLimiter` (30) | Authenticates user, blocks banned users (`403`), returns `200 { token, user }`. |
| `GET` | `/api/auth/me` | `requireAuth` | `apiLimiter` | Returns current authenticated user (`toPublicJSON()` incl. email). |
| `GET` | `/api/users/me` | `requireAuth` | `apiLimiter` | Returns current user profile + `{ totalPosts, archivedPosts, activePosts }`. |
| `GET` | `/api/users/me/saved` | `requireAuth` | `apiLimiter` | Lists current user's bookmarked active, non-hidden posts. |
| `PUT` | `/api/users/me` | `requireAuth` | `apiLimiter` | Updates `name`, `course`, `year`, `bio`, optional `avatar` (JPG/PNG/WEBP, max 2 MB, magic-byte checked) or `removeAvatar`. |
| `DELETE` | `/api/users/me/avatar` | `requireAuth` | `apiLimiter` | Clears and deletes current user's avatar from storage. *(Unused by client UI.)* |
| `PUT` | `/api/users/me/password` | `requireAuth` | `apiLimiter` | Changes password after verifying `currentPassword`. |
| `GET` | `/api/users/:id` | `requireAuth` | `apiLimiter` | Returns public profile (no email/password) and active visible posts for `:id`. |
| `GET` | `/api/posts` | `optionalAuth` | `apiLimiter` | Paginated (10/page) active non-hidden posts with `search`, `course`, `year`, `subject`, `type`, `sort` (`newest` \| `likes`), `page`, plus distinct `filterOptions`. |
| `GET` | `/api/posts/mine` | `requireAuth` | `apiLimiter` | Lists authenticated user's posts filtered by `?status=active\|archived`. |
| `POST` | `/api/posts` | `requireAuth` | `uploadLimiter` (30) | Creates post with multipart `file` (PDF/JPG/PNG/WEBP, max 10 MB, magic-byte checked) and metadata. |
| `GET` | `/api/posts/:id` | `optionalAuth` | `apiLimiter` | Returns single post. Archived/hidden posts return `404` unless requester is owner or admin. |
| `PUT` | `/api/posts/:id` | `requireAuth` (owner) | `apiLimiter` | Updates `title`, `subject`, `type`, `tags` on owned post (`403` otherwise). |
| `PATCH` | `/api/posts/:id/archive` | `requireAuth` (owner) | `apiLimiter` | Toggles `isArchived` on owned post (`403` otherwise). |
| `DELETE` | `/api/posts/:id` | `requireAuth` (owner) | `apiLimiter` | Deletes owned post, its comments, its reports, pulls from `User.savedPosts`, and deletes stored file. |
| `POST` | `/api/posts/:id/like` | `requireAuth` | `apiLimiter` | Toggles like on active visible post; updates `likes` and `likesCount`. |
| `POST` | `/api/posts/:id/save` | `requireAuth` | `apiLimiter` | Toggles bookmark in `User.savedPosts` on active visible post; recomputes `savesCount`. |
| `POST` | `/api/posts/:id/report` | `requireAuth` | `apiLimiter` | Submits report on another user's non-archived post (1/user/post); auto-hides post at 5 pending reports. |
| `GET` | `/api/posts/:id/comments` | `optionalAuth` | `apiLimiter` | Lists comments for a post newest first. Archived/hidden posts return `404` unless owner/admin. |
| `POST` | `/api/posts/:id/comments` | `requireAuth` | `apiLimiter` | Adds comment (1–300 chars) to active visible post; recomputes `commentsCount`. |
| `GET` | `/api/posts/:id/download` | **Public (none!)** | `apiLimiter` | Streams local file (`res.download`) or fetches remote Cloudinary file into RAM and sends as attachment. *(Does **not** check `isArchived`/`isHidden`!)* |
| `POST` | `/api/comments/:id/report` | `requireAuth` | `apiLimiter` | Submits report on another user's comment (1/user/comment). |
| `DELETE` | `/api/comments/:id` | `requireAuth` (author or post owner) | `apiLimiter` | Deletes comment + its reports and recomputes `post.commentsCount`. |
| `GET` | `/api/admin/stats` | `requireAuth` + `requireAdmin` | `apiLimiter` | Returns user/post/comment/pending-report/7d/file counts + MongoDB `dbStats` + Cloudinary usage. |
| `GET` | `/api/admin/reports` | `requireAuth` + `requireAdmin` | `apiLimiter` | Pending post reports grouped by post + pending comment reports. |
| `PATCH` | `/api/admin/reports/:id` | `requireAuth` + `requireAdmin` | `apiLimiter` | Moderates all pending reports for target (`action`: `dismiss`, `resolve`, `hide`, `delete`, `ban_uploader`). |
| `GET` | `/api/admin/posts` | `requireAuth` + `requireAdmin` | `apiLimiter` | Lists/searches up to 100 posts (incl. archived & hidden). |
| `PATCH` | `/api/admin/posts/:id/hide` | `requireAuth` + `requireAdmin` | `apiLimiter` | Toggles/sets `isHidden` and updates pending reports (`resolved` if hiding, `dismissed` if unhiding). |
| `DELETE` | `/api/admin/posts/:id` | `requireAuth` + `requireAdmin` | `apiLimiter` | Deletes post, comments, pulls `savedPosts`, marks pending reports `resolved`, deletes stored file. |
| `DELETE` | `/api/admin/comments/:id` | `requireAuth` + `requireAdmin` | `apiLimiter` | Deletes comment, marks pending reports `resolved`, recomputes `post.commentsCount`. |
| `GET` | `/api/admin/users` | `requireAuth` + `requireAdmin` | `apiLimiter` | Lists/searches up to 100 users (incl. email) with aggregated `postCount` & `commentCount`. |
| `PATCH` | `/api/admin/users/:id/ban` | `requireAuth` + `requireAdmin` | `apiLimiter` | Toggles/sets `isBanned` (cannot ban self). |
| `PATCH` | `/api/admin/users/:id/role` | `requireAuth` + `requireAdmin` | `apiLimiter` | Toggles/sets `role` between `student` and `admin` (cannot change own role). |
| `DELETE` | `/api/admin/users/:id` | `requireAuth` + `requireAdmin` | `apiLimiter` | Deletes non-admin user (cannot delete self/other admins), removes stored files/avatar, cascades DB cleanup (optional transaction), writes `AdminLog`. |

---

## 6. Database Models (Mongoose)

### `User` (`server/src/models/User.js`)
Timestamps: `createdAt`, `updatedAt`.

| Field | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `name` | `String` | required, trim, 2–80 chars | |
| `email` | `String` | required, unique, lowercase, trim, regex `/^\S+@\S+\.\S+$/` | Returned only to owner (`toPublicJSON`) & admin |
| `password` | `String` | required, min 6 chars | Stored as bcrypt hash |
| `course` | `String` | required, trim, max 80 | |
| `year` | `String` | required, trim, max 40 | |
| `bio` | `String` | trim, max 160, default `""` | |
| `avatar` | `String` | default `""` | URL or `/uploads/...` path |
| `avatarStorage` | `String` | enum `["", "cloudinary", "local"]`, default `""` | |
| `avatarPublicId` | `String` | default `""` | Cloudinary public ID |
| `avatarResourceType` | `String` | default `""` | Cloudinary resource type |
| `role` | `String` | enum `["student", "admin"]`, default `"student"` | |
| `isBanned` | `Boolean` | default `false` | Checked on login & every auth request |
| `savedPosts` | `[ObjectId -> Post]` | default `[]` | No index on `savedPosts` |

Indexes: unique on `email` only.

### `Post` (`server/src/models/Post.js`)
Timestamps: `createdAt`, `updatedAt`.

| Field | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `title` | `String` | required, trim, max 140 | |
| `subject` | `String` | required, trim, max 80 | |
| `course` | `String` | required, trim, max 80 | |
| `year` | `String` | required, trim, max 40 | |
| `type` | `String` | required, enum `["Notes", "Question Paper"]` | |
| `tags` | `[String]` | default `[]` | Normalized to max 10 tags, 40 chars each in route |
| `isArchived` | `Boolean` | default `false` | Owner archive toggle |
| `isHidden` | `Boolean` | default `false` | Admin hide or auto-hide at 5 pending reports |
| `hiddenReason` | `String` | default `""` | |
| `likes` | `[ObjectId -> User]` | default `[]` | No index |
| `likesCount` | `Number` | default `0`, min `0` | Denormalized count |
| `commentsCount` | `Number` | default `0`, min `0` | Denormalized count |
| `savesCount` | `Number` | default `0`, min `0` | Denormalized count |
| `fileUrl` | `String` | required | Cloudinary URL or `/uploads/...` |
| `fileName` | `String` | required | Original uploaded filename |
| `mimeType` | `String` | required | Verified via magic bytes |
| `fileSize` | `Number` | required | Bytes |
| `storage` | `String` | required, enum `["cloudinary", "local"]` | |
| `cloudinaryPublicId` | `String` | default `""` | |
| `cloudinaryResourceType` | `String` | default `""` | |
| `uploader` | `ObjectId -> User` | required | |

Indexes:
- `{ createdAt: -1 }`
- `{ uploader: 1, isArchived: 1, createdAt: -1 }`
- `{ isArchived: 1, isHidden: 1, createdAt: -1 }`
- `{ isArchived: 1, isHidden: 1, likesCount: -1, createdAt: -1 }`
- `{ title: "text", subject: "text", tags: "text" }` (`post_text_search` — **currently unused** by search route)

### `Comment` (`server/src/models/Comment.js`)
Timestamps: `createdAt`, `updatedAt`.

| Field | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `post` | `ObjectId -> Post` | required, `index: true` | Redundant with compound index below |
| `author` | `ObjectId -> User` | required | No index |
| `text` | `String` | required, trim, 1–300 chars | |

Indexes: `{ post: 1 }`, `{ post: 1, createdAt: -1 }`.

### `Report` (`server/src/models/Report.js`)
Timestamps: `createdAt`, `updatedAt`.

| Field | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `targetType` | `String` | required, enum `["post", "comment"]` | |
| `post` | `ObjectId -> Post` | default `null`, `index: true` | Also populated for comment reports |
| `comment` | `ObjectId -> Comment` | default `null`, `index: true` | |
| `reporter` | `ObjectId -> User` | required | No index |
| `reason` | `String` | required, enum `["Spam", "Copyrighted content", "Inappropriate", "Wrong or misleading", "Other"]` | |
| `note` | `String` | trim, max 200, default `""` | |
| `status` | `String` | enum `["pending", "resolved", "dismissed"]`, default `"pending"`, `index: true` | |

Indexes: `post`, `comment`, `status`, unique partial `{ post: 1, reporter: 1 }` (`targetType: "post"`), unique partial `{ comment: 1, reporter: 1 }` (`targetType: "comment"`).

### `AdminLog` (`server/src/models/AdminLog.js`)
No `timestamps` option (uses explicit `timestamp`). Currently write-only (no GET endpoint).

| Field | Type | Constraints / Default |
| --- | --- | --- |
| `adminId` | `ObjectId -> User` | required, `index: true` |
| `action` | `String` | required, trim (currently `"delete_user"`) |
| `deletedUserId` | `ObjectId` | default `null` |
| `deletedUserName` | `String` | required, trim |
| `deletedUserEmail` | `String` | required, lowercase, trim |
| `timestamp` | `Date` | default `Date.now`, `index: true` |

*(Startup calls `syncIndexes()` only for `Post` and `Report` in `server/src/index.js:238`.)*

---

## 7. Environment Variables (Names Only)

### Server (`server/.env` / Render)
- `NODE_ENV` — `development` locally, `production` on Render (enforces Cloudinary & `JWT_SECRET`, disables `/uploads` static route)
- `PORT` — HTTP port (defaults to `5000`; Render injects automatically)
- `MONGO_URI` — MongoDB connection string (Atlas SRV or local)
- `JWT_SECRET` — Secret key for signing/verifying JWTs (required on startup in production)
- `CLIENT_URL` — Comma-separated allowed CORS web origins
- `CLOUDINARY_CLOUD_NAME` — Cloudinary cloud name (required in production)
- `CLOUDINARY_API_KEY` — Cloudinary API key (required in production)
- `CLOUDINARY_API_SECRET` — Cloudinary API secret (required in production)

### Client (`client/.env`, `client/.env.app`, Vercel)
- `VITE_API_URL` — Base API URL ending in `/api` (dev falls back to `http://localhost:5000/api`; production build requires it explicitly with no localhost fallback)

### CLI / Release Script (`client/scripts/ota-upload.mjs`)
- `CAPGO_API_KEY` — Capgo API key exported in shell when running `npm run ota:upload` (never committed)

*(Note: No `.env`, `.env.local`, or `.env.app` files exist in the repo; `client/.env.app` is gitignored so its contents are **unverified**.)*

---

## 8. Running Locally on Linux

Prerequisites: Node.js + npm (exact installed version not checked), MongoDB Atlas URI or local MongoDB server. *(Optional: Cloudinary credentials; leaving them blank stores files in `server/uploads/` in dev mode.)*

1. **Create env files from templates:**
   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```
   Fill `MONGO_URI`, `JWT_SECRET`, and (optionally) `CLOUDINARY_*` in `server/.env`. Ensure `CLIENT_URL` includes `http://localhost:5173`. Set `VITE_API_URL=http://localhost:5000/api` in `client/.env`.

2. **Install dependencies and run backend (Terminal 1):**
   ```bash
   cd server
   npm install
   npm run dev
   ```
   Listens on `http://0.0.0.0:5000`. Verify with:
   ```bash
   curl http://localhost:5000/api/health
   # Expected: {"status":"ok"}
   ```
   *(Linux DNS note: `server/src/config/db.js` overrides DNS to `8.8.8.8`/`1.1.1.1` only when DNS servers are strictly `127.0.0.1` or `::1`; Linux `systemd-resolved` uses `127.0.0.53`, so if `mongodb+srv://` fails locally, check system DNS or use standard `mongodb://`.)*

3. **Install dependencies and run frontend (Terminal 2):**
   ```bash
   cd client
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.

4. **Test production PWA build locally (service worker + offline caching):**
   ```bash
   cd client
   npm run build
   npm run preview
   ```
   Open `http://localhost:4173`.

5. **Promote first admin account:** Sign up in the UI first, then:
   ```bash
   cd server
   node scripts/makeAdmin.js your-email@example.com
   ```
   Refresh `/profile` (or log out and back in) to access `/admin`.

---

## 9. Deployment Architecture

Documented in `DEPLOY.md` (live dashboard state and actual production env values are **unverified**):

- **MongoDB Atlas:** Cluster with `readWrite` DB user on `campusnotes` and `0.0.0.0/0` Network Access for Render's dynamic IPs.
- **Cloudinary:** Stores PDFs, note images (`campusnotes/` folder), and avatars (`campusnotes/avatars/` folder) with `resource_type: "auto"`. `DEPLOY.md` notes enabling **PDF and ZIP files delivery** under Cloudinary Settings -> Security (**unverified** whether enabled on live account).
- **Render (Backend Web Service):**
  - Root Directory: `server`
  - Build Command: `npm install`
  - Start Command: `npm start` (`node src/index.js`)
  - Health Check Path: `/api/health`
  - Required env vars: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (`PORT` auto-provided by Render).
  - Hardcoded additional CORS origins in `server/src/index.js:50-59`: `https://localhost`, `http://localhost`, `capacitor://localhost`, `https://campus-notes-cyan.vercel.app`, `https://campus-notes-chi.vercel.app`.
  - Cold-start handling: optional uptime monitor pinging `/api/health` every 5–14 min; client also has warmup + retry logic.
- **Vercel (Frontend & PWA):**
  - Framework Preset: `Vite`, Root Directory: `client`, Build Command: `npm run build`, Output Directory: `dist`.
  - Required env var: `VITE_API_URL` (pointing to Render `/api`).
  - `client/vercel.json` rewrites all paths to `/index.html` and sets `Cache-Control: public, max-age=0, must-revalidate` on `/sw.js`, `/index.html`, and `/manifest.webmanifest`.
  - *(Note: `DEPLOY.md` mixes `https://campusnotes-api.onrender.com/api` as an example and `https://campus-notes-1500.onrender.com/api` in the Android section — actual live Render URL is **unverified**.)*

---

## 10. Android App Build & Capgo OTA Updates

### Native Build (`client/android/`)
Prerequisites on Linux: JDK 21 (`JavaVersion.VERSION_21` in `capacitor.build.gradle`), Android SDK (API 37 `compileSdkVersion`/`targetSdkVersion`), and optionally Android Studio. *(Local SDK/JDK installation and release keystore were not inspected — **unverified**.)*

1. Create `client/.env.app` (gitignored, not in repo):
   ```env
   VITE_API_URL=https://<your-render-service>.onrender.com/api
   ```
   *(For local Wi-Fi testing against `http://<LAN_IP>:5000/api`, cleartext HTTP is blocked on Android 9+ unless temporarily allowed in network config and firewall permits TCP 5000.)*
2. Build web bundle and sync Capacitor:
   ```bash
   cd client
   npm run build:app   # runs: vite build --mode app && npx cap sync android
   ```
3. Build APK via Gradle (Linux) or Android Studio (`npm run open:android`):
   ```bash
   cd client/android
   ./gradlew assembleDebug
   ```
   Output: `client/android/app/build/outputs/apk/debug/app-debug.apk`.
   For a signed release APK, generate a `.jks` keystore (`keytool`) and build via Android Studio (**Build -> Generate Signed App Bundle or APK**) to produce `client/android/app/build/outputs/apk/release/app-release.apk`. *(Note: release builds enable R8/ProGuard `minifyEnabled true`; test thoroughly because `proguard-rules.pro` has no custom keep rules — **unverified**.)*

### Capgo OTA Live Updates (Web UI Changes Only)
- Config (`client/capacitor.config.json`): `autoUpdate: true`, `defaultChannel: "production"`, `resetWhenUpdate: true`.
- Upload from `client/` (Linux/bash):
  ```bash
  CAPGO_API_KEY="your_capgo_api_key" npm run ota:upload
  # For subsequent uploads with a unique version:
  CAPGO_API_KEY="your_capgo_api_key" npm run ota:upload -- --auto-bump patch
  ```
- Under the hood, `ota:upload` runs `vite build --mode app && node scripts/ota-upload.mjs`, which invokes `npx --yes @capgo/cli@8.132.3 bundle upload com.campusnotes.app --path ./dist --channel production --apikey <key>`.
- Rebuild & distribute a new native APK whenever Capacitor plugins, `AndroidManifest.xml`, icons/splash, `appId`, or `build.gradle` SDK/`versionCode` change.
- **Unverified:** Capgo account/app registration, channel setup, whether any device currently runs `1.1.0` (`versionCode 3`), and whether OTA updates download and apply cleanly end-to-end.

---

## 11. Summary of Unverified Items

- Contents of `client/.env.app`, `client/.env`, and `server/.env` (none exist in the repo; gitignored).
- Live Render, Vercel, MongoDB Atlas, Cloudinary, and Capgo dashboard settings, environment variables, and active deployments (including whether Cloudinary PDF delivery is enabled and which Render hostname is live).
- Actual Android build execution on Linux (JDK 21, Android SDK 37, Gradle 9.8.2, R8/ProGuard release build compatibility with Capacitor 9 + `@capgo/capacitor-updater`).
- Runtime device testing: `EdgeToEdge.enable(this)` vs `StatusBar.overlaysWebView: false` on Android 15+/16+, Android 8.0–8.1 cleartext behavior, native PDF share/save, and Capgo OTA rollback/update toast flow.
- Exact Node.js minimum version tested in production/CI (no `.nvmrc` or `engines` field in `package.json`).
- End-to-end runtime behavior (no automated test suite exists).
