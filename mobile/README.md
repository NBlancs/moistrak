# MOISTRAK — Mobile App

React Native (Expo SDK 57 + Expo Router + TypeScript) app for **MOISTRAK**, a real-time soil moisture
and temperature monitor with ESP32 threshold-controlled automatic irrigation.

The UI follows the Figma frames in `../moistrak_assets/figma_ui_design`. It talks to the MOISTRAK
API hosted on Supabase, with the local server as fallback. Sensor data comes from a virtual ESP32
in the database until the real sensors are connected (see [../backend/README.md](../backend/README.md)).

## Run it

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (Android/iOS), or press `a` (Android emulator), `i` (iOS simulator)
or `w` (web browser).

**Demo login:** `demo@moistrak.app` / `moistrak123`, or sign up for a new account. Each account
gets its own simulated garden with three days of history. Facebook and Instagram sign-in aren't
available yet.

Configuration lives in `.env` (copy `.env.example`):

| Variable | Default | |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | Supabase-hosted API | Tried first |
| `EXPO_PUBLIC_FALLBACK_API_URL` | `http://192.168.1.57:3000/api` | The local server. Set it to your PC's LAN IP |
| `EXPO_PUBLIC_DEMO_CONTROLS` | `true` | Shows *Settings → Demo mode* |
| `EXPO_PUBLIC_USE_MOCK_API` | `false` | `true` runs on in-app demo data with no server |

Checks:

```bash
npm run typecheck
npm run lint
```

## Screens

| Figma | Screen | File |
| --- | --- | --- |
| 1 | Welcome | `src/app/(auth)/welcome.tsx` |
| 2 | Login | `src/app/(auth)/login.tsx` |
| 3 | Sign Up | `src/app/(auth)/sign-up.tsx` |
| 4 | Dashboard (Home tab) | `src/app/(tabs)/index.tsx` |
| 5 | Zone Monitor (Plants tab) | `src/app/(tabs)/zones/index.tsx` |
| 6 | Watering History | `src/app/(tabs)/history.tsx` |
| 7 | Plant detail + threshold slider | `src/app/(tabs)/zones/[id].tsx` |
| — | Settings (not in Figma; same visual style) | `src/app/(tabs)/settings.tsx` |
| — | Notifications (bell in the header) | `src/app/notifications.tsx` |

Design interpretations:

- **Plant detail slider:** the Figma label says "Temperature 28%". Because the scope says irrigation
  follows a *user-defined moisture threshold*, it is implemented as the **moisture threshold**
  slider. Changes are sent to the ESP32.
- **Visual style:** every main screen follows the Login screen's style rather than the Figma's
  sage-grey cards:
  - a white canvas and bold green Poppins titles
  - outlined pill controls and white outlined cards
  - soft tinted status chips
  - LOGIN-style green calls to action
- **Shared pieces:** `PageHeader` (blob photo, logo and title), `Card`, `SectionTitle`,
  `StatusChip` and `StatTile` in `src/components`. All colours live in `src/theme/index.ts`.
- **Navigation bar:** a floating white pill with icons only; the active tab sits in a green circle.
  Screens leave room for it with `useTabBarInset()`.
- **Additions** for the scope: zone chips on the Dashboard, a live/offline indicator, a
  notification centre, an "Add Zone" sheet, and an offline banner for the Wi-Fi limitation.

## How live data works

- **Live polling:** the app loads a snapshot after sign-in, then polls `/live` every 4 seconds
  while it is in the foreground. Moisture, temperature, pump state, watering records and
  notifications update on their own.
- **Server fallback:** requests go to the hosted API. If it can't be reached, they go to the local
  server, and the app stays with whichever answered. *Settings → Device → Server* shows which one
  is in use.
- **Sessions:** kept in encrypted storage (`expo-secure-store`) and renewed automatically, so users
  stay signed in.
- **Threshold control** runs on the (virtual) ESP32. When moisture drops below the threshold, the
  pump turns on, and it turns off 15 % above. **Dynamic threshold** adds +5 % at 30 °C and +10 % at
  35 °C. You can switch it off in Settings.
- **Settings → Demo mode → Simulate Wi-Fi loss** shows the offline behaviour. Live data freezes,
  and a banner explains that the ESP32 keeps watering with its stored thresholds. Watering events
  recorded while offline sync when you switch Wi-Fi back on.

## Project structure

```
src/
  app/                 Screens (file-based routes). (auth) = signed out, (tabs) = signed in
  components/          UI: ui/ primitives, charts/, zones/, history/, settings/, auth/
  store/               AuthProvider (session) + MoistrakProvider (zones, live events, actions)
  services/
    api.ts             MoistrakApi interface — the contract between the UI and any backend
    index.ts           Picks the HTTP (default) or mock implementation
    http/http-api.ts   REST client: hosted API first, local fallback, token refresh, live polling
    session-storage.ts Keeps the session in SecureStore (localStorage on web)
    mock/              In-app demo data and simulated ESP32 (EXPO_PUBLIC_USE_MOCK_API=true)
  types/domain.ts      Zone, WateringEvent, SystemStatus, AppNotification, LiveEvent, …
  theme/               Colours, fonts, spacing, radii from the Figma
  utils/               Formatting, moisture bands, validation, alerts
```

## Release APK

Version 1.0.0 (`versionCode` 1), package `com.moistrak.app`. Needs JDK 17 and the Android SDK.

```bash
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

Release builds are signed with `credentials/moistrak-release.jks`, configured through
`credentials/keystore.properties` and `plugins/with-release-signing.js`.

**Back up the `credentials/` folder.** It is git-ignored, and every future update of the app must
be signed with the same key. Without `keystore.properties`, release builds fall back to the debug
key.

For a new version:
1. Bump `version` and `android.versionCode` in `app.json`.
2. Rebuild.

`EXPO_PUBLIC_*` values are baked into the build, so rebuild after changing `.env`. Cleartext HTTP
is enabled only so the app can reach the local fallback server on your Wi-Fi.

Still to do:

- Push notifications with `expo-notifications` (the in-app centre already exists).
- Facebook/Instagram sign-in with `expo-auth-session`.
