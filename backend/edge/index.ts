// Supabase Edge Function entry point (Deno) for `moistrak-api`.
// Runs the exact same Express app as the local Node server (src/server.ts); only the
// configuration source and the mount path differ. Served at
//   https://<project-ref>.supabase.co/functions/v1/moistrak-api/...
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createSupabase } from '../src/supabase.ts';

declare const Deno: { env: { toObject(): Record<string, string> } };

const FUNCTION_NAME = 'moistrak-api';

/** SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS are JSON dictionaries like {"default": "sb_…"}. */
function pickKey(dictionary: string | undefined): string | undefined {
  if (!dictionary) return undefined;
  try {
    const keys = JSON.parse(dictionary) as Record<string, unknown>;
    const key = keys.default ?? Object.values(keys)[0];
    return typeof key === 'string' && key.length > 0 ? key : undefined;
  } catch {
    return undefined;
  }
}

const env = Deno.env.toObject();
const config = loadConfig({
  ...env,
  SUPABASE_PUBLISHABLE_KEY: pickKey(env.SUPABASE_PUBLISHABLE_KEYS) ?? env.SUPABASE_ANON_KEY,
  // Used server-side for ESP32 device sync and plant photo uploads. Stays on the server.
  SUPABASE_SECRET_KEY: pickKey(env.SUPABASE_SECRET_KEYS) ?? env.SUPABASE_SERVICE_ROLE_KEY,
  RATE_LIMIT: env.RATE_LIMIT ?? 'true',
  AUTO_CONFIRM_SIGNUP: env.AUTO_CONFIRM_SIGNUP ?? 'false',
});

const app = createApp({ config, supabase: createSupabase(config), basePath: `/${FUNCTION_NAME}`, runtime: 'supabase-edge' });
app.listen(3000);
