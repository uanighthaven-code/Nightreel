# NightReel

Fast, ad-free movie, TV, and anime hub designed for Xbox Series S, living-room TVs, desktop, and mobile.

## Deploy Free on Render (One-Click Blueprint)

1. Push this project to a GitHub repository.
2. Open [Render Blueprints](https://dashboard.render.com/blueprints) and click **New Blueprint Instance**.
3. Select your GitHub repository — Render reads `render.yaml` automatically with zero manual settings.
4. Paste your free `TMDB_API_KEY` (from themoviedb.org) when prompted, then click **Apply**.

Once deployed, you get a live HTTPS URL with **no outer AI Studio sandbox frame** and full-stack Express catalog feeds.

### Optional Cloud Sync Setup

If you use Google sign-in for cloud sync on your Render URL, add that domain under **Firebase Console → Authentication → Settings → Authorized domains**.
