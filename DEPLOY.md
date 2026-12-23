# CampusNotes Production Deployment Guide

Deploy the **CampusNotes** backend on **Render**, the web/PWA frontend on **Vercel**, the database on **MongoDB Atlas**, file storage on **Cloudinary**, and optionally point the **Capacitor Android app** to the live HTTPS backend.

---

## 1. Prerequisites

1. Push this repository to GitHub/GitLab (`server/.env`, `client/.env`, `client/.env.app`, `node_modules/`, `dist/`, `server/uploads/`, and Android `build/` folders are excluded by `.gitignore`).
2. **MongoDB Atlas** account with a free or paid cluster.
3. **Cloudinary** account for storing PDFs, note images, and student avatars.
4. **Render** account (backend) and **Vercel** account (frontend).

---

## 2. Database Setup (MongoDB Atlas)

1. Create a Cluster in MongoDB Atlas (or reuse an existing one).
2. Under **Database Access**, create a database user with `readWrite` permissions on the `campusnotes` database and copy the username/password.
3. Under **Network Access**, add `0.0.0.0/0` (Render services connect from dynamic IP addresses).
4. Copy the driver connection string:
   ```text
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/campusnotes?retryWrites=true&w=majority
   ```

---

## 3. File Storage Setup (Cloudinary)

1. Log in to [Cloudinary](https://cloudinary.com/) and open **Programmable Media -> Dashboard**.
2. Copy:
   - **Cloud name** (`CLOUDINARY_CLOUD_NAME`)
   - **API Key** (`CLOUDINARY_API_KEY`)
   - **API Secret** (`CLOUDINARY_API_SECRET`)
3. Under **Settings -> Security**, ensure **PDF and ZIP files delivery** is enabled if your account restricts PDF asset delivery by default, so student PDFs open and download cleanly.
4. Note: In production (`NODE_ENV=production`), the backend refuses to start if Cloudinary keys are missing—it will never fall back to ephemeral `server/uploads/` disk storage.

---

## 4. Deploy Backend to Render

1. In Render, click **New + -> Web Service** and connect your repository.
2. Configure the service settings:
   - **Root Directory**: `server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start` *(runs `node src/index.js`)*
   - **Health Check Path**: `/api/health`
3. Add **Environment Variables** on Render:

| Variable | Required | Example / Value | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `production` | Disables stack traces in responses and enforces Cloudinary |
| `PORT` | Auto/Optional | `10000` | Render provides `PORT` automatically; server falls back to `5000` |
| `MONGO_URI` | Yes | `mongodb+srv://...` | MongoDB Atlas connection string |
| `JWT_SECRET` | Yes | *(64+ char random string)* | Generate securely, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLIENT_URL` | Yes | `https://campusnotes.vercel.app` | Comma-separated web origins allowed by CORS (update after Vercel deploys) |
| `CLOUDINARY_CLOUD_NAME` | Yes | `your_cloud_name` | Required in production |
| `CLOUDINARY_API_KEY` | Yes | `123456789012345` | Required in production |
| `CLOUDINARY_API_SECRET` | Yes | `your_api_secret` | Required in production |

4. Deploy and wait for the health check (`GET /api/health`) to return:
   ```json
   { "status": "ok" }
   ```
5. Copy your live Render URL, for example:
   `https://campusnotes-api.onrender.com` (API base URL: `https://campusnotes-api.onrender.com/api`).

*(Optional)* **Keep Render Free Tier Awake**: Point an uptime monitor (such as UptimeRobot or Better Stack) at `https://campusnotes-api.onrender.com/api/health` every 5–14 minutes.

*(First Admin Account)*: Sign up in the deployed app first, then run from your local terminal (pointing `server/.env` temporarily or via Render Shell in `server/`):
```bash
node scripts/makeAdmin.js your-admin@email.com
```

---

## 5. Deploy Frontend & PWA to Vercel

1. In Vercel, click **Add New... -> Project** and import your repository.
2. Configure **Build & Development Settings**:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `client`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add **Environment Variables** on Vercel:

| Variable | Required | Example / Value | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | Yes | `https://campusnotes-api.onrender.com/api` | Must match your live Render `/api` URL (no localhost fallback in production) |

4. Deploy. `client/vercel.json` automatically configures:
   - SPA fallback rewrites (`/(.*) -> /index.html`) so deep links (`/post/:id`, `/profile`, `/wrong-url`) resolve cleanly.
   - `must-revalidate` cache headers on `/sw.js`, `/index.html`, and `/manifest.webmanifest` so the PWA service worker installs and updates cleanly over HTTPS.
5. After Vercel assigns your production URL (for example `https://campusnotes.vercel.app`), add it to Render's **`CLIENT_URL`** environment variable (if using multiple origins such as a custom domain or preview URL, separate them with commas: `https://campusnotes.vercel.app,https://notes.yourdomain.com`) and redeploy/save on Render.

---

## 6. Point the Android App to Production (HTTPS)

Once your Render backend is live on `https://`:

1. Update `client/.env.app`:
   ```env
   VITE_API_URL=https://campusnotes-api.onrender.com/api
   ```
2. Remove cleartext HTTP allowances (required for Play Store / production security):
   - In `client/android/app/src/main/AndroidManifest.xml`, remove `android:usesCleartextTraffic="true"` from `<application>`.
   - In `client/capacitor.config.json`, change `"cleartext": true` to `"cleartext": false` and `"allowMixedContent": true` to `"allowMixedContent": false`.
3. Rebuild and sync into Android:
   ```bash
   cd client
   npm run build:app
   npm run open:android
   ```
4. Follow the **Signed Release APK** steps in `README.md` (`Build -> Generate Signed Bundle / APK...`) to produce `client/android/app/build/outputs/apk/release/app-release.apk`.
