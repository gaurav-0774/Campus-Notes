# CampusNotes Seekho — Complete Guide (Hinglish)

Ye guide specially **BCA 2nd year** level pe likhi hai. Simple Hinglish, short sentences, aur **real code snippets** isi project ke files se.

> Tip: Isko padhte waqt saath mein VS Code mein mentioned files khol lo. Double fast samajh aayega!

---

## 1. Big Picture (Poora System Kaise Kaam Karta Hai)

CampusNotes ek **MERN + PWA + Android** app hai. Students notes aur question papers PDF ya image ke form mein share karte hain.

```text
+-----------------------+
|   Phone / Browser     |  <- User React UI dekhta hai (Web PWA ya Android APK)
| (React + Vite + IDB)  |     Offline files IndexedDB mein save rehte hain
+-----------+-----------+
            |
            |  1) App load (HTML/JS/CSS)
            v
+-----------------------+
|        Vercel         |  <- Frontend host karta hai (client/dist)
|  (Static Web Hosting) |     SPA rewrite + sw.js headers (client/vercel.json)
+-----------------------+
            |
            |  2) API calls (HTTPS + JSON / FormData + JWT Bearer token)
            v
+-----------------------+
|    Render Backend     |  <- Node.js + Express API (server/src/index.js)
|  (REST API + Multer)  |     Auth check, validation, rate limit, business logic
+-----+-----------+-----+
      |           |
      |           |  4) File upload/delete (PDF, JPG, PNG, WEBP, Avatar)
      |           v
      |   +-----------------------+
      |   |      Cloudinary       |  <- Real files (PDF/images) yahan store hoti hain
      |   |    (File Storage)     |     MongoDB mein sirf URL (fileUrl) save hota hai
      |   +-----------------------+
      |
      |  3) Data save/fetch (Mongoose ODM)
      v
+-----------------------+
|     MongoDB Atlas     |  <- Cloud database
|   (Users, Posts,      |     5 collections: User, Post, Comment,
|  Comments, Reports,   |     Report, AdminLog
|      AdminLog)        |
+-----------------------+
```

**Har part ka kaam ek line mein:**
- **Phone / Browser:** UI dikhata hai, clicks handle karta hai, offline files `IndexedDB` mein rakhta hai.
- **Vercel:** Frontend ka built bundle (`client/dist`) fast CDN se serve karta hai. Android app mein ye hi bundle APK ke andar packed hota hai.
- **Render (Backend):** Express server chalata hai. Har request check karta hai (login hai? banned hai? file valid hai?) aur MongoDB/Cloudinary se baat karta hai.
- **MongoDB Atlas:** Cloud database hai. Saara text data (users, post titles, likes, comments, reports) yahan save hota hai.
- **Cloudinary:** Cloud media storage hai. Heavy PDFs aur photos yahan rakhte hain, taaki Render ki disk bhar na jaye (kyunki Render ki disk temporary hoti hai!).

> **Note:** Dev mode (tumhare laptop) mein agar Cloudinary keys blank hain, toh files `server/uploads/` mein save hoti hain. Production (`NODE_ENV=production`) mein Cloudinary **mandatory** hai.

---

## 2. Request Flow (Step-by-Step Real Files ke Saath)

### Flow A: Signup -> Login -> JWT -> Protected Route

**Step 1: Signup (`POST /api/auth/signup`)**
- Frontend form: `client/src/components/AuthForm.jsx` user se `name`, `email`, `password`, `course`, `year` leta hai.
- Woh `signupUser()` call karta hai (`client/src/api/api.js`).
- Backend route `server/src/routes/auth.js` password ko plain text mein **nahi** rakhta — `bcrypt` se hash karta hai:

```js
// server/src/routes/auth.js
const hashedPassword = await bcrypt.hash(String(password), 10);
const user = await User.create({
  name,
  email,
  password: hashedPassword,
  course,
  year,
});

const token = signToken(user._id);
return res.status(201).json({
  token,
  user: user.toPublicJSON(),
});
```

**Step 2: Login (`POST /api/auth/login`)**
- Same `AuthForm.jsx` -> `loginUser()` -> `server/src/routes/auth.js`.
- Backend email se user dhundhta hai, `bcrypt.compare()` se password match karta hai, aur check karta hai `isBanned` to nahi.
- Agar sab sahi hai, toh **JWT** (JSON Web Token) banake bhejta hai:

```js
// server/src/routes/auth.js
function signToken(userId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured on the server.");
  }
  return jwt.sign({ userId }, secret, { expiresIn: "7d" });
}
```

- Frontend `handleAuthSuccess()` (`client/src/App.jsx`) token aur user ko `localStorage` mein save kar leta hai:
  - `campusnotes_token`
  - `campusnotes_user`

**Step 3: Protected Route call karna (e.g. `GET /api/users/me` ya `POST /api/posts`)**
- `client/src/api/api.js` ka `request()` function har call pe automatically header lagata hai:

```js
// client/src/api/api.js
const token = getStoredToken();
const headers = new Headers(options.headers || {});
if (token) {
  headers.set("Authorization", `Bearer ${token}`);
}
```

