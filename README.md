# CampusNotes

A mobile-first MERN + PWA web app where college students share lecture notes and past question papers in an Instagram-style feed, with full offline reading and queued uploads.

## Tech Stack

- **Frontend (`/client`)**: React + Vite + `vite-plugin-pwa` + `idb` (IndexedDB)
- **Backend (`/server`)**: Node.js + Express + Mongoose + JWT + bcryptjs + Multer
- **Storage**: Cloudinary when credentials are configured, with automatic fallback to local disk storage in `server/uploads/`

## Features Implemented

- **Auth**: Student signup/login (`name`, `email`, `password`, `course`, `year`) with `bcryptjs` + JWT
- **Feed & Discovery (`/`)**: Debounced (400ms) search across title, subject, and tags; filters for course, year, subject, and type (`Notes` / `Question Paper`); active filter chips + `Clear all`; sort by `Newest` or `Most liked`; `Load more` pagination (10 posts per page)
- **Engagement**: Optimistic heart Likes (1 per user), Bookmarks + dedicated `/saved` page, and `/post/:id` detail page with Comments (max 300 chars; author or post owner can delete)
- **Upload (`/upload`)**: Share Notes or Question Papers (PDF or image, max 10MB); automatically queues to an IndexedDB Outbox when offline
- **Profile (`/profile`)**: Profile header (avatar, bio, member since, post stats), Edit Profile (with avatar upload max 2MB & 160-char bio), Change Password, `My Posts` & `Archived` tabs, Upload Outbox (`Pending upload`, retry/remove), and Log out confirmation modal
- **Public Profile (`/user/:id`)**: View another student's profile details and active posts
- **Post Management**: Owner-only three-dot menu to Edit (`title`, `subject`, `type`, `tags`), Archive / Unarchive (archived posts never appear in feed, search, or saved lists), and Delete (with confirmation modal and storage cleanup)
- **PWA & Offline Mode (`/offline`)**:
  - Installable standalone web app manifest (`CN` icons `192x192`, `512x512`, and `512x512` maskable), app shell precaching, `beforeinstallprompt` install banner, and `"New version available - Refresh"` update prompt
  - Save individual PDFs and images for offline reading in IndexedDB with progress indicator, storage usage stats, inline PDF/image viewer, and `"Clear all offline files"`
  - Cached feed browsing (first 2 pages cached in IndexedDB + Workbox stale-while-revalidate runtime caching for `/api/posts`), `"You are offline. Showing saved content."` banner, and disabled online-only actions with tooltips when offline
  - Offline upload outbox that auto-syncs pending uploads when connection returns

## Project Structure

```text
.
├── client/                 # React + Vite PWA frontend
│   ├── public/icons/       # 192x192, 512x512, and maskable CN PNG icons
│   ├── src/
│   │   ├── api/            # Health check, API client, and blob download with progress
│   │   ├── components/     # AuthForm, FeedControls, FeedList, PostCard, PostDetailPage, SavedPage, OfflinePage, PwaPrompts, UploadForm, ProfilePage, PublicProfilePage, Modals
│   │   ├── utils/          # Relative time formatting and IndexedDB stores (offlineDb.js)
│   │   ├── App.jsx
│   │   └── index.css
│   ├── vite.config.js      # Vite + VitePWA manifest & Workbox caching
│   ├── .env.example
│   └── package.json
├── server/                 # Express + Mongoose backend
│   ├── src/
│   │   ├── config/         # MongoDB and Cloudinary helpers
│   │   ├── middleware/     # JWT auth (requireAuth / optionalAuth) and Multer validation
│   │   ├── models/         # User, Post (with text index), and Comment schemas
│   │   ├── routes/         # /api/auth, /api/users, /api/posts, and /api/comments routes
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

### 4. Verify Health Endpoint

```bash
curl http://localhost:5000/api/health
```

Expected response when MongoDB is connected:
```json
{"status":"ok","db":"connected"}
```

## API Endpoints

### Health & Auth
- `GET /api/health` — Returns `{ status: "ok", db: "connected" }` when database is connected
- `POST /api/auth/signup` — Register student account (`name`, `email`, `password`, `course`, `year`)
- `POST /api/auth/login` — Authenticate and receive a JWT
- `GET /api/auth/me` — Get current logged-in student (JWT required)

### Users & Profiles (JWT Required)
- `GET /api/users/me` — Get current user's profile and post stats (`totalPosts`, `activePosts`, `archivedPosts`)
- `PUT /api/users/me` — Update `name`, `course`, `year`, `bio` (max 160 chars), and optional `avatar` image (max 2MB)
- `PUT /api/users/me/password` — Change password (`currentPassword`, `newPassword` min 6 chars)
- `GET /api/users/me/saved` — List current user's bookmarked active posts (excludes archived posts)
- `GET /api/users/:id` — Get a student's public profile (no email/password) and active posts

### Posts, Likes, Saves & Comments
- `GET /api/posts?search=&course=&year=&subject=&type=&sort=&page=` — Search, filter, sort (`newest` | `likes`), and paginate active posts (10 per page; returns `posts`, `total`, `page`, `hasMore`, `filterOptions`; excludes archived posts)
- `GET /api/posts/mine?status=active|archived` — List the logged-in student's active or archived posts (JWT required)
- `GET /api/posts/:id` — Get full post details (archived posts hidden from non-owners)
- `POST /api/posts` — Upload a post (`title`, `subject`, `course`, `year`, `type`, optional `tags`, `file` PDF/image max 10MB, JWT required)
- `PUT /api/posts/:id` — Edit `title`, `subject`, `type`, `tags` of an owned post (JWT + owner required, `403` otherwise)
- `PATCH /api/posts/:id/archive` — Toggle archive status of an owned post (JWT + owner required, `403` otherwise)
- `DELETE /api/posts/:id` — Permanently delete an owned post, its comments, saved references, and stored file (JWT + owner required, `403` otherwise)
- `POST /api/posts/:id/like` — Toggle like on an active post, max 1 per user (JWT required)
- `POST /api/posts/:id/save` — Toggle bookmark save on an active post (JWT required)
- `GET /api/posts/:id/comments` — List comments for a post (newest first)
- `POST /api/posts/:id/comments` — Add a comment (max 300 chars, JWT required)
- `DELETE /api/comments/:id` — Delete a comment (JWT required; only comment author or post owner allowed, `403` otherwise)
- `GET /api/posts/:id/download` — Download the uploaded attachment
