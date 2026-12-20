# Deploy Guide: MongoDB Atlas + Backend (Render) + Frontend (Vercel)

This guide puts your website live on the internet so **anyone on any phone** can watch your live scorecard, points table, and match history.

**Architecture:**
- **Database:** MongoDB Atlas (free M0)
- **Backend API + Live SSE:** Render (free Web Service) -> `https://your-backend.onrender.com`
- **Frontend UI:** Vercel (free Hobby) -> `https://your-site.vercel.app`

---

## Step 1: Set Up MongoDB Atlas (Free)

1. Go to [mongodb.com/atlas](https://www.mongodb.com/atlas) and sign up.
2. Click **Create** -> choose **M0 Free** -> pick the nearest region -> click **Create Deployment**.
3. Create a database user:
   - **Username:** `bpladmin`
   - **Password:** choose a password (letters and numbers are easiest)
   - Click **Create Database User**.
4. Open network access:
   - Go to **Security -> Network Access -> Add IP Address**.
   - Select **Allow Access from Anywhere** (`0.0.0.0/0`) -> **Confirm**.
5. Copy your connection string:
   - Go to **Database -> Connect -> Drivers -> Node.js**.
   - Copy the URI and replace `<password>` with your real password:
     ```
     mongodb+srv://bpladmin:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
     ```

---

## Step 2: Push Code to GitHub

1. Create a new repository on [github.com](https://github.com) (example: `bpl-score-website`).
2. Inside your project folder `BPL_SCORE_WEBSITE`, run:
   ```bash
   git init
   git add .
   git commit -m "BPL live scoreboard - Vercel + Render + MongoDB Atlas"
   git branch -M main
   git remote add origin https://github.com/<your-username>/bpl-score-website.git
   git push -u origin main
   ```
   *(Your `.env` and `data/*.json` files are ignored automatically by `.gitignore`.)*

---

## Step 3: Deploy Backend on Render

1. Go to [render.com](https://render.com) and sign in with GitHub.
2. Click **New + -> Web Service** -> select your `bpl-score-website` repository.
3. Configure:
   - **Name:** `bpl-cricket-backend`
   - **Runtime:** `Node`
   - **Root Directory:** *(leave blank)*
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
4. Add **Environment Variables**:
   - `MONGODB_URI` = your MongoDB Atlas URI from Step 1
   - `MONGODB_DB` = `bpl_tournament`
   - `ADMIN_PIN` = your secret organizer PIN (e.g. `bpl9988`)
   - `CORS_ORIGIN` = `*` *(after Step 4, you can change this to your exact Vercel URL)*
5. Click **Create Web Service** and wait ~2 minutes.
6. Copy your live backend URL (example: `https://bpl-cricket-backend.onrender.com`).
7. **Verify Atlas connected** by opening:
   ```
   https://bpl-cricket-backend.onrender.com/api/health
   ```
   Confirm you see `"ok": true` and `"storage": "mongodb"`.

---

## Step 4: Connect Frontend to Render URL

1. Open [public/config.js](public/config.js) in your project.
2. Paste your Render backend URL (**no trailing slash**):
   ```js
   window.BPL_CONFIG = {
     API_BASE: 'https://bpl-cricket-backend.onrender.com'
   };
   ```
3. Commit and push this change to GitHub:
   ```bash
   git add public/config.js
   git commit -m "Point frontend to Render backend"
   git push
   ```

---

## Step 5: Deploy Frontend on Vercel

1. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
2. Click **Add New... -> Project** -> import `bpl-score-website`.
3. **Important Settings:**
   - **Framework Preset:** `Other`
   - **Root Directory:** Click **Edit** and select **`public`**
   - **Build Command:** *(leave empty)*
   - **Output Directory:** `.` *(or leave empty)*
4. Click **Deploy** and wait ~30 seconds.
5. Vercel gives you your public website URL, e.g.:
   ```
   https://bpl-score-website.vercel.app
   ```

---

## Step 6: Lock Down CORS (Recommended Security Step)

1. Go back to **Render -> bpl-cricket-backend -> Environment**.
2. Change `CORS_ORIGIN` from `*` to your exact Vercel URL (no trailing slash):
   ```
   https://bpl-score-website.vercel.app
   ```
3. Save changes (Render auto-restarts in ~20 seconds).

---

## Done! Verify Live Scoring

1. Open your Vercel URL on your **laptop** -> click **Admin** -> unlock with your `ADMIN_PIN`.
2. Open the **same Vercel URL** on your **phone**.
3. Tap a run button (`4` or `6`) in Admin — your phone updates live automatically!
4. Share your Vercel URL on WhatsApp so players & spectators can watch live scorecards, points table, and match history.

---

## Helpful Tips
- **Render free tier sleep:** If nobody opens the site for 15 minutes, the backend sleeps and takes ~30 seconds to wake up on the next visit. Keep the **Admin** tab open during your tournament day so it stays warm!
- **Local development:** Keep `API_BASE: ''` locally (or change it back only before committing to Vercel). Local mode uses `http://localhost:3000`.