- Backend pe `requireAuth` middleware (`server/src/middleware/auth.js`) pehle run hota hai:
  1. `Bearer <token>` nikalta hai.
  2. `jwt.verify(token, secret)` se check karta hai token fake ya expired toh nahi.
  3. DB se user fetch karta hai (`.select("-password")`).
  4. Agar user `isBanned` hai toh turant `403` deta hai (ban instantly kaam karta hai!).
  5. `req.user = user` set karke `next()` call karta hai.

```js
// server/src/middleware/auth.js
const decoded = jwt.verify(token, secret);
const user = await User.findById(decoded.userId).select("-password");

if (!user) {
  return res.status(401).json({ message: "Please log in to continue." });
}
if (user.isBanned) {
  return res.status(403).json({ message: "Your account has been suspended" });
}
req.user = user;
return next();
```

---

### Flow B: Upload a Post (Form -> Multer -> Cloudinary -> MongoDB -> Feed)

1. **Frontend Form (`client/src/components/UploadForm.jsx`):**
   - User title, subject, course, year, type (`Notes` / `Question Paper`), tags aur file select karta hai.
   - `normalizePickedFile()` (`client/src/utils/files.js`) Android/browser ke weird MIME types fix karta hai.
   - Sab kuch ek `FormData` object mein daal ke `createPost(formData)` call karta hai (`POST /api/posts`).

2. **Express Middleware Chain (`server/src/routes/posts.js`):**
   Dekho kitna clean pipeline hai:

```js
// server/src/routes/posts.js
router.post(
  "/",
  uploadLimiter,                // 1) max 30 uploads / 15 min
  requireAuth,                  // 2) JWT valid & not banned
  uploadMiddleware.single("file"), // 3) Multer file ko RAM (buffer) mein padhta hai (max 10MB)
  verifyPostFileMime,           // 4) Real magic bytes check (PDF/JPG/PNG/WEBP)
  async (req, res, next) => { ... }
);
```

   - **Magic bytes kyu?** Koi hacker `.exe` file ka naam `.pdf` rakh ke upload kar sakta hai. `detectMimeFromBuffer()` (`server/src/middleware/upload.js`) file ke first bytes padh kar asli file type check karta hai (jaise PDF ke first 4 bytes `%PDF`).

3. **Cloudinary Upload (`server/src/utils/storage.js` + `server/src/config/cloudinary.js`):**
   - `saveUploadedFile(req.file, "campusnotes")` check karta hai Cloudinary configured hai ya nahi.
   - `uploadToCloudinary()` `req.file.buffer` ko `upload_stream` se Cloudinary par bhejta hai (`resource_type: "auto"`).
   - Return mein milta hai `secure_url`, `public_id`, aur `resource_type`.

4. **MongoDB Save (`server/src/routes/posts.js`):**
   - `Post.create({...})` se post document save hota hai (with `fileUrl`, `cloudinaryPublicId`, `uploader: req.user._id`).
   - Agar `Post.create()` fail ho jaye, toh `catch` block mein `deleteStoredFile()` call hota hai taaki Cloudinary par orphan file na bache! Good practice.

5. **Feed Update (`client/src/App.jsx`):**
   - Server `201 { post }` wapas bhejta hai (with populated `uploader` info).
   - Frontend `handleUploaded(newPost)` call karke state (`posts`, `myActivePosts`, `profileStats`) update karta hai, `/` pe navigate karta hai, aur success toast dikhata hai.

---

## 3. Backend (Express + Mongoose)

### Folder Structure (`server/`)
```text
server/
├── scripts/makeAdmin.js      # CLI script: kisi email ko admin banane ke liye
├── uploads/                  # Dev mode local file fallback
└── src/
    ├── index.js              # App entry point, CORS, Helmet, routes, error handler
    ├── config/               # db.js (Mongo), cloudinary.js (Storage)
    ├── middleware/           # auth.js, security.js, upload.js
    ├── models/               # User.js, Post.js, Comment.js, Report.js, AdminLog.js
    ├── routes/               # auth.js, users.js, posts.js, comments.js, admin.js
    └── utils/                # formatters.js, http.js, storage.js
```

### 4 Core Concepts (Real Examples ke Saath)

1. **Route (Rasta / URL handler):**
   - Batata hai ki kaunse HTTP method + path pe kya code chalega.
   - Example: `server/src/routes/posts.js` mein `router.get("/", ...)` feed deta hai, `router.post("/", ...)` upload karta hai.

2. **Controller (Logic wala code):**
   - Interview mein honest rehna! **Is project mein alag `controllers/` folder nahi hai.**
   - Route handlers (`async (req, res, next) => { ... }`) ke andar hi controller logic likha hai (`server/src/routes/*.js`).
   - Agar interviewer pooche "kya improve karoge?", toh tum bol sakte ho: "Abhi `posts.js` (718 lines) aur `admin.js` (812 lines) mein route aur logic saath hain, main unhe `controllers/` + `services/` mein split karunga."

3. **Model (Database Schema / Structure):**
   - Mongoose model batata hai ki collection ke har document mein kaunse fields honge, type kya hoga, aur validation rules kya hain.
   - Real examples:
     - `server/src/models/User.js` — `name`, `email` (unique), `password`, `course`, `year`, `bio`, `avatar`, `role` (`student`/`admin`), `isBanned`, `savedPosts`.
     - `server/src/models/Post.js` — `title`, `subject`, `course`, `year`, `type`, `tags`, `isArchived`, `isHidden`, `likes`, `likesCount`, `commentsCount`, `savesCount`, `fileUrl`, `storage`, `uploader`.
     - `server/src/models/Comment.js` — `post`, `author`, `text` (max 300).
     - `server/src/models/Report.js` — `targetType` (`post`/`comment`), `post`, `comment`, `reporter`, `reason`, `note`, `status`.
     - `server/src/models/AdminLog.js` — admin ne kis user ko delete kiya uska audit record.

