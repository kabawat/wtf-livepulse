# WTF LivePulse

Real-time multi-gym intelligence dashboard for 10 WTF Gyms locations: live occupancy, revenue tickers, 7-day peak-hour heatmap, churn-risk analytics, automated anomaly detection, and a PostgreSQL-backed activity simulator.

## 1. Quick Start

**Prerequisite:** Docker Engine with Docker Compose v2.

```bash
docker compose up
```

| Service | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| Backend API | http://localhost:3001 (`/health`) |
| PostgreSQL | `127.0.0.1:5433` (container `:5432`) |

- **Zero manual setup:** First boot runs migrations `001`–`008` and seeds 10 gyms, 5,000 members, ~269k check-ins, and 6,000 payments. Measured cold start on default ports: **33.2 s** until all 3 services are healthy.
- **Configuration:** `docker-compose.yml` uses `${VAR:-default}` interpolation (`POSTGRES_DB=wtf_livepulse`, `POSTGRES_USER=wtf`, `POSTGRES_PASSWORD=wtf_secret`). Copy `.env.example` to `.env` to override credentials or ports (`DB_PORT`, `BACKEND_PORT`, `FRONTEND_PORT`), then run `docker compose down -v && docker compose up` to re-initialize.
- **Verification commands (host Node 20+, after `npm ci` in `backend/` and `frontend/`):**
  - Backend tests + coverage: `cd backend && npm test`
  - Frontend E2E: `cd frontend && npx playwright test`
  - SQL & HTTP benchmarks: `node backend/scripts/bench.js` then `node frontend/scripts/shots.js`
  - Real-time latency: `node frontend/scripts/realtime.js`

## 2. Architecture Decisions

### Indexing Strategy

| Index | Type | Purpose |
|---|---|---|
| `idx_checkins_live_occupancy` | Partial B-tree `(gym_id, checked_out) WHERE checked_out IS NULL` | Index-only live occupancy count (~335 open rows). |
| `idx_checkins_time_brin` | BRIN on `checked_in` | Prunes time-window scans (2 h / 24 h / 7 d) at minimal write cost. |
| `idx_checkins_gym_checked_in` | B-tree `(gym_id, checked_in DESC)` | Top-20 recent check-ins per gym. |
| `idx_checkins_gym_checked_out` | Partial B-tree `(gym_id, checked_out DESC) WHERE checked_out IS NOT NULL` | Top-20 recent check-outs per gym. |
| `idx_checkins_member` | B-tree `(member_id, checked_in DESC)` | Member check-in history. |
| `idx_payments_gym_date` | Covering B-tree `(gym_id, paid_at DESC) INCLUDE (amount)` | Index-only revenue sums per gym. |
| `idx_payments_date` | Covering B-tree `(paid_at DESC) INCLUDE (gym_id, amount)` | Index-only 30-day cross-gym revenue aggregate. |
| `idx_members_churn_risk` | Partial B-tree `(last_checkin_at) WHERE status = 'active'` | Churn-risk lookup over active members only. |
| `idx_anomalies_active` | Partial B-tree `(gym_id, detected_at DESC) WHERE resolved = FALSE` | Fast active-anomaly queries. |
| `idx_gym_hourly_stats_key` | Unique B-tree `(gym_id, day_of_week, hour_of_day)` | Heatmap lookup and `REFRESH MATERIALIZED VIEW CONCURRENTLY`. |
| `uq_checkins_open_member`, `uq_anomalies_open` | Partial unique indexes | Enforces 1 open session per member and 1 open anomaly per `(gym_id, type)`. |

