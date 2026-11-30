# SmartPark — Deployment & Production Guide

This guide details deployment of the SmartPark MERN stack on **MongoDB Atlas**, **Render** (Node.js API), and **Vercel** (Vite React Client).

---

## 1. Database: MongoDB Atlas

1. Log in to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Create a cluster (M0 Free Tier is sufficient for staging).
3. Under **Database Access**, create a user `smartpark_admin` with read/write privileges.
4. Under **Network Access**, add IP `0.0.0.0/0` (or Render's outbound IPs).
5. Copy the connection URI:
   ```env
   MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.xxxx.mongodb.net/smartpark_prod?retryWrites=true&w=majority
   ```
6. Indexes are created automatically by Mongoose upon startup (including 2dsphere and unique constraints).

---

## 2. Backend API: Render

1. Create a new **Web Service** on [Render](https://render.com).
2. Connect your Git repository.
3. Configure service settings:
   - **Root Directory**: `server`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node src/server.js`
4. Set Environment Variables:
   - `NODE_ENV`: `production`
   - `PORT`: `5000`
   - `MONGODB_URI`: `<Atlas Connection String>`
   - `JWT_SECRET`: `<32+ character cryptographically random string>`
   - `JWT_EXPIRES_IN`: `7d`
   - `CLIENT_URL`: `https://your-smartpark-frontend.vercel.app`
   - `AI_PROVIDER`: `gemini` (the supported default) or `openai-compatible` for the legacy adapter.
   - `GEMINI_API_KEY`: Google Gemini API key (required when `AI_PROVIDER=gemini`).
   - `GEMINI_MODEL`: Gemini model with `generateContent` access, such as `gemini-3.5-flash-lite`.
   - `ADMIN_EMAIL`: verified Clerk email for the explicitly seeded administrator.
   - `ADMIN_NAME`: optional display name for a newly created admin record.
   - `CLERK_SECRET_KEY`: backend-only Clerk secret used by the explicit admin seeder.
   - `GEMINI_API_URL`: Gemini API base URL (default: `https://generativelanguage.googleapis.com/v1beta`).
   - `AI_PROVIDER_API_KEY`, `AI_PROVIDER_URL`, and `AI_PROVIDER_MODEL`: legacy OpenAI-compatible adapter settings when `AI_PROVIDER=openai-compatible`.
   - `AI_PROVIDER_TIMEOUT_MS`: Provider request timeout in milliseconds (default: `10000`).
   - `AI_REQUEST_TIMEOUT_MS`: Overall backend AI request deadline in milliseconds (default: `30000`).
   - `AI_HISTORY_RETENTION_DAYS`: Automatic conversation retention period (default: `180` days).

### Backend local `.env` setup

The backend lives in the `server/` directory. From the repository root, create the real
environment file from the committed template:

```bash
cd server
copy .env.example .env
```

On macOS/Linux, use `cp .env.example .env` instead. Edit `server/.env` and replace the
placeholders. Never commit `server/.env`.

The assistant uses Google's REST `generateContent` endpoint when `AI_PROVIDER=gemini`.
Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/app/apikey),
then set it in `server/.env` as `GEMINI_API_KEY` and choose a model available to the
account in `GEMINI_MODEL`. The key is read only by the Express backend; do not add it
to any `VITE_*` variable or React code.

`GEMINI_API_KEY` is required for generated assistant answers when Gemini is selected. If it is empty, the
assistant preserves chat history but explicitly reports that generation is unavailable;
it does not return a fabricated answer.

### Monitoring

The backend records privacy-safe aggregate request counts, status counts, latency
percentiles, process memory, process CPU deltas, and MongoDB ping status. The monitoring
worker persists bounded snapshots and evaluates deterministic latency, 5xx-rate, and
database-connectivity rules. `MONITORING_*` variables in `server/.env.example` configure
the interval and thresholds. A MongoDB lease prevents the worker from collecting duplicate
snapshots when multiple backend instances share the same database.

Host-level limits, deployment history, external logs, MongoDB slow-query data, and traffic
history are not inferred by the application. Configure an authorized hosting or database
monitoring integration before treating those dimensions as measured. The admin System
Intelligence page displays these limitations and reports `UNKNOWN` when evidence is absent.

The assistant only sends bounded recent messages and relevant text-search results to the configured provider. Passwords, tokens, API keys, authorization values, and secret-like values are redacted before memory or provider submission. Provider usage may incur separate per-token charges; SmartPark does not bundle those costs.

The assistant currently integrates SmartPark's `AuditLog` records. Server logs, deployment records, monitoring metrics, and database performance telemetry are not persisted by this application and are reported as unavailable rather than inferred.
5. Render exposes the public service URL: `https://your-smartpark-api.onrender.com`.

---

## 3. Frontend SPA: Vercel

1. Create a new project on [Vercel](https://vercel.com).
2. Connect your Git repository.
3. Configure settings:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `client`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Set Environment Variables:
   - `VITE_API_BASE_URL`: `https://your-smartpark-api.onrender.com/api`
5. Deploy. Vercel automatically handles Single Page Application routing (rewriting all requests to `index.html`).

---

## 4. Initial System Administrator Bootstrap

Once the backend is live in production, run the bootstrap script using your production database URI:

```bash
MONGODB_URI="<your-atlas-uri>" ADMIN_EMAIL="<verified-clerk-email>" CLERK_SECRET_KEY="<clerk-secret>" npm run seed:admin
```
The seeder is an explicit operation and is not run on server startup. It queries
Clerk for one verified matching identity, links the stable Clerk user ID, and
updates only the role/link fields needed for reconciliation. It refuses to
promote an existing SmartPark account that is not already linked to that Clerk
identity. Never expose `CLERK_SECRET_KEY` to the frontend or commit `server/.env`.