4. **Middleware (Beech ka Guard / Filter):**
   - Request aur final route ke **beech** mein chalta hai (`(req, res, next)`).
   - Real examples:
     - `helmetMiddleware` (`server/src/middleware/security.js`): security headers lagata hai.
     - `sanitizeInputs` (`server/src/middleware/security.js`): keys se `$` aur `.` hatata hai (NoSQL injection se bachne ke liye).
     - `apiLimiter`, `authLimiter`, `uploadLimiter` (`server/src/middleware/security.js`): rate limiting (spam रोकने ke liye).
     - `requireAuth`, `requireAdmin`, `optionalAuth` (`server/src/middleware/auth.js`).
     - `uploadMiddleware` & `verifyPostFileMime` (`server/src/middleware/upload.js`).

```js
// server/src/index.js — middleware order
app.use(helmetMiddleware);
app.use(cors({ ... }));
app.use(express.json({ limit: "100kb" }));
app.use(sanitizeInputs);
app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/posts", postRoutes);
```

---

## 4. Frontend (React + Vite)

### Folder Structure (`client/src/`)
```text
client/src/
├── main.jsx          # React entry (StrictMode + ErrorBoundary)
├── App.jsx           # Router + saara global state + handlers (2,394 lines)
├── index.css         # Poora CSS styling (2,313 lines)
├── api/
│   ├── api.js        # Central fetch wrapper, token, retries, all API calls
│   └── health.js     # API_URL config + warmBackend()
├── components/       # 19 UI components (PostCard, CommentSheet, AdminPage, ProfilePage...)
└── utils/            # errors.js, files.js, native.js, offlineDb.js, time.js, usePwaInstall.js
```

### Routing (No `react-router`!)
Is project mein lightweight **custom History API router** hai inside `client/src/App.jsx`:
- `parseRoute(pathname)` URL padh kar object return karta hai:

```js
// client/src/App.jsx
function parseRoute(pathname) {
  const cleanPath =
    pathname && pathname.length > 1
      ? pathname.replace(/\/+$/, "")
      : pathname || "/";

  if (cleanPath === "/" || cleanPath === "") return { name: "feed" };
  if (cleanPath === "/profile") return { name: "profile" };
  if (cleanPath === "/admin") return { name: "admin" };
  if (cleanPath === "/saved") return { name: "saved" };
  if (cleanPath === "/offline") return { name: "offline" };
  if (cleanPath === "/upload") return { name: "upload" };
  ...
}
```
- `navigate(path)` calls `window.history.pushState(...)` aur `setRoute(parseRoute(path))`.
- Browser Back/Forward button ke liye `window.addEventListener("popstate", ...)` laga hai.
- Server side (Vercel) pe `client/vercel.json` har URL ko `/index.html` pe rewrite karta hai, taaki `/post/123` directly refresh karne pe 404 na aaye.

### State Management
- **Redux ya Zustand nahi hai.** Saara shared state `App.jsx` ke andar React hooks (`useState`, `useCallback`, `useMemo`, `useRef`, `useEffect`) se manage hota hai.
- Data child components ko **props** se milta hai (e.g., `posts`, `user`, `onLikePost`, `onOpenComments`).
- **Stale request protection:** `feedReqIdRef`, `detailReqIdRef`, etc. (refs) track karte hain ki latest request ka response hi UI update kare.

### Central API Client (`client/src/api/api.js` + `health.js`)
Ek hi file mein saare backend calls hain (`fetchPosts`, `createPost`, `toggleLikePost`, `fetchAdminUsers`, etc.).
Uske 4 smart features:
1. **Auto JWT Header:** `localStorage` se token read karke `Authorization: Bearer <token>` add karta hai.
2. **401 Auto-Logout:** Agar protected API `401` de, toh token clear karke `subscribeAuthExpired` ke through user ko `/login` bhej deta hai.
3. **60s Timeout + GET Auto-Retry:** Network fail/timeout/`502`/`503`/`504` pe GET calls ko `2s`, `5s`, `10s` baad retry karta hai (`GET_RETRY_DELAYS_MS`).
4. **Server Waking Banner:** Agar koi request **4 second** se zyada le (`WAKING_THRESHOLD_MS = 4000`), toh UI pe banner aa jata hai: *"Waking up the server..."*.

### Loading & Error States
- **Loading:** Feed mein shimmer skeletons (`FeedSkeleton` in `client/src/components/FeedList.jsx`), comments sheet mein `CommentSkeleton`, forms mein button `"Uploading..."` / `disabled`.
- **Errors (User-friendly only!):** `client/src/utils/errors.js` technical errors (Mongo, stack trace, URLs) ko filter karke simple message dikhata hai (`"We're having trouble loading this right now..."`). Technical details sirf `import.meta.env.DEV` mein console log hote hain (`logDevError`).
- **UI Components:** `StatusCard.jsx` (retry button / Go to Feed for 404), `toast-banner` (4 sec auto-dismiss), aur `ErrorBoundary.jsx` (agar React render crash ho jaye).

