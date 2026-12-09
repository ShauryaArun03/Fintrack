# FinTrack – Smart Expense & Budget Manager

Express + SQL (Turso / libSQL, SQLite-compatible) backend, vanilla HTML/CSS/JS frontend, Chart.js charts.

## Run locally
```
npm install
npm start          # http://localhost:3000
```
With no environment variables it stores data in a local `fintrack.db` file.

## Deploy on Vercel (Turso database)
1. Install the Turso CLI and sign up: `turso auth signup`
2. `turso db create fintrack`
3. `turso db show fintrack --url`  → value for `TURSO_DATABASE_URL`
4. `turso db tokens create fintrack` → value for `TURSO_AUTH_TOKEN`
5. Push this folder to GitHub, import it in Vercel (Framework Preset: *Other*, no build command).
6. Add the two variables in Project Settings → Environment Variables, then deploy.

Tables are created automatically on the first request. Never commit the token (`.env` is git-ignored).
