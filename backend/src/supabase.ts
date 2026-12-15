import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Config } from './config.ts';
import type { Database } from './database.types.ts';

const SERVER_AUTH = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

export type Db = SupabaseClient<Database>;

/** Verified identity taken from a Supabase access token. */
export type AuthUser = { id: string; email: string; token: string; expiresAt: number; isAdmin: boolean };

export type Supabase = {
  url: string;
  /** A fresh client for Auth calls (sign-in, refresh, …); never shared, so sessions can't leak between requests. */
  authClient(): Db;
  /** Data client acting as the signed-in user: every query is filtered by RLS. */
  asUser(token: string): Db;
  /** Only present when SUPABASE_SECRET_KEY is configured. */
  admin: Db | null;
  /** Verifies a token's signature (JWKS, cached) and expiry. Returns null when invalid. */
  verifyToken(token: string): Promise<AuthUser | null>;
  /** Whether Supabase Auth answers (used by /health). */
  ping(timeoutMs?: number): Promise<boolean>;
};

export function createSupabase(config: Config): Supabase {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = config;
  // Long-lived so the signing keys fetched by getClaims() stay cached between requests.
  const verifier = createClient<Database>(url, key, { auth: SERVER_AUTH });
  const jwks = parseJwks(config.SUPABASE_JWKS);

  return {
    url,
    authClient: () => createClient<Database>(url, key, { auth: SERVER_AUTH }),
    asUser: (token) => createClient<Database>(url, key, { accessToken: async () => token }),
    admin: config.SUPABASE_SECRET_KEY
      ? createClient<Database>(url, config.SUPABASE_SECRET_KEY, { auth: SERVER_AUTH })
      : null,

    async verifyToken(token) {
      try {
        const { data, error } = await verifier.auth.getClaims(token, jwks ? { jwks } : undefined);
        const claims = data?.claims;
        if (error || !claims?.sub || claims.role !== 'authenticated') return null;
        const appMetadata = claims.app_metadata as Record<string, unknown> | undefined;
        return {
          id: claims.sub,
          email: String(claims.email ?? ''),
          token,
          expiresAt: Number(claims.exp),
          isAdmin: appMetadata?.role === 'admin',
        };
      } catch {
        return null; // malformed token
      }
    },

    async ping(timeoutMs = 3000) {
      try {
        const response = await fetch(`${url}/auth/v1/health`, {
          headers: { apikey: key },
          signal: AbortSignal.timeout(timeoutMs),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}

type Jwks = NonNullable<NonNullable<Parameters<Db['auth']['getClaims']>[1]>['jwks']>;

function parseJwks(value: string | undefined): Jwks | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { keys?: unknown };
    return Array.isArray(parsed.keys) && parsed.keys.length > 0 ? ({ keys: parsed.keys } as Jwks) : null;
  } catch {
    return null;
  }
}