---

## 5. Features (Har Ek Short Section + Real Files)

### 1. Likes
- **Files:** `server/src/routes/posts.js` (`POST /:id/like`), `server/src/models/Post.js`, `client/src/components/PostCard.jsx`, `client/src/App.jsx` (`handleToggleLike`).
- **Kaise:** User dil dabata hai -> UI **optimistically** turant count +1/-1 kar deta hai -> Backend `$addToSet` (duplicate nahi hota, 1 user = 1 like) ya `$pull` karta hai -> fail hone pe UI rollback ho jata hai.

### 2. Bookmarks (Saved Posts)
- **Files:** `server/src/routes/posts.js` (`POST /:id/save`), `server/src/routes/users.js` (`GET /me/saved`), `server/src/models/User.js` (`savedPosts`), `client/src/components/SavedPage.jsx`.
- **Kaise:** Post ID user ke `savedPosts` array mein add/remove hoti hai aur post pe `savesCount` update hota hai. `/saved` sirf non-archived, non-hidden posts dikhata hai.

### 3. Comments (Bottom Sheet)
- **Files:** `server/src/models/Comment.js`, `server/src/routes/posts.js` (`GET/POST /:id/comments`), `server/src/routes/comments.js` (`DELETE /:id`), `client/src/components/CommentSheet.jsx`, `client/src/App.jsx`.
- **Kaise:** Kisi bhi page pe comment button dabao toh Instagram-style bottom sheet khulti hai (slide animation + swipe down to close + keyboard height adjustment). Max 300 chars. Sirf comment author ya post owner delete kar sakta hai.

### 4. Search & Filters
- **Files:** `client/src/components/FeedControls.jsx`, `client/src/App.jsx` (`debouncedSearch`), `server/src/routes/posts.js` (`GET /`).
- **Kaise:** Search input mein **400ms debounce** laga hai (har letter pe API call nahi jati!). Filter drawer mein Type, Course, Year, Subject, Sort (`Newest` / `Most liked`). Backend `escapeRegex` ke saath `$and`/`$or` regex match karta hai aur `10` posts per page (`Load more`) bhejta hai.

### 5. Archive / Edit / Delete Post
- **Files:** `server/src/routes/posts.js` (`findOwnedPost`, `PUT /:id`, `PATCH /:id/archive`, `DELETE /:id`), `client/src/components/PostCard.jsx`, `EditPostModal.jsx`, `ConfirmModal.jsx`.
- **Kaise:** Owner ko 3-dot menu milta hai. Edit mein metadata update hota hai (file change nahi hoti). Archive post ko feed/search/saved se chhupa deta hai (`isArchived: true`), profile ke `Archived` tab mein dikhta hai. Delete permanently post + comments + reports + `savedPosts` refs + Cloudinary file sab clean karta hai.

### 6. Admin & Reports
- **Files:** `server/src/models/Report.js`, `AdminLog.js`, `server/src/routes/posts.js` (`POST /:id/report`), `comments.js` (`POST /:id/report`), `admin.js`, `client/src/components/ReportModal.jsx`, `AdminPage.jsx`.
- **Kaise:** Unique partial index enforce karta hai ki 1 user 1 post/comment ko ek hi baar report kare. **5 pending reports** pe post **auto-hide** (`isHidden: true`) ho jata hai. Admin panel pe saare routes `router.use(requireAuth, requireAdmin)` se locked hain. Admin stats (MongoDB + Cloudinary usage), grouped reports (`dismiss`, `hide`, `delete`, `ban_uploader`), posts, users dekh sakta hai.
- **Delete User Cascade (`DELETE /api/admin/users/:id`):** Admin doosre admin ya khud ko delete nahi kar sakta; target user ka **exact email type** karke confirm karna padta hai. Backend uske posts, Cloudinary files/avatar, comments (+ count decrement), likes, saved refs, reports delete karke `AdminLog` entry save karta hai.

### 7. Ban / Unban
- **Files:** `server/src/routes/admin.js` (`PATCH /users/:id/ban`), `server/src/routes/auth.js` (`/login`), `server/src/middleware/auth.js` (`requireAuth`, `optionalAuth`).
- **Kaise:** Admin user ka `isBanned` toggle karta hai (khud ko ban nahi kar sakta). Kyunki `requireAuth` har request pe DB se user read karta hai, banned user ka purana JWT bhi **turant** reject ho jata hai (`403`).

---

## 6. PWA and Offline Mode

### Service Worker kya hota hai?
Service Worker ek background JS script hai jo browser aur internet ke beech proxy ki tarah baithta hai. Is project mein `vite-plugin-pwa` (Workbox) build ke time `sw.js` generate karta hai (`client/vite.config.js`).
- App ka shell (`HTML`, `JS`, `CSS`, icons) precache hota hai -> offline bhi app open ho jata hai!
- `registerType: "prompt"` aur `injectRegister: null` set hai, taaki `PwaPrompts.jsx` sirf **web** pe SW register kare (Android native app mein skip hota hai).
- Naya version aane pe banner dikhta hai: `"New version available - Refresh"`.

### Cache Storage vs IndexedDB (Interview Favourite!)

