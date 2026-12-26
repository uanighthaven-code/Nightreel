# NightReel

Fast, ad-free movie, TV, and anime hub designed for Xbox Series S, living-room TVs, desktop, and mobile.

## Free Full-Stack Hosting (No Sandbox)

### Option 1: Koyeb (Auto-detected Dockerfile)

1. Push this project to a GitHub repository.
2. Open [Koyeb Dashboard](https://app.koyeb.com/) → **Create Web Service** → **GitHub**, and select your repo.
3. Under **Builder**, pick **Dockerfile** (uses the included `Dockerfile`, port `8000`, health check `/api/catalog/health`).
4. Optionally add `TMDB_API_KEY` under **Environment variables**, then click **Deploy**.

### Option 2: Render (One-Click Blueprint)

1. Push this project to a GitHub repository.
2. Open [Render Blueprints](https://dashboard.render.com/blueprints) → **New Blueprint Instance**, and select your repo.
3. Render reads `render.yaml` automatically — optionally paste your free `TMDB_API_KEY`, then click **Apply**.

### Optional Cloud Sync Setup

If you use Google sign-in for cloud sync on your hosted URL, add that domain under **Firebase Console → Authentication → Settings → Authorized domains**.
