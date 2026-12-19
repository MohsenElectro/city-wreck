# City Wreck — Multiplayer 3D Urban Demolition Racer

بازی چندنفره سه‌بعدی مسابقه‌ای و تخریب شهری با پشتیبانی از ۲ تا ۱۰۰ بازیکن، ساخت اتاق اختصاصی با کد دعوت، ۴ حالت بازی و سرور WebSocket مقیاس‌پذیر.

## Architecture / معماری

- **Client (`client/`)**: Static Three.js web app deployed directly to **GitHub Pages**.
- **Server (`server/`)**: Node.js ES6 WebSocket server (`ws`) with adaptive tick rate, 2D spatial hash AOI filtering, server-authoritative combat validation, and atomic JSON leaderboard storage. Deployed to **Render**.

---

## Deployment Guide / راهنمای دیپلوی

### 1. Frontend — GitHub Pages (`mohsen-niksirat/city-wreck`)

1. Push this repository to `https://github.com/mohsen-niksirat/city-wreck` on branch `main`.
2. In GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The workflow `.github/workflows/deploy-pages.yml` automatically deploys `client/` (with `client/.nojekyll`) to:
   `https://mohsen-niksirat.github.io/city-wreck/`

### 2. Backend — Render (`MohsenElectro/city-wreck` Fork)

1. Fork `mohsen-niksirat/city-wreck` to `MohsenElectro/city-wreck` on GitHub.
2. In **Render Dashboard**, click **New → Blueprint** (or **New → Web Service**) and connect `MohsenElectro/city-wreck`.
3. `render.yaml` automatically configures:
   - `rootDir: server`
   - `buildCommand: npm install`
   - `startCommand: npm start`
   - `healthCheckPath: /health`
4. After deployment, note your Render URL (e.g. `https://city-wreck-server.onrender.com`).
5. Point the client's WebSocket server URL to `wss://city-wreck-server.onrender.com`.

### 3. Local Development / اجرای محلی

```bash
cd server
npm install
npm start
```

Server listens on `http://0.0.0.0:3000` (or `process.env.PORT`).

- `GET /health` → `{ ok: true, rooms, players, uptime }`
- `GET /api/rooms` → Public lobby room list
- `GET /api/leaderboard` → Top players leaderboard

---

## Game Modes / حالت‌های بازی

| Mode ID | Description |
| --- | --- |
| `point_to_point` | First player to reach the finish objective wins |
| `last_car_standing` | Shrinking hazard zone demolition; last alive wins |
| `checkpoint_chaos` | Race through all sequential checkpoints across the city |
| `destruction_rush` | Timed score attack driven by takedowns and damage |

## Driver accounts

Set the server-only environment variable `DATABASE_URL` to a PostgreSQL connection string with permission to create and update the `cw_drivers` table. Use a private database connection or verified TLS. Never put credentials in the client or Git. The server creates the table on startup. Without a configured database the server supports guests and returns HTTP 503 for registration and login. Check the `accounts` field on `/health`.

Serve the client over HTTPS using the default WSS server. For development use localhost with the server on port 3000. The account panel accepts an approved alias and 3–6 digits. Changing the approved list requires updating both shared DriverName modules. Sign in again after a page reload, server restart or session expiry. Password recovery is unavailable.

Online standings feed career totals, wins, best score and the leaderboard. Offline progress, currency and garage upgrades are separate per browser and profile. Guest scores are separate from registered standings. Telemetry comes from clients and is not a cheat-proof simulation.

After installing server dependencies, run `node --test tests/*.mjs` from the repository root with Node 24.
