```text
                     ▄█
                ▒▄  ▄███
                 ▀▒▄███▀
██▄  ▄██  ▄█████▄  ██  ▄█████▄  ██████  ██████▄   ▄███▄   ██  ▄██
███▄▄███  ██   ██  ██  ██   ▀▀    ██    ██   ██  ██▀ ▀██  ██▄██▀
██▀██▀██  ██   ██  ██  ▀█████▄    ██    ██████▀  ███████  ████▄
██ ▀▀ ██  ██   ██  ██  ▄▄   ██    ██    ██  ▀██  ██   ██  ██ ▀██▄
██    ██  ▀█████▀  ██  ▀█████▀    ██    ██   ██  ██   ██  ██   ██
```

Real-Time Soil Moisture and Temperature Monitoring System with ESP32-Based Threshold-Controlled
Automated Irrigation for Efficient Water Management.

## Folder Contents

### Top-Level Overview

| Path | Type | Description |
| --- | --- | --- |
| `mobile/` | Directory | React Native (Expo SDK 57 + Expo Router + TypeScript) mobile app (`com.moistrak.app`). See [mobile/README.md](mobile/README.md) |
| `backend/` | Directory | Node.js + Express + TypeScript API running on Supabase Edge Functions (Deno) and locally as a fallback. See [backend/README.md](backend/README.md) |
| `supabase/` | Directory | Supabase CLI config, Postgres migrations (schema, RLS, virtual ESP32, `pg_cron` jobs), and demo seed |
| `moistrak_assets/` | Directory | Brand logo, login background, plant photos, and Figma UI reference screens |
| `.agents/` | Directory | Project-scoped AI agent skills (`supabase`, `supabase-postgres-best-practices`) |
| `.claude/` | Directory | Local assistant launch configurations (`launch.json`), settings (`settings.local.json`), and skills |
| `moisttrak_gantt_chart.png` | File | Project timeline / Gantt chart image |
| `.mcp.json` | File | Supabase MCP server configuration (`project_ref=twmdytjqchiifotbgjht`) |
| `skills-lock.json` | File | Lockfile tracking installed agent skills from `supabase/agent-skills` |
| `README.md` | File | This repository overview |
| `firmware/` | *(planned)* | Not yet present in this folder; ESP32 firmware is currently simulated in `supabase/migrations/` |

---

### `mobile/` — Mobile App

Expo / React Native client targeting Android, iOS, and Web:

- `src/app/` — Expo Router file-based screens:
  - `(auth)/` — Welcome, Login, and Sign Up screens
  - `(tabs)/` — Dashboard (`index.tsx`), Zone Monitor (`zones/index.tsx`), Plant Detail & Threshold Slider (`zones/[id].tsx`), Watering History (`history.tsx`), and Settings (`settings.tsx`)
  - `notifications.tsx` — In-app notification centre
- `src/components/` — Reusable UI primitives (`ui/`), charts (`charts/`), dashboard widgets (`dashboard/`), zone cards & add-zone sheet (`zones/`), history cards (`history/`), settings rows (`settings/`), and auth layout (`auth/`)
- `src/services/` — `MoistrakApi` interface (`api.ts`), hosted-first / LAN-fallback REST client (`http/http-api.ts`), encrypted session storage (`session-storage.ts`), and offline mock device simulator (`mock/`)
- `src/store/` — `AuthProvider` and `MoistrakProvider` state management
- `src/config/`, `src/constants/`, `src/hooks/`, `src/theme/`, `src/types/`, `src/utils/` — Environment config, plant images, custom hooks, theme tokens, domain types, and validation/formatting utilities
- `assets/` — App icons, adaptive Android icons, splash screen, and logo assets
- `plugins/` & `credentials/` — Android release signing config plugin (`with-release-signing.js`) and keystore files
- `app.json`, `package.json`, `tsconfig.json`, `eslint.config.js`, `.env.example`, `README.md`, `AGENTS.md`, `CLAUDE.md`, `LICENSE`

### `backend/` — API Server & Edge Function

Single TypeScript codebase supporting both Supabase Edge Functions (primary) and a local Node.js ≥ 22.18 server (fallback):