| Feature | Cache Storage (Workbox SW) | IndexedDB (`idb` library) |
| --- | --- | --- |
| **Kya store karta hai?** | HTTP Request -> Response pairs (app shell, JS/CSS, API JSON) | Structured JS objects + large binary `Blob`s (PDFs, images) |
| **Kaise use hua is app mein?** | Precached app files + `/api/posts` `StaleWhileRevalidate` cache (`client/vite.config.js`) | `campusnotes-offline` DB with 3 stores (`client/src/utils/offlineDb.js`) |
| **Limit / Use case** | Fast asset caching | Large offline files, search/filterable feed cache, upload outbox |

> **Bonus point (interview mein impress karega!):** Abhi `vite.config.js` mein `url.pathname.startsWith("/api/posts")` `StaleWhileRevalidate` use karta hai — isme `/api/posts/mine` bhi cache hone ka risk hai! Isko fix karna chahiye (sirf public `GET /api/posts` cache ho).

### "Save offline" kaise kaam karta hai?
1. User `PostCard` pe **"Save offline"** dabata hai.
2. `handleSaveOffline(post)` (`client/src/App.jsx`) calls `downloadPostBlobWithProgress()` (`client/src/api/api.js`), jo `response.body.getReader()` se stream chunks read karke `0% -> 100%` progress dikhata hai.
3. File ka `Blob` + post metadata `saveOfflinePost(post, blob)` se IndexedDB ke `offline_posts` store mein save ho jata hai (`client/src/utils/offlineDb.js`).
4. `/offline` page (`OfflinePage.jsx`) `URL.createObjectURL(blob)` banake web pe `<img>` / `<iframe>` dikhata hai, aur Android pe native Share/Open sheet kholta hai. Cleanup mein `URL.revokeObjectURL` call hota hai (no memory leak!).

### Offline Upload Queue (Outbox) kaise sync hota hai?
1. Jab user offline ho (ya upload network/`502`/`503`/`504` se fail ho), `UploadForm.jsx` post data + file `Blob` ko `upload_outbox` store mein `"pending"` status ke saath save kar deta hai (har item mein `userId` stored hai).
2. `ProfilePage.jsx` mein **Upload Outbox** list dikhti hai (`Pending upload` / `Failed`, `Retry` / `Remove`).
3. Jaise hi internet wapas aata hai (`online` event ya app boot online), `syncOutbox(userId)` (`client/src/App.jsx`) ek-ek karke pending items ka `FormData` banata hai, `createPost()` call karta hai, success pe outbox se delete karta hai, aur toast dikhata hai: `"Your pending notes were uploaded"`.

---

## 7. Capacitor and Capgo (Web -> Android App + Live Updates)

### Web App se Android App kaise banta hai?
Capacitor ek native container hai jo tumhare built React web app (`client/dist`) ko Android ke **WebView** mein chalata hai, aur native features (StatusBar, Back button, Filesystem, Share) JS bridge se deta hai.

```text
client/src (React)
   --[ vite build --mode app ]--> client/dist (HTML/JS/CSS)
   --[ npx cap sync android ]---> client/android/app/src/main/assets/public/
   --[ Gradle / Android Studio ]-> app-debug.apk / app-release.apk
```

Real files:
- `client/capacitor.config.json`: `appId: "com.campusnotes.app"`, `webDir: "dist"`, `androidScheme: "https"`, StatusBar indigo `#4f46e5`, SplashScreen config.
- `client/android/app/src/main/java/com/campusnotes/app/MainActivity.java`: `BridgeActivity` extend karta hai + `EdgeToEdge.enable(this)`.
- `client/src/utils/native.js`: `Capacitor.isNativePlatform()` check karke native code chalata hai (web pe skip hota hai).
  - Online PDF/image -> `@capacitor/browser`
  - Download / Offline open -> `@capacitor/filesystem` + `@capacitor/share`
  - Hardware Back button -> modals/comment sheet close, history back, ya app exit.

### Capgo Live Updates (OTA — bina naye APK ke!)
Chhote UI/React/CSS bugs fix karne ke liye har baar naya APK bhejne ki zaroorat nahi!
- `client/capacitor.config.json` mein configured:

```json
"CapacitorUpdater": {
  "autoUpdate": true,
  "defaultChannel": "production",
  "resetWhenUpdate": true
}
```
- **Release step (`client/package.json` + `client/scripts/ota-upload.mjs`):**
  1. `npm run ota:upload` (with `CAPGO_API_KEY` env var) pehle `vite build --mode app` chalata hai.
  2. Phir `@capgo/cli@8.132.3` se `client/dist` Capgo cloud ke `production` channel pe upload karta hai.
- **User ke phone pe (`client/src/utils/native.js`):**
  - App open hone pe Capgo background mein naya bundle download karta hai.
  - Next open pe naya bundle load hota hai.
  - JS startup pe `CapacitorUpdater.notifyAppReady()` call karta hai — agar ye call nahi hua (broken bundle crash!), toh Capgo **automatically purane working bundle pe rollback** kar deta hai!
- **Kab naya APK chahiye?** Jab koi native plugin (`@capacitor/*`), `AndroidManifest.xml` permission, icon/splash, ya `build.gradle` SDK version change ho.

---

## 8. Deployment (Env Vars, CORS, Render Sleep, UptimeRobot)

