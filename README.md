# CampusNotes

A mobile-first MERN web app where college students share lecture notes and past question papers in an Instagram-style feed.

## Tech Stack

- **Frontend (`/client`)**: React + Vite
- **Backend (`/server`)**: Node.js + Express + Mongoose + JWT + bcryptjs + Multer
- **Storage**: Cloudinary when credentials are configured, with automatic fallback to local disk storage in `server/uploads/`

## Features Implemented

- **Auth**: Student signup/login (`name`, `email`, `password`, `course`, `year`) with `bcryptjs` + JWT
- **Feed (`/`)**: Newest-first active post cards with uploader avatar & name, tags, image/PDF preview, and View / Download actions
- **Upload (`/upload`)**: Share Notes or Question Papers (PDF or image, max 10MB)
- **Profile (`/profile`)**: Profile header (avatar, bio, member since, post stats), Edit Profile (with avatar upload max 2MB & 160-char bio), Change Password, `My Posts` & `Archived` tabs, and Log out confirmation modal
- **Public Profile (`/user/:id`)**: View another student's profile details and active posts
- **Post Management**: Owner-only three-dot menu to Edit (`title`, `subject`, `type`, `tags`), Archive / Unarchive, and Delete (with confirmation modal and storage cleanup), backed by optimistic UI updates and toast notifications

## Project Structure

```text
.
├── client/                 # React + Vite frontend
│   ├── src/
│   │   ├── api/            # Health check and API client helpers
│   │   ├── components/     # AuthForm, UploadForm, FeedList, PostCard, ProfilePage, PublicProfilePage, Modals
│   │   ├── App.jsx
│   │   └── index.css
│   ├── .env.example
│   └── package.json
├── server/                 # Express + Mongoose backend
│   ├── src/
│   │   ├── config/         # MongoDB and Cloudinary helpers
│   │   ├── middleware/     # JWT auth and Multer file/avatar validation
│   │   ├── models/         # User and Post schemas
│   │   ├── routes/         # /api/auth, /api/users, and /api/posts routes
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

Open `http://localhost:5173` (or `http://127.0.0.1:5173`) in your browser.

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
- `GET /api/users/:id` — Get a student's public profile (no email/password) and active posts

### Posts
- `GET /api/posts` — List active (non-archived) posts sorted newest first
- `GET /api/posts/mine?status=active|archived` — List the logged-in student's active or archived posts (JWT required)
- `POST /api/posts` — Upload a post (`title`, `subject`, `course`, `year`, `type`, optional `tags`, `file` PDF/image max 10MB, JWT required)
- `PUT /api/posts/:id` — Edit `title`, `subject`, `type`, `tags` of an owned post (JWT + owner required, `403` otherwise)
- `PATCH /api/posts/:id/archive` — Toggle archive status of an owned post (JWT + owner required, `403` otherwise)
- `DELETE /api/posts/:id` — Permanently delete an owned post and its stored file (JWT + owner required, `403` otherwise)
- `GET /api/posts/:id/download` — Download the uploaded attachment
