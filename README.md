# CampusNotes

A mobile-first MERN + PWA web app where college students share lecture notes and past question papers in an Instagram-style feed, with full offline reading, queued uploads, and community moderation.

## Tech Stack

- **Frontend (`/client`)**: React + Vite + `vite-plugin-pwa` + `idb` (IndexedDB)
- **Backend (`/server`)**: Node.js + Express + Mongoose + JWT + bcryptjs + Multer + Helmet + `express-rate-limit`
- **Storage**: Cloudinary when credentials are configured, with automatic fallback to local disk storage in `server/uploads/`

## Features Implemented

- **Auth & Roles**: Student signup/login (`name`, `email`, `password`, `course`, `year`) with `bcryptjs`, JWT, `student`/`admin` roles, and suspension (`isBanned`) enforcement
- **Feed & Discovery (`/`)**: Debounced (400ms) search across title, subject, and tags; filters for course, year, subject, and type (`Notes` / `Question Paper`); active filter chips + `Clear all`; sort by `Newest` or `Most liked`; `Load more` pagination (10 posts per page)
- **Engagement**: Optimistic heart Likes (1 per user), Bookmarks + dedicated `/saved` page, and `/post/:id` detail page with Comments (max 300 chars; author or post owner can delete)
- **Upload (`/upload`)**: Share Notes or Question Papers (verified PDF, JPG, PNG, or WEBP via magic-byte inspection, max 10MB); automatically queues to an IndexedDB Outbox when offline
- **Profile (`/profile`)**: Profile header (avatar, bio, member since, post stats), Edit Profile (with avatar upload max 2MB & 160-char bio), Change Password, `My Posts` & `Archived` tabs, Upload Outbox (`Pending upload`, retry/remove), Admin Panel shortcut for admins, and Log out confirmation modal
- **Public Profile (`/user/:id`)**: View another student's profile details and active posts
- **Post Management**: Owner-only three-dot menu to Edit (`title`, `subject`, `type`, `tags`), Archive / Unarchive (archived/hidden posts never appear in feed, search, or saved lists), and Delete (with confirmation modal and storage cleanup)
- **Moderation & Admin (`/admin`)**:
  - Report posts (via three-dot menu on others' posts) or comments (with reasons `Spam`, `Copyrighted content`, `Inappropriate`, `Wrong or misleading`, `Other` + optional 200-char note; 1 report per user per post/comment)
  - Automatic hiding (`isHidden = true`) when a post reaches 5 pending reports
  - Admin Dashboard stats (users, posts, comments, pending reports, posts in last 7 days), grouped Reports moderation (`Dismiss`, `Hide`, `Delete` with file cleanup, `Ban uploader`), Posts management (`search`, `Hide`/`Unhide`, `Delete`), and Users management (`search`, `postCount`, `Ban`/`Unban`, `Promote`/`Demote` admin; admins cannot ban or demote themselves)
- **Security Hardening**: `helmet`, rate limiting (`express-rate-limit` with stricter limits on signup, login, and uploads), request body size limits, MongoDB operator sanitization (`$`, `.`), binary magic-byte MIME verification (PDF, JPG, PNG, WEBP only), and stripping password hashes/emails from public responses
- **PWA & Offline Mode (`/offline`)**: Installable standalone web app manifest (`CN` icons), app-shell precaching, install/update banners, offline reading from IndexedDB with progress indicator and viewer, cached feed browsing, and automatic outbox upload sync when online

## Project Structure

```text
.
├── client/                 # React + Vite PWA frontend
│   ├── public/icons/       # 192x192, 512x512, and maskable CN PNG icons
│   ├── src/
│   │   ├── api/            # Health check, API client, and blob download with progress
│   │   ├── components/     # FeedControls, FeedList, PostCard, PostDetailPage, SavedPage, OfflinePage, PwaPrompts, UploadForm, ProfilePage, PublicProfilePage, ReportModal, AdminPage, Modals
│   │   ├── utils/          # Relative time formatting and IndexedDB stores (offlineDb.js)
│   │   ├── App.jsx
│   │   └── index.css
│   ├── vite.config.js      # Vite + VitePWA manifest & Workbox caching
│   ├── .env.example
│   └── package.json
├── server/                 # Express + Mongoose backend
│   ├── scripts/
│   │   └── makeAdmin.js    # CLI script to promote a user to admin
│   ├── src/
│   │   ├── config/         # MongoDB and Cloudinary helpers
│   │   ├── middleware/     # JWT auth (requireAuth / requireAdmin / optionalAuth), security, and magic-byte upload validation
│   │   ├── models/         # User, Post, Comment, and Report schemas
│   │   ├── routes/         # /api/auth, /api/users, /api/posts, /api/comments, and /api/admin routes
│   │   ├── utils/          # Storage and response formatters
│   │   └── index.js
│   ├── uploads/            # Local upload fallback directory
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Setup Steps

### 1. Configure Environment Variables

#### Backend (`server/.env`)
Copy `server/.env.example` to `server/.env` and fill in your values:

```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/campusnotes?retryWrites=true&w=majority
JWT_SECRET=your_strong_random_jwt_secret_here
PORT=5000
CLIENT_URL=http://localhost:5173
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

> **Note:** Leaving `CLOUDINARY_*` blank is supported—uploads automatically fall back to saving files in `server/uploads/`.

#### Frontend (`client/.env`)
Copy `client/.env.example` to `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

### 2. Install Dependencies

In one terminal:
```bash
cd server
npm install
```

In a second terminal:
```bash
cd client
npm install
```

### 3. Run Locally

Start the backend API server (port `5000`):
```bash
cd server
npm run dev
```

Start the Vite frontend dev server (port `5173`):
```bash
cd client
npm run dev
```

To preview the production PWA build with service worker and offline app shell caching:
```bash
cd client
npm run build
npm run preview
```

Open `http://localhost:5173` (or `http://localhost:4173` for `npm run preview`).

### 4. Create the First Admin

Sign up normally in the app with your email, then promote that account using the CLI seed script from `server/`:

```bash
cd server
node scripts/makeAdmin.js my@email.com
```

Log out and log back in (or refresh `/profile`) to see the **Admin Panel** link and access `/admin`.

### 5. Verify Health Endpoint

```bash
curl http://localhost:5000/api/health
```

Expected response when MongoDB is connected:
```json
{"status":"ok","db":"connected"}
```

## API Endpoints

### Health & Auth
- `GET /api/health` — Returns `{ status: "ok" }` when the service is ready
- `POST /api/auth/signup` — Register student account (`name`, `email`, `password`, `course`, `year`) [rate-limited]
- `POST /api/auth/login` — Authenticate and receive a JWT (blocks banned users with `403`) [rate-limited]
- `GET /api/auth/me` — Get current logged-in student (JWT required)

### Users & Profiles (JWT Required)
- `GET /api/users/me` — Get current user's profile and post stats (`totalPosts`, `activePosts`, `archivedPosts`)
- `PUT /api/users/me` — Update `name`, `course`, `year`, `bio` (max 160 chars), optional `avatar` image (JPG/PNG/WEBP, max 2MB), or `removeAvatar`
- `DELETE /api/users/me/avatar` — Delete current user's profile avatar from storage
- `PUT /api/users/me/password` — Change password (`currentPassword`, `newPassword` min 6 chars)
- `GET /api/users/me/saved` — List current user's bookmarked active posts (excludes archived and hidden posts)
- `GET /api/users/:id` — Get a student's public profile (no email/password) and active visible posts

### Posts, Likes, Saves, Comments & Reports
- `GET /api/posts?search=&course=&year=&subject=&type=&sort=&page=` — Search, filter, sort (`newest` | `likes`), and paginate active visible posts (10 per page; excludes archived and hidden posts)
- `GET /api/posts/mine?status=active|archived` — List the logged-in student's active or archived posts (JWT required)
- `GET /api/posts/:id` — Get full post details (archived/hidden posts restricted to owner/admin)
- `POST /api/posts` — Upload a post (`title`, `subject`, `course`, `year`, `type`, optional `tags`, `file` verified PDF/JPG/PNG/WEBP max 10MB, JWT required) [rate-limited]
- `PUT /api/posts/:id` — Edit `title`, `subject`, `type`, `tags` of an owned post (JWT + owner required, `403` otherwise)
- `PATCH /api/posts/:id/archive` — Toggle archive status of an owned post (JWT + owner required, `403` otherwise)
- `DELETE /api/posts/:id` — Permanently delete an owned post, its comments, reports, saved references, and stored file (JWT + owner required, `403` otherwise)
- `POST /api/posts/:id/like` — Toggle like on an active visible post, max 1 per user (JWT required)
- `POST /api/posts/:id/save` — Toggle bookmark save on an active visible post (JWT required)
- `POST /api/posts/:id/report` — Report another user's post (1 per user per post; 5 pending reports auto-hides the post, JWT required)
- `GET /api/posts/:id/comments` — List comments for a post (newest first)
- `POST /api/posts/:id/comments` — Add a comment (max 300 chars, JWT required)
- `POST /api/comments/:id/report` — Report another user's comment (JWT required)
- `DELETE /api/comments/:id` — Delete a comment (JWT required; only comment author or post owner allowed, `403` otherwise)
- `GET /api/posts/:id/download` — Download the uploaded attachment

### Admin Moderation (JWT + Admin Role Required — `403` Otherwise)
- `GET /api/admin/stats` — Total users, posts, comments, pending reports, posts in the last 7 days, plus database & Cloudinary storage metrics
- `GET /api/admin/reports` — Pending reports grouped by post (with reason counts and preview) plus pending comment reports
- `PATCH /api/admin/reports/:id` — Moderate reports (`action`: `dismiss`, `resolve`, `hide`, `delete`, or `ban_uploader`)
- `GET /api/admin/posts?search=` — Search all posts across the platform
- `PATCH /api/admin/posts/:id/hide` — Toggle `isHidden` on any post
- `DELETE /api/admin/posts/:id` — Delete any post and its stored file
- `DELETE /api/admin/comments/:id` — Delete any comment
- `GET /api/admin/users?search=` — Search users with post & comment counts (admin-only)
- `PATCH /api/admin/users/:id/ban` — Ban or unban a user (cannot ban self)
- `PATCH /api/admin/users/:id/role` — Promote or demote a user's admin role (cannot change own role)
- `DELETE /api/admin/users/:id` — Permanently delete a student account, their posts, Cloudinary/local files & avatar, comments, likes, saves, and reports, and record an `AdminLog` entry (cannot delete self or other admins)

---

## Build the Android app

CampusNotes packages the React + Vite frontend with **Capacitor** inside `client/android`. The same codebase supports both the web PWA (`npm run build`) and the native Android app (`npm run build:app`).

### 1. Configure Mobile API URL (`client/.env.app`)
Set `VITE_API_URL` in `client/.env.app` before running an app build:
```env
# Local Wi-Fi dev example (replace with your laptop's Wi-Fi IPv4 address):
VITE_API_URL=http://YOUR_LAPTOP_IP:5000/api
```
Ensure the backend is running (`server/` listens on `0.0.0.0:5000`) and Windows Defender Firewall allows inbound TCP traffic on port `5000` over your Private Wi-Fi network:
```powershell
New-NetFirewallRule -DisplayName "CampusNotes API (5000)" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Private
```

### 2. Debug APK (Local Testing)
1. Build and sync web assets into Android:
   ```bash
   cd client
   npm run build:app
   ```
2. Open the Android project in Android Studio:
   ```bash
   npm run open:android
   ```
3. In Android Studio:
   - Wait for **Gradle Sync** to finish.
   - Click **Build** -> **Build Bundle(s) / APK(s)** -> **Build APK(s)**.
   - Or via terminal: `cd client/android && .\gradlew assembleDebug`.
4. Output APK location:
   - `client/android/app/build/outputs/apk/debug/app-debug.apk`

### 3. Release & Production APK (HTTPS + Capgo Live Updates)
`client/.env.app`, `client/capacitor.config.json`, and `client/android/app/src/main/AndroidManifest.xml` are already configured for production HTTPS (`https://campus-notes-1500.onrender.com/api` with cleartext traffic removed, Capgo `@capgo/capacitor-updater` auto-updates on the `production` channel, `versionCode 3`, `versionName "1.1.0"`). Because this release adds native OTA update support (`@capgo/capacitor-updater`), install this APK manually once before pushing live UI updates.

1. Rebuild and sync web assets and Capacitor plugins into Android:
   ```bash
   cd client
   npm run build:app
   ```
2. Create an upload/signing keystore once (keep this file and passwords private):
   ```bash
   keytool -genkey -v -keystore campusnotes-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias campusnotes
   ```
3. Open Android Studio (`npm run open:android`) and click **Build** -> **Generate App Bundles or APKs** -> **Generate APKs** (for debug) or **Build** -> **Generate Signed App Bundle or APK...** (for signed release).
4. For signed release: select **APK** -> **Next**, browse to your `.jks` keystore file, enter your keystore password, key alias (`campusnotes`), and key password -> **Next**.
5. Choose the **release** build variant and click **Create**.
6. Output APK location:
   - Debug APK: `client/android/app/build/outputs/apk/debug/app-debug.apk`
   - Signed Release APK: `client/android/app/build/outputs/apk/release/app-release.apk`

## How to release a UI update

Once users have installed the `1.1.0` (`versionCode 3`) APK, web UI updates reach both the Vercel PWA and installed Android apps without building a new APK:

1. **Change code:** Edit and test your React/CSS changes locally in `client/src/`.
2. **Push for web (`git push`):** Commit and push to your repository so Vercel deploys the updated web and PWA version automatically.
3. **Upload OTA bundle (`npm run ota:upload`):** Export your Capgo API key in your shell (never commit it) and upload the production Android bundle (`dist/`) to the `production` channel:
   - PowerShell:
     ```powershell
     cd client
     $env:CAPGO_API_KEY="your_capgo_api_key"
     npm run ota:upload
     ```
   - Bash / macOS / Linux:
     ```bash
     cd client
     CAPGO_API_KEY="your_capgo_api_key" npm run ota:upload
     ```
   *(Capgo requires a unique version per bundle upload — for follow-up UI releases pass `-- --auto-bump patch` or `-- --bundle 1.1.1` after bumping `package.json`.)*
4. **Automatic delivery to users:** Installed Android apps check for updates on launch and whenever returning to the foreground, download the new bundle automatically in the background, apply it the next time users open the app, call `notifyAppReady()` on startup (auto-rolling back if a broken bundle fails to boot), and show a brief **"App updated"** toast once applied.

### When a new APK is still required
Live OTA updates only replace the web bundle (`dist/` HTML/JS/CSS/assets). Build and distribute a new native APK via `npm run build:app` whenever you make native changes:
- Installing, removing, or upgrading Capacitor plugins (`@capacitor/*`, `@capgo/*`)
- Changing Android permissions or `<application>` config in `client/android/app/src/main/AndroidManifest.xml`
- Updating app icons, splash screen assets, `appId`, or `build.gradle` settings (`versionCode` / SDK versions)
- Upgrading Capacitor core/Android major or minor native versions

### Native compatibility rule
- Always keep uploaded OTA bundles compatible with the native plugins and Capacitor APIs compiled into the installed native app version (`1.1.0`). Never upload an OTA bundle that depends on newly added native plugins or permissions before users have installed a new native APK containing them.