### Environment Variables (Sirf Naam — No Values!)
Secrets code mein kabhi commit nahi hote (`.env` `.gitignore` mein hai).
- **Server (Render):** `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- **Client (Vercel / `.env.app`):** `VITE_API_URL` (production build mein localhost fallback nahi hai!).
- **Release script (local shell):** `CAPGO_API_KEY`.

### CORS (Cross-Origin Resource Sharing)
Vercel frontend (`https://campus-notes-*.vercel.app`) aur Render backend (`https://...onrender.com`) alag domains pe hain. Security ke liye browser dusre domain se response block kar deta hai jab tak backend allow na kare.
`server/src/index.js` ek `allowedOrigins` whitelist banata hai:
- `CLIENT_URL` env var (comma-separated origins)
- Localhost dev origins (sirf non-production mein)
- Android WebView origins (`https://localhost`, `http://localhost`, `capacitor://localhost`)
- Hardcoded Vercel production origins

Agar koi unknown origin request bheje -> CORS middleware `403` throw karta hai.

### Render Sleep kyu hota hai?
Render ka **Free Tier** ~15 minute bina traffic ke backend container ko **sleep (spin down)** kar deta hai taaki server cost bache. Jab pehla user wapas aata hai, toh server ko jaagne (cold start) mein **30–60 seconds** lag sakte hain.

### UptimeRobot kyu? (+ App ka Backup Plan)
- **UptimeRobot** (ya Better Stack) har 5–14 minute mein `GET /api/health` ping karta hai, jisse Render warm rehta hai aur sleep nahi hota.
- Aur agar kabhi sleep ho bhi jaye, toh humara frontend ready hai:
  1. `warmBackend()` (`client/src/api/health.js`) app load pe silent `/api/health` call fire karta hai.
  2. `api.js` 60s timeout + GET retries (`2s`, `5s`, `10s`) karta hai.
  3. 4s se zyada delay pe user ko `"Waking up the server..."` banner dikhta hai.

---

## 9. Placement Interview Prep

### A. 25 Interview Questions & Short Model Answers

1. **Q: CampusNotes kya project hai? Short mein batao.**
   - *A:* Ye ek MERN + PWA + Capacitor Android app hai jahan college students notes aur question papers share karte hain. Isme auth, feed search/filters, likes/comments/bookmarks, offline reading/upload queue, aur admin moderation panel hai.

2. **Q: MongoDB mein PDF/images directly kyu nahi store karte?**
   - *A:* MongoDB documents ka 16 MB limit hota hai aur free tier (M0) 512 MB hai. Heavy files Cloudinary pe rakhte hain aur DB mein sirf `fileUrl`, `publicId`, aur metadata save karte hain — fast aur scalable.

3. **Q: Cloudinary ki jagah local `server/uploads/` production mein kyu nahi use kiya?**
   - *A:* Render ki disk ephemeral (temporary) hoti hai — restart/redeploy pe files delete ho jaati hain. Isliye `server/src/index.js` production mein Cloudinary ke bina server start hi nahi hone deta.

4. **Q: JWT kaise kaam karta hai? Login ke baad har request kaise verify hoti hai?**
   - *A:* Login pe server `jwt.sign({ userId }, secret, { expiresIn: "7d" })` se signed token deta hai. Frontend `Authorization: Bearer <token>` bhejta hai. `requireAuth` middleware `jwt.verify()` se signature validate karke user DB se load karta hai.

5. **Q: Agar admin kisi user ko ban kare, toh uska purana JWT kab tak kaam karega?**
   - *A:* Zero seconds — **turant band** ho jayega. Kyunki `requireAuth` aur `optionalAuth` har request pe DB se fresh user read karke `user.isBanned` check karte hain.

6. **Q: Password hashing ke liye `bcrypt` kyu? Encryption kyu nahi?**
   - *A:* Password wapas read karne ki zaroorat nahi hoti. `bcrypt` one-way slow hashing + random salt karta hai, jo brute-force aur rainbow table attacks se bachata hai.

7. **Q: File upload validation kaise kiya? Sirf extension check karna kaafi hai?**
   - *A:* Nahi, extension spoof ho sakta hai. `server/src/middleware/upload.js` 3 checks karta hai: Multer size limit (10 MB / 2 MB), extension + MIME check, aur `detectMimeFromBuffer()` se binary **magic bytes** verification (PDF/JPG/PNG/WEBP).

8. **Q: NoSQL injection se kaise bachaya?**
   - *A:* `sanitizeInputs` middleware (`server/src/middleware/security.js`) `req.body`, `req.query`, `req.params` se `$`, `.`, aur `__proto__` keys recursively strip kar deta hai. Search regex ke liye `escapeRegex()` use kiya hai.

9. **Q: Express middleware order kyu important hai?**
   - *A:* Middleware top-to-bottom run hote hain. `helmet`, `cors`, `express.json`, `sanitizeInputs`, `apiLimiter` routes se pehle lagte hain, aur global error handler (`(err, req, res, next)`) sabse last mein.

10. **Q: Like button mein duplicate like kaise roka?**
    - *A:* MongoDB ka `$addToSet` operator array mein sirf unique user IDs rakhta hai (`server/src/routes/posts.js`). Toggle ke time `$pull` ya `$addToSet` use hota hai.

