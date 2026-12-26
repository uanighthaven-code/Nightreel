# NightReel

Fast, ad-free movie, TV, and anime hub designed for Xbox Series S, living-room TVs, desktop, and mobile.

## One-Click Free Hosting (Full-Stack, No Sandbox)

NightReel includes a `render.yaml` Blueprint so you can host both the web app and its live catalog server free on **Render** with no manual build settings:

1. Push this project to a GitHub repository.
2. Open [Render Blueprints](https://dashboard.render.com/blueprints) and click **New Blueprint Instance**.
3. Select your GitHub repository — Render reads `render.yaml` automatically.
4. Optionally paste your free `TMDB_API_KEY` (from themoviedb.org) when prompted, then click **Apply**.

After deploy completes, Render gives you a live HTTPS URL with zero outer preview iframe sandboxing.

### Optional Cloud Sync Setup

If you sign in with Google for cross-device cloud sync on your hosted URL, add that domain under **Firebase Console → Authentication → Settings → Authorized domains**.