### Key Decisions
- **Planner tuning (`008_planner.sql`):** Sets `random_page_cost = 1.1` for SSD/in-memory data. Measured after 3 h of 10x simulator load (6,001 30-day payments): default `4` caused 4/17 service queries (`getGyms`, cross-gym, events, detector) to Seq Scan `payments`; `1.1` keeps 0/17 on Seq Scan (cross-gym SQL: `3.56 ms` → `1.87 ms`, details in [`benchmarks/results/random_page_cost.txt`](benchmarks/results/random_page_cost.txt)).
- **Default database password:** Assignment §4.3 requires pre-configured compose env vars (`wtf_secret`) for zero-setup startup, while §12.1 forbids hardcoded secrets. Resolved via `${POSTGRES_PASSWORD:-wtf_secret}` in `docker-compose.yml`, loopback-only DB port binding (`127.0.0.1`), placeholder `change_me` in `.env.example`, and zero credentials in app or test code.
- **Materialized view & WebSockets:** `gym_hourly_stats` refreshes concurrently every 15 min. PostgreSQL `LISTEN/NOTIFY` triggers and post-commit simulator broadcasts push live updates over native WebSockets with no polling.
- **Same-origin Nginx proxy:** `frontend` serves the Vite bundle and proxies `/api/`, `/health`, and `/ws` to `backend`, keeping Compose at 3 services.
- **Seed & time zone:** Set-based PL/pgSQL (`seed_livepulse(seed, now)`) uses `Asia/Kolkata` and a weekly sales calendar so only Salt Lake triggers `revenue_drop` on the seed day across all clocks.

## 3. AI Tools Used

- **ChatGPT:** architecture review, assignment analysis, implementation prompts, and QA planning.
- **Antigravity (Gemini):** SQL migrations, set-based seed, Express API/services, React/Tailwind/Recharts UI, Jest/Playwright tests, and final cleanup/verification.
- **Claude Code (Claude Opus):** seed-clock flakiness fix, `random_page_cost` workload profiling, query batching, reset WebSocket broadcast, and latency benchmarks.

## 4. Query Benchmarks

Measured on a freshly seeded DB (`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)`, median of 5 runs; full output in [`benchmarks/results/`](benchmarks/results/)).

| # | Query | Target | Measured | Plan | Screenshot |
|---|---|---|---|---|---|
| Q1 | Live occupancy (single gym) | < 0.5 ms | **0.053 ms** | Index Only Scan (`idx_checkins_live_occupancy`) | [q1.png](benchmarks/screenshots/q1.png) |
| Q2 | Today's revenue (single gym) | < 0.8 ms | **0.028 ms** | Index Only Scan (`idx_payments_gym_date`) | [q2.png](benchmarks/screenshots/q2.png) |
| Q3 | Churn risk members | < 1.0 ms | **0.094 ms** | Bitmap Index Scan (`idx_members_churn_risk`) | [q3.png](benchmarks/screenshots/q3.png) |
| Q4 | Peak hour heatmap (7d) | < 0.3 ms | **0.027 ms** | Index Scan (`idx_gym_hourly_stats_key`) | [q4.png](benchmarks/screenshots/q4.png) |
| Q5 | Cross-gym revenue (30d) | < 2.0 ms | **0.157 ms** | Index Only Scan (`idx_payments_date`) | [q5.png](benchmarks/screenshots/q5.png) |
| Q6 | Active anomalies (all gyms) | < 0.3 ms | **0.022 ms** | Seq Scan (1-page `anomalies` table) | [q6.png](benchmarks/screenshots/q6.png) |

**HTTP & Real-time Latency (`bench.js` & `realtime.js`):**

| Check | Target | Measured |
|---|---|---|
| `GET /api/gyms/:id/live` (300 reqs) | < 5 ms | avg **1.40 ms** (p95: 1.92 ms) |
| `GET /api/analytics/cross-gym` (300 reqs) | < 2 ms | avg **0.90 ms** (p95: 1.39 ms) |
| Occupancy update (DB → DOM) | < 1 s | ≤ **336 ms** (summary bar ≤ 103 ms) |
| Revenue update (DB → DOM) | < 2 s | ≤ **477 ms** (ticker ≤ 109 ms) |
| Anomaly detection & gym switch | < 30 s / < 500 ms | **25.2 s** badge / ≤ **364 ms** switch |

## 5. Known Limitations

- **`zero_checkins` hours:** Only fires during operating hours (Velachery: 06:00–21:00 IST), so night cold starts show 2 active anomalies instead of 3.
- **Post-seed revenue drop:** With the simulator paused on subsequent days, today's revenue is genuinely lower than last week's and triggers `revenue_drop` by design.
- **10x simulator volume:** Sustained 10x runs (~1,800 payments/hr) grow the 30-day payment window linearly, though query plans remain index-only.
- **Heatmap & dismissals:** Heatmap refreshes every 15 min (spec cadence); anomaly dismissals are not broadcast over WS (visible on next fetch).
- **Host DB port:** Bound to `127.0.0.1:5433` by default to avoid clashing with local PostgreSQL (override via `DB_PORT=5432` in `.env`).