11. **Q: Optimistic UI update kya hota hai? Tumne kahan use kiya?**
    - *A:* API response ka wait kiye bina UI ko turant update karna taaki app snappy lage. Humne like, bookmark, comment delete, edit, archive, aur delete mein optimistic updates with rollback-on-error use kiya hai.

12. **Q: Feed search mein debouncing kyu lagaya?**
    - *A:* `App.jsx` mein 400 ms debounce hai. Isse user `"DBMS"` type karte waqt 4 API calls ki jagah rukne ke baad sirf 1 call jaati hai — server load aur flickering dono kam hote hain.

13. **Q: Pagination kaise implemented hai?**
    - *A:* Server pe `PAGE_SIZE = 10` ke saath `.skip((page - 1) * 10).limit(10)` aur `hasMore` flag return hota hai. Frontend `"Load more"` button pe next page append karta hai.

14. **Q: `Post` schema mein `likesCount` alag se kyu rakha jab `likes` array hai?**
    - *A:* `Sort: Most liked` ke liye denormalized `likesCount` field pe compound index `{ isArchived: 1, isHidden: 1, likesCount: -1, createdAt: -1 }` banaya hai. Isse DB fast sort kar pata hai.

15. **Q: Post delete karne pe orphan data ka kya hota hai?**
    - *A:* Delete handler post ke saath uske comments, reports, sab users ke `savedPosts` references (`$pull`), aur Cloudinary/local file sab clean karta hai.

16. **Q: Ek user ek post ko 5 baar report karke auto-hide na kar de, ye kaise roka?**
    - *A:* `Report` model pe **unique partial index** hai: `{ post: 1, reporter: 1 }` where `targetType: "post"` (aur same comments ke liye). DB level pe hi duplicate report `11000` error se block ho jata hai.

17. **Q: Admin "Delete user" mein cascade deletion aur transaction kaise handle kiya?**
    - *A:* `runInOptionalTransaction()` MongoDB Atlas replica set pe transaction chalata hai (taaki aadha delete na ho), aur standalone dev DB pe gracefully fallback karta hai. Posts, files, comments (+ counts), likes, saves, reports sab remove hoke `AdminLog` entry banti hai.

18. **Q: `react-router` ki jagah custom router kyu? Refresh pe 404 kyu nahi aata?**
    - *A:* Routes simple the (`/` se `/admin`), isliye `parseRoute` + `pushState` + `popstate` se bundle light raha. Vercel `vercel.json` mein rewrite `"/(.*) -> /index.html"` hai, isliye deep links refresh pe kaam karte hain.

19. **Q: State management ke liye Redux kyu nahi use kiya?**
    - *A:* App ka scope medium hai, isliye `App.jsx` ke React hooks aur props se kaam ban gaya aur extra boilerplate nahi aaya. Scale karne pe main Context ya Zustand pe migrate karunga.

20. **Q: Cache Storage aur IndexedDB mein difference kya hai?**
    - *A:* Cache Storage HTTP request/response pairs cache karta hai (service worker precaching). IndexedDB structured JS data aur large binary `Blob`s store karta hai — jaise humare downloaded offline PDFs aur upload outbox.

21. **Q: Offline upload outbox kaise kaam karta hai?**
    - *A:* Offline submit karne pe file `Blob` + metadata IndexedDB `upload_outbox` store mein save hota hai. Internet wapas aane pe (`online` event) `syncOutbox()` loop chala ke FormData upload karta hai aur success pe queue se hata deta hai.

22. **Q: Service Worker `registerType: "prompt"` aur `injectRegister: null` kyu rakha?**
    - *A:* Taaki web users ko smooth update banner dikhe aur reload control user ke paas ho, aur Capacitor Android app ke andar web SW bilkul register na ho (wahan Capgo OTA use hota hai).

23. **Q: Capacitor aur React Native mein difference? Tumne Capacitor kyu choose kiya?**
    - *A:* React Native native UI widgets render karta hai aur alag codebase mangta hai. Capacitor existing React/Vite web app ko Android WebView mein wrap karke native plugin bridge deta hai — ek hi codebase se Web PWA + Android APK dono ban gaye.

24. **Q: Capgo live updates mein `notifyAppReady()` kya karta hai?**
    - *A:* Naye OTA bundle ke boot hone pe ye confirm karta hai ki app crash nahi hui. Agar koi broken JS update crash kar jaye aur `notifyAppReady()` call na ho, toh Capgo auto-rollback karke purana working bundle chala deta hai.

25. **Q: CORS kya hai aur Render sleep problem kaise solve ki?**
    - *A:* CORS browser ka security check hai jo alag origins ke cross-domain requests restrict karta hai; backend `allowedOrigins` whitelist se Vercel aur Capacitor origins allow karta hai. Render free tier 15 min idle pe sleep karta hai, isliye UptimeRobot `/api/health` ping karta hai aur frontend pe warmup + retry + waking banner laga hai.

