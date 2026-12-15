# MOISTRAK — Backend

Node.js + Express API between the MOISTRAK app and Supabase. The same code runs in two places:

| | URL | Entry point |
| --- | --- | --- |
| **Hosted** (primary) | `https://twmdytjqchiifotbgjht.supabase.co/functions/v1/moistrak-api` | `edge/index.ts` (Supabase Edge Function, Deno) |
| **Local** (fallback) | `http://<your-PC-LAN-IP>:3000/api` | `src/server.ts` (Node.js ≥ 22.18) |

Both use the same Supabase database, so the app can switch between them at any time.

## Run locally

```bash
npm install
cp .env.example .env     # fill in SUPABASE_PUBLISHABLE_KEY
npm run dev              # http://localhost:3000/api, restarts on changes
```

The server prints the LAN addresses a phone on the same Wi-Fi can use. If Windows asks, allow
Node.js through the firewall on private networks.

`SUPABASE_SECRET_KEY` is optional locally. Without it, local sign-ups follow the project's
email-confirmation setting. The hosted function always has it, so sign-up in the app works.

## Endpoints

All responses are JSON. Errors are `{ "message": "…" }` and the message can be shown to the user
as-is. Everything except `/health` and `/auth/login|register|refresh|forgot-password` needs
`Authorization: Bearer <access token>`.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/health` | | `{ ok, runtime, supabase }` |
| POST | `/auth/login` | `{ email, password }` | `AuthSession` |
| POST | `/auth/register` | `{ name, email, password }` | `AuthSession` |
| POST | `/auth/refresh` | `{ refreshToken }` | `AuthSession` |
| POST | `/auth/forgot-password` | `{ email }` | 204 |
| POST | `/auth/logout` | | 204 |
| GET | `/auth/me` | | `User` |
| GET | `/snapshot` | | `MonitoringSnapshot` (zones, trends, history, notifications, system, settings) |
| GET | `/live?event=&notification=` | | `{ events: LiveEvent[], cursor }`. The app polls this every 4 s |
| PUT | `/zones/:id/threshold` | `{ threshold }` (10–80) | `Zone` |
| POST | `/zones` | `NewZoneInput` | `Zone` |
| PATCH | `/settings` | any part of `AppSettings` | `AppSettings` |
| POST | `/notifications/read` | `{ ids? }` | 204 |
| POST | `/demo/device` | `{ online }` | 204. The app's "Simulate Wi-Fi loss" switch |
| POST | `/device/sync` | `{ readings, wifiSsid?, wifiRssi?, ipAddress?, firmwareVersion?, wateringEvents? }` | `{ ok, serverTime, simulated, dynamicThreshold, zones }` |

Types are in `src/contract.ts` (mirrors `mobile/src/types/domain.ts`).

**Security model.**
- Tokens are Supabase Auth access tokens (ES256), verified with the project's signing keys.
- Every database query runs *as that user* through PostgREST, so Postgres Row Level Security
  enforces isolation even if the API had a bug.
- The secret key is only used to create already-confirmed accounts on sign-up.

## Tests

```bash
npm run typecheck
npm test             # unit tests (mappers, live feed, HTTP contract)
npm run test:e2e     # both servers against the real database (start `npm run dev` first)
```

`test:e2e` signs in with the demo account and reverts everything it changes. Point it elsewhere
with `E2E_SERVERS=url1,url2`.

## Deploy the hosted API

The function is `moistrak-api`. Its entry point is `edge/index.ts` and its import map is
`deno.json`. It is deployed without JWT verification at the gateway, because the API verifies
tokens itself and the login routes must be reachable before a user has one.

```bash
npx supabase login
npx supabase functions deploy moistrak-api --project-ref twmdytjqchiifotbgjht --no-verify-jwt
```

`supabase/config.toml` points the CLI at `backend/edge/index.ts`.

## Database

Migrations live in `../supabase/migrations`. They were applied with the Supabase MCP server and are
recorded in the project's migration history:

| Migration | Contents |
| --- | --- |
| `…_moistrak_schema.sql` | Tables, indexes, RLS policies, column-level grants, `zone_trends` view |
| `…_moistrak_device_simulator.sql` | Virtual ESP32, provisioning trigger for new accounts, retention |
| `…_moistrak_cron_jobs.sql` | `pg_cron`: simulator every 5 s, hourly cleanup |

`../supabase/seed.sql` creates the demo account.

**Retention.** Readings are kept 14 days, notifications 30 days and watering history 90 days.

## The virtual ESP32

`private.sim_tick()` runs every 5 seconds from Supabase Cron. For each simulated device it:
- advances every zone's soil moisture and temperature
- starts the pump when moisture drops below the threshold (+5 % at 30 °C, +10 % at 35 °C with
  dynamic threshold on) and stops it 15 % above
- logs a reading every minute and records watering events and notifications, respecting each
  user's notification settings

With the demo Wi-Fi switch off, it keeps watering but buffers its records, then syncs them on
reconnect. The Lychee pot dries fast, cycling about every 50 minutes, so demos show full
irrigation cycles. The other pots water a few times a day.

Pause or resume it in the Supabase SQL editor:

```sql
select cron.alter_job((select jobid from cron.job where jobname = 'moistrak-sim-tick'), active := false);
select cron.alter_job((select jobid from cron.job where jobname = 'moistrak-sim-tick'), active := true);
```

**Switching to the real ESP32.**
1. Flash `moistrak_esp32/sketch_nov24a/sketch_nov24a.ino` with your Wi-Fi and account credentials.
2. When the ESP32 calls `POST /device/sync` (using its Bearer token from `POST /auth/login` and the
   server's `SUPABASE_SECRET_KEY`), the API automatically sets `public.devices.simulated = false`,
   updates live readings/Wi-Fi metadata, logs `sensor_readings` every minute, and returns current
   zone thresholds.

## Controller sync protection

The gateway continues to require the normal user session. To require a
second credential, configure DEVICE_KEY_HASHES on the server as a JSON
object mapping each linked device UUID to a unique lowercase SHA-256 hex
digest. The digest covers the UTF-8 text of the 64 lowercase hex characters
that encode a random 32-byte controller secret. Never send the registry to
the app or commit the secret.

On the controller, define MOISTRAK_DEVICE_KEY as a quoted string in the
ignored device_key.h beside the sketch. Keep the Wi-Fi and account settings
in the separate ignored secrets.h based on secrets.h.example. The firmware
uses the Arduino ESP32 certificate bundle and network time. Confirm that
the device can reach a time source and validate its HTTPS server.

Provision and test all controllers before switching on enforcement.
An absent registry preserves the original session-only behavior. A configured
registry covers every device. An empty JSON object blocks all controller
syncs. To revoke an individual device, remove its entry and reload the
configuration on every instance. Do not unset the registry to revoke keys.
User routes such as /snapshot do not require a controller credential.
The test suite uses ephemeral values and an in-memory database fixture.