- `edge/index.ts` & `deno.json` — Supabase Edge Function (`moistrak-api`) entrypoint and Deno import map
- `src/` — Express application (`app.ts`), local Node entrypoint (`server.ts`), config (`config.ts`), shared API contract (`contract.ts`), Supabase types (`database.types.ts`), and client helper (`supabase.ts`)
- `src/http/` — JWT auth middleware, error formatting, and Zod validation schemas
- `src/routes/` — Auth endpoints (`/auth/*`) and monitoring/control endpoints (`/health`, `/snapshot`, `/live`, `/zones`, `/settings`, `/notifications/read`, `/demo/device`)
- `src/services/` & `src/live/` — Garden data services, database mappers, and live polling event feed
- `test/` — Vitest unit tests (`app.test.ts`, `feed.test.ts`, `mappers.test.ts`) and live end-to-end tests (`e2e/api.e2e.test.ts`)
- `package.json`, `tsconfig.json`, `vitest.config.ts`, `vitest.e2e.config.ts`, `.env.example`, `README.md`

### `supabase/` — Database, Simulator & Cron

- `config.toml` — Supabase CLI configuration mapping the `moistrak-api` Edge Function to `../backend/edge/index.ts`
- `migrations/`:
  - `20260923165932_moistrak_schema.sql` — Core `public` and `private` schemas, tables, indexes, Row Level Security (RLS) policies, column-scoped grants, and `zone_trends` view
  - `20260923170529_moistrak_device_simulator.sql` — Virtual ESP32 simulation (`private.sim_tick()`), offline buffering (`private.sim_outbox`), new-user provisioning trigger, and retention cleanup
  - `20260923170542_moistrak_cron_jobs.sql` — `pg_cron` schedules running the virtual ESP32 every 5 seconds and hourly retention cleanup
- `seed.sql` — Idempotent seed creating the demo user (`demo@moistrak.app`) with 3 days of history

### `moistrak_assets/` — Visual & Design Assets

- `mostrak_logo.png`, `login_register_bg.png`, `plant_1.png`–`plant_4.png` — Brand and plant imagery
- `figma_ui_design/` — 7 Figma UI design reference screens (`1.png`–`7.png`)

### `.agents/` & `.claude/` — Tooling & Skills

- `.agents/skills/` & `.claude/skills/` — Installed `supabase` and `supabase-postgres-best-practices` skills
- `.claude/launch.json` — Local dev server launch profiles (`moistrak-backend` on port `3000`, `moistrak-web` on port `8081`)
- `.claude/settings.local.json` — Enables the `supabase` MCP server defined in `.mcp.json`

---

## How it fits together

```
 Mobile app ──HTTPS──▶ MOISTRAK API on Supabase Edge Functions ─┐
     │                                                          ├──▶ Supabase Postgres (RLS)
     └──fallback, same Wi-Fi──▶ MOISTRAK API on your PC :3000 ──┘         ▲
                                                                          │ every 5 s
                                                    virtual ESP32 (pg_cron) ┘  → real ESP32 later
```

- **Database (Supabase Postgres):** one ESP32 controller per account, its zones, sensor readings,
  watering history, notifications and settings. Row Level Security keeps every account's data
  private, and the API only ever queries as the signed-in user.
- **Virtual ESP32:** until the sensors are wired up, a Supabase Cron job runs every 5 seconds, 24/7.
  It models soil drying (faster when it's warm), a day/night temperature curve, sensor noise and
  the firmware's threshold-controlled pump. Readings, watering events and notifications change on
  their own, even when the app is closed. New accounts start with three days of history.
- **API (Node.js + Express):** one codebase, two runtimes. The app calls the Supabase-hosted copy
  first and falls back to the local server on the same Wi-Fi.

## Demo account

`demo@moistrak.app` / `moistrak123`. New accounts can also sign up in the app. Each gets its own
simulated garden.

## Quick reference

| Task | Command |
| --- | --- |
| Run the local API (fallback) | `cd backend && npm install && npm run dev` |
| Backend tests | `cd backend && npm test && npm run test:e2e` |
| Run the app (Expo) | `cd mobile && npm install && npx expo start` |
| Build the release APK | see [mobile/README.md](mobile/README.md#release-apk) |
| Pause / resume the simulator | see [backend/README.md](backend/README.md#the-virtual-esp32) |
