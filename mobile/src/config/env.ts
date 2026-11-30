/**
 * Runtime configuration. Values come from `EXPO_PUBLIC_*` variables
 * (see `.env.example`) so they can change without touching code.
 */

export const env = {
  /** `true` → demo data + simulated ESP32 inside the app, no server at all. */
  useMockApi: process.env.EXPO_PUBLIC_USE_MOCK_API === 'true',

  /** MOISTRAK API hosted on Supabase Edge Functions (tried first). */
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'https://twmdytjqchiifotbgjht.supabase.co/functions/v1/moistrak-api',

  /** Local MOISTRAK server on the same Wi-Fi, used when the hosted API can't be reached. */
  fallbackApiUrl: process.env.EXPO_PUBLIC_FALLBACK_API_URL ?? 'http://192.168.1.57:3000/api',

  /** Shows the "Simulate Wi-Fi loss" switch while the ESP32 is still simulated. */
  demoControls: process.env.EXPO_PUBLIC_DEMO_CONTROLS !== 'false',

  /** How often live readings are refreshed from the server (ms). */
  livePollMs: 4000,

  /** Mock only: how often the simulated ESP32 sends a reading (ms). */
  simulationTickMs: 3000,
} as const;