### B. 5 "What Would You Improve?" Answers (Real Codebase Se!)
1. **Download endpoint security & streaming:** `GET /api/posts/:id/download` abhi `isArchived`/`isHidden` check nahi karta aur file ko RAM mein buffer (`arrayBuffer()`) karta hai. Main isme `optionalAuth`, visibility check, aur Node `Readable.fromWeb().pipe(res)` streaming add karunga.
2. **Service Worker & Logout Privacy:** Workbox abhi `/api/posts/mine` bhi cache kar sakta hai aur logout pe IndexedDB `feed_cache` clear nahi hota. Main caching ko sirf public unauthenticated `GET /api/posts` tak limit karunga aur logout pe saare user caches clear karunga.
3. **Delete User Transaction Order & N+1:** `DELETE /api/admin/users/:id` mein Cloudinary files DB transaction commit hone se **pehle** delete ho rahi hain aur comment counts ek `for` loop mein decrement ho rahe hain. Main DB commit ke baad file deletion run karunga aur `Post.bulkWrite()` use karunga.
4. **Architecture, Code Splitting & Optimization:** `App.jsx` (2,394 lines) aur backend route files ko hooks/controllers mein split karunga, `AdminPage`/`OfflinePage` ko `React.lazy()` se lazy-load karunga, aur Cloudinary URLs pe `f_auto,q_auto,w_800` transforms lagaunga.
5. **Security & Testing Polish:** Android manifest mein `network_security_config.xml` attach karunga (API 26–27 cleartext block + `allowBackup="false"`), password change pe existing JWTs invalidate karunga (`passwordChangedAt`), aur Vitest + Supertest se auth/ownership/cascade tests likhunga.

### C. 60-Second Project Pitch (Interview / Resume Intro)
> *"CampusNotes is a full-stack MERN, PWA, and Capacitor Android app built for college students to share lecture notes and past question papers. On the backend, I built a Node.js/Express REST API with MongoDB Atlas, Mongoose schemas, JWT auth with bcrypt hashing, role-based admin moderation, rate limiting, NoSQL sanitization, and Multer + magic-byte validation uploading PDFs and images to Cloudinary. On the frontend, I built a mobile-first React + Vite SPA with a custom History API router, debounced search and expandable filters, optimistic likes and bookmarks, an Instagram-style swipeable comments bottom sheet, and cold-start retry handling for Render. To make it reliable on poor college Wi-Fi, I added a Workbox service worker plus IndexedDB offline reading and an auto-syncing upload outbox queue. Finally, I wrapped the same codebase into an Android APK with Capacitor and configured Capgo OTA live updates, deploying the web app on Vercel and the API on Render."*

---

## 10. 7-Day Learning Plan (Read + Small Exercise Daily)

| Day | Files to Read | Small Exercise |
| --- | --- | --- |
| **Day 1 — Setup & Entry Points** | `README.md`, `server/src/index.js`, `server/src/config/db.js`, `client/src/main.jsx` | App locally run karo (`server` + `client`). `GET /api/health` mein `{ status: "ok", uptime: process.uptime() }` return karke `curl` se check karo (baad mein revert kar dena). |
| **Day 2 — Models & Database** | `server/src/models/User.js`, `Post.js`, `Comment.js`, `Report.js`, `AdminLog.js` | Practice branch pe `Post` model mein ek optional field `semester` (String, max 20) add karo aur `formatPost()` mein expose karo. |
| **Day 3 — Auth, JWT & Middleware** | `server/src/middleware/auth.js`, `security.js`, `server/src/routes/auth.js`, `client/src/components/AuthForm.jsx` | `POST /api/auth/login` se mile JWT ko `jwt.io` pe decode karke dekho (`userId`, `iat`, `exp`). Ek bug fix try karo: `auth.js` mein `jwt.verify` pe `{ algorithms: ["HS256"] }` add karo. |
| **Day 4 — Posts, Uploads & Cloudinary** | `server/src/middleware/upload.js`, `server/src/utils/storage.js`, `server/src/config/cloudinary.js`, `server/src/routes/posts.js` | `GET /api/posts/:id/download` mein `optionalAuth` + `isArchived`/`isHidden` check add karne ki practice karo. Test karo ki archived post dusre user ko `404` deta hai. |
| **Day 5 — React Architecture & Central API** | `client/src/api/api.js`, `health.js`, `client/src/utils/errors.js`, `client/src/App.jsx` (pehle `parseRoute`, `loadFeed`, `handleToggleLike`) | Ek naya read-only endpoint `GET /api/posts/stats/summary` (total active posts count) likho aur `FeedControls` ke upar chhota badge dikhao. |
| **Day 6 — Features, Offline & PWA** | `client/src/components/PostCard.jsx`, `CommentSheet.jsx`, `FeedControls.jsx`, `OfflinePage.jsx`, `client/src/utils/offlineDb.js`, `client/vite.config.js` | DevTools -> Application tab kholo. Cache Storage aur IndexedDB (`campusnotes-offline`) inspect karo. Ek note offline save karke Network -> Offline pe test karo! |
| **Day 7 — Admin, Capacitor & Mock Interview** | `server/src/routes/admin.js`, `client/src/components/AdminPage.jsx`, `client/capacitor.config.json`, `client/src/utils/native.js`, `client/scripts/ota-upload.mjs` | `node server/scripts/makeAdmin.js` se khud ko admin banao aur Reports/Users tabs explore karo. Phir mirror/friend ke saamne 60-second pitch aur 5 random interview questions bol ke practice karo! |

---

Good luck! Real code samajh ke bolna interview mein bahut alag confidence deta hai. Ab quiz ke liye ready ho jao!
