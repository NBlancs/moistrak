import { z } from 'zod';

const flag = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true' || value === '1'));

const schema = z.object({
  // Omitted during migration. An empty JSON object revokes every device.
  DEVICE_KEY_HASHES: z.string().transform((raw, ctx) => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Expected a JSON device registry' });
      return z.NEVER;
    }
  }).pipe(z.record(z.uuid(), z.string().regex(/^[0-9a-f]{64}$/)))
    .refine(keys => new Set(Object.values(keys)).size === Object.keys(keys).length,
      'Each device needs a distinct key').optional(),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  SUPABASE_URL: z.url(),
  /** `sb_publishable_…` key. All data access runs as the signed-in user, so RLS always applies. */
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  /**
   * Optional `sb_secret_…` key used server-side for ESP32 device sync and plant photo uploads.
   * Never ship it to the app.
   */
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  /** Optional JSON Web Key Set (Supabase Edge provides SUPABASE_JWKS); saves fetching the signing keys. */
  SUPABASE_JWKS: z.string().optional(),
  /** A device that hasn't reported for this long is shown as offline (ms). */
  DEVICE_STALE_MS: z.coerce.number().int().min(5000).default(20000),
  /** Exposes POST /demo/device (the app's "Simulate Wi-Fi loss" switch). */
  DEMO_CONTROLS: flag.transform((value) => value ?? true),
  LOG_REQUESTS: flag.transform((value) => value ?? true),
  /** In-memory limiter for credential endpoints (also protects warm Edge isolates against bursts). */
  RATE_LIMIT: flag.transform((value) => value ?? true),
  /** Allows new accounts to register via POST /auth/register. Set false to lock down sign-ups. */
  ALLOW_SIGNUPS: flag.transform((value) => value ?? true),
  /**
   * When false (default), /auth/register uses Supabase Auth's public signUp() so Supabase's
   * built-in rate limits and email confirmation apply. Only set true for trusted/local dev.
   */
  AUTO_CONFIRM_SIGNUP: flag.transform((value) => value ?? false),
  /**
   * Optional comma-separated list of admin email addresses (in addition to `app_metadata.role === 'admin'`).
   * Defaults to empty so admin access is strictly governed by Supabase `app_metadata.role`.
   */
  ADMIN_EMAILS: z
    .string()
    .optional()
    .transform((value) =>
      value === undefined
        ? []
        : value
            .split(',')
            .map((item) => item.trim().toLowerCase())
            .filter(Boolean),
    ),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse({
    ...env,
    SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY || undefined,
    SUPABASE_JWKS: env.SUPABASE_JWKS || undefined,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid backend configuration (see backend/.env.example):\n${problems}`);
  }
  return parsed.data;
}
