# SmartPark: Smart Parking Management System (Hyderabad)

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.21-lightgrey.svg)](https://expressjs.com)
[![React](https://img.shields.io/badge/React-18.3-blue.svg)](https://react.dev)
[![MongoDB](https://img.shields.io/badge/MongoDB-2dsphere-brightgreen.svg)](https://mongodb.com)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-realtime-black.svg)](https://socket.io)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38bdf8.svg)](https://tailwindcss.com)

**SmartPark** is a full-stack MERN application that helps commuters in Hyderabad find nearby parking, check live availability, and reserve a slot, while giving facility owners and admins the tools to manage listings, check-ins, and data quality.

**Live demo:** <!-- TODO: add Vercel link --> · **API:** <!-- TODO: add Render link --> · **Demo video:** <!-- TODO: add 60-90s GIF or video -->

![SmartPark discovery page](docs/screenshots/discovery.png)
<!-- TODO: add 3-4 screenshots: discovery map, booking + QR pass, owner dashboard, admin verification queue -->

---

## Why this project

Drivers waste time circling for parking, and most listings are outdated or unverified. SmartPark tackles three engineering problems:

1. **Correct bookings under concurrency:** overlapping reservations must never exceed a lot's capacity, even with simultaneous requests.
2. **Live availability:** every connected user sees slot changes instantly, without refreshing.
3. **Trustworthy data:** listings go through a verification pipeline with an immutable audit trail instead of being trusted blindly.

---

## Features

| Area | What it does |
|---|---|
| **Discovery** | MongoDB `2dsphere` `$near` search, filters, and a transparent 0-100 recommendation score with human-readable reasons |
| **Booking** | Time-interval reservations with overlap checking against total capacity, cancellation, and slot release |
| **Real-time** | Socket.IO rooms per parking lot push availability updates to all viewers on every booking, cancellation, or check-in |
| **QR check-in** | Single-use QR passes (192-bit tokens), operator scan or reference validation, auto-expiry |
| **Roles (RBAC)** | `USER`, `OWNER`, `ADMIN` with route guards on the client and middleware on the server |
| **Owner tools** | Register facilities, update live slots, check vehicles in/out, revenue and occupancy analytics |
| **Admin tools** | Verification queue, CSV import with duplicate detection, user management, audit logs, coverage metrics |
| **Security** | JWT auth, bcrypt, Helmet, rate limiting, request validation, role-escalation protection |

---

## Architecture

```mermaid
flowchart LR
  A[React + Vite client] -- REST / JWT --> B[Express API]
  A -- Socket.IO --> C[Socket.IO server]
  B --> D[(MongoDB Atlas<br/>2dsphere + compound indexes)]
  C --> B
  B --> E[BookingService<br/>overlap + capacity check]
  B --> F[RecommendationService]
  B --> G[AuditService]
```

**Booking flow**

1. Client sends `POST /api/bookings` with lot, start, and end time.
2. `BookingService` counts active bookings (`CONFIRMED`, `CHECKED_IN`) that overlap the requested window and rejects the request if capacity would be exceeded.
3. On success, the booking is saved and a QR pass is generated.
4. The server emits `availability:update` to the room `lot:<id>`, and every client viewing that lot updates instantly.

---

## Concurrency control

Two reservations overlap when:

```
existing.startTime < requested.endTime  AND  existing.endTime > requested.startTime
```

Active overlapping bookings are counted against lot capacity, rather than relying on a single decrementing slot counter.

**Race-condition handling:** <!-- TODO: describe what you implemented, e.g. MongoDB transaction around count + insert, or an atomic findOneAndUpdate guard -->

**Proof:** <!-- TODO: add your result, e.g. "50 simultaneous requests for the last slot: 1 succeeded, 49 rejected, 0 overbookings" -->
Run it yourself:

```bash
npm run test:concurrency   # TODO: add this script (see tests/concurrency.test.js)
```

---

## Tech stack

- **Frontend:** React (Vite), React Router, Tailwind CSS, Leaflet and React-Leaflet (OpenStreetMap), Recharts, Axios, Socket.IO client
- **Backend:** Node.js, Express.js (ES modules), Mongoose, Socket.IO, JWT, bcryptjs, express-validator, Helmet, express-rate-limit, Morgan, QRCode
- **Database:** MongoDB Atlas with `2dsphere`, compound, and unique indexes
- **AI (optional):** Gemini-powered admin assistant, configurable via environment variables
- **Testing:** Node.js native test runner, Supertest
- **Deployment:** Vercel (client), Render (API), MongoDB Atlas (database)

---

## Recommendation scoring (0-100)

| Factor | Max points |
|---|---|
| Distance (Haversine) | 35 |
| Verification badge | 20 |
| Price affordability | 20 |
| Freshness of availability | 15 |
| Reservation support | 10 |

Each result shows its reasons, for example "Within 1 km" or "Verified location".

---

## Data integrity

- Records are sourced from public Hyderabad authorities (Hyderabad Metro Rail, South Central Railway, GHMC, Hyderabad Traffic Police).
- Imported or owner-submitted records default to `UNVERIFIED` or `PENDING` and become `VERIFIED` only after admin review.
- Statuses: `VERIFIED`, `PENDING`, `UNVERIFIED`, `REJECTED`, `NEEDS_CORRECTION`.
- Every admin decision (approve, reject with mandatory reason, suspend) is stored in an append-only `AuditLog`.

---

## Demo accounts

Seeded for **local development and the demo only**. Never reuse these credentials in a real deployment.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@smartpark.hyderabad.gov` | `AdminSecurePass#2026` |
| Owner | `owner@hyderabadmetro.org` | `OwnerPass#2026` |
| User | `commuter@gmail.com` | `UserPass#2026` |

---

## Project structure

```
smart-parking/
├── client/            # React + Vite frontend (pages, components, role-based routes)
├── server/
│   ├── src/
│   │   ├── controllers/   # Auth, Parking, Booking, Owner, Admin, Import, Favorite
│   │   ├── middleware/    # JWT auth, RBAC, rate limiter, validation, error handler
│   │   ├── models/        # User, Parking, Booking, AuditLog, DataImportJob, ...
│   │   ├── services/      # BookingService, RecommendationService, ImportService, AuditService
│   │   ├── sockets/       # Socket.IO rooms and events
│   │   └── utils/         # Geo helpers, QR generation, ApiResponse
│   └── tests/             # Auth, Parking, Booking, Admin test suites
├── scripts/           # seed-sample-data.js and admin bootstrap
├── sample-data/       # CSV import templates
└── docs/              # architecture, API, data import, deployment
```

---

## Getting started

**Prerequisites:** Node.js 18+ and MongoDB (local or Atlas).

```bash
# 1. Install
npm install

# 2. Configure
cp server/.env.example server/.env      # then edit values
echo "VITE_API_BASE_URL=/api" > client/.env

# 3. Seed Hyderabad data and demo users
node scripts/seed-sample-data.js

# 4. Run (two terminals)
npm run dev:server    # http://localhost:5000
npm run dev:client    # http://localhost:5173
```

Key environment variables (`server/.env`):

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/smartpark_dev
JWT_SECRET=<random string, 32+ characters>
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
# Optional AI assistant
AI_PROVIDER=gemini
GEMINI_API_KEY=<your key>
```

Never commit `.env` files or API keys.

---

## Testing

```bash
npm run test:server
```

Covers authentication and role-escalation prevention, geospatial search and validation, booking lifecycle (past times, invalid intervals, cancellation and slot release), and admin verification with audit recording.

---

## API overview

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Public |
| GET | `/api/parking/nearby?lat&lng&radius` | Public |
| POST | `/api/bookings` | User |
| PATCH | `/api/bookings/:id/cancel` | User |
| POST | `/api/owner/checkin` | Owner |
| PATCH | `/api/admin/parking/:id/verify` | Admin |

Full reference: [docs/api.md](docs/api.md)

---

## Roadmap

- [ ] Payment integration (Razorpay test mode)
- [ ] Temporary booking holds that expire after 5 minutes
- [ ] Dynamic pricing at peak hours
- [ ] Notifications (email or push) before a booking ends
- [ ] Load testing report (k6 or Artillery)

---

