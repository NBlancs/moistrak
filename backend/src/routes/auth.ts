import type { AuthError, Session } from '@supabase/supabase-js';
import { type RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import type { AuthSession } from '../contract.ts';
import { context, requireUser } from '../http/auth-middleware.ts';
import { HttpError } from '../http/errors.ts';
import { emailBody, loginBody, refreshBody, registerBody } from '../http/schemas.ts';
import { GardenService } from '../services/garden.ts';
import type { Supabase } from '../supabase.ts';

const SESSION_EXPIRED = 'Your session has expired. Please sign in again.';

/** Maps Supabase Auth errors to messages the app can show as-is. */
export function authError(error: AuthError | null, fallback = 'Could not sign you in. Please try again.'): HttpError {
  switch (error?.code) {
    case 'invalid_credentials':
      return new HttpError(401, 'Incorrect email or password.');
    case 'email_not_confirmed':
      return new HttpError(403, 'Please confirm your email address first, then log in.');
    case 'user_already_exists':
    case 'email_exists':
      return new HttpError(409, 'An account with this email already exists. Try logging in.');
    case 'weak_password':
      return new HttpError(400, error.message || 'Please choose a stronger password.');
    case 'signup_disabled':
    case 'email_provider_disabled':
      return new HttpError(403, 'New sign-ups are currently disabled.');
    case 'email_address_not_authorized':
    case 'email_address_invalid':
      return new HttpError(400, 'Sign-up is not available for that email address.');
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return new HttpError(429, 'Too many attempts. Please wait a minute and try again.');
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'session_not_found':
    case 'session_expired':
      return new HttpError(401, SESSION_EXPIRED);
  }
  if (error?.status === 429) return new HttpError(429, 'Too many attempts. Please wait a minute and try again.');
  if (error && (error.status === undefined || error.status === 0 || error.status >= 500)) {
    console.error('[auth] Supabase Auth unavailable', error);
    return new HttpError(503, 'The sign-in service is unavailable right now. Please try again shortly.');
  }
  return new HttpError(error?.status && error.status < 500 ? error.status : 400, error?.message || fallback);
}

type AuthRouteOptions = {
  staleMs: number;
  rateLimited: boolean;
  allowSignups?: boolean;
  autoConfirmSignup?: boolean;
};

export function authRoutes(
  supabase: Supabase,
  { staleMs, rateLimited, allowSignups = true, autoConfirmSignup = false }: AuthRouteOptions,
): Router {
  const router = Router();
  // Brute-force protection for the endpoints that take credentials.
  const credentialLimiter: RequestHandler = rateLimited
    ? rateLimit({
        windowMs: 10 * 60 * 1000,
        limit: 40,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { message: 'Too many attempts. Please wait a few minutes and try again.' },
      })
    : (_req, _res, next) => next();

  // Stricter limit for account creation to prevent automated sign-up spam.
  const registerLimiter: RequestHandler = rateLimited
    ? rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 5,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { message: 'Too many sign-up attempts. Please wait a few minutes and try again.' },
      })
    : (_req, _res, next) => next();

  async function toAuthSession(session: Session): Promise<AuthSession> {
    const garden = new GardenService(supabase.asUser(session.access_token), session.user.id, staleMs);
    const metadataName = typeof session.user.user_metadata?.name === 'string' ? session.user.user_metadata.name : null;
    const email = session.user.email ?? '';
    return {
      user: {
        id: session.user.id,
        name: (await garden.getProfileName()) ?? metadataName ?? email.split('@')[0] ?? 'Gardener',
        email,
      },
      token: session.access_token,
      refreshToken: session.refresh_token,
      expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    };
  }

  async function signIn(email: string, password: string): Promise<AuthSession> {
    const { data, error } = await supabase.authClient().auth.signInWithPassword({ email, password });
    if (error || !data.session) throw authError(error);
    return toAuthSession(data.session);
  }

  router.post('/auth/login', credentialLimiter, async (req, res) => {
    const { email, password } = loginBody.parse(req.body);
    res.json(await signIn(email, password));
  });

  router.post('/auth/register', registerLimiter, async (req, res) => {
    if (!allowSignups) {
      throw new HttpError(403, 'New sign-ups are currently disabled.');
    }
    const { name, email, password } = registerBody.parse(req.body);

    if (autoConfirmSignup && supabase.admin) {
      // Explicit opt-in only: bypasses Supabase Auth confirmation emails and sign-up rate limits.
      const { error } = await supabase.admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name },
      });
      if (error) throw authError(error, 'Could not create your account.');
      res.status(201).json(await signIn(email, password));
      return;
    }

    const { data, error } = await supabase.authClient().auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw authError(error, 'Could not create your account.');
    if (data.user && data.user.identities?.length === 0) {
      throw new HttpError(409, 'An account with this email already exists. Try logging in.');
    }
    if (!data.session) {
      throw new HttpError(403, 'Account created. Check your inbox to confirm your email address, then log in.');
    }
    res.status(201).json(await toAuthSession(data.session));
  });

  router.post('/auth/refresh', async (req, res) => {
    const { refreshToken } = refreshBody.parse(req.body);
    const { data, error } = await supabase.authClient().auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) throw error ? authError(error) : new HttpError(401, SESSION_EXPIRED);
    res.json(await toAuthSession(data.session));
  });

  router.post('/auth/forgot-password', credentialLimiter, async (req, res) => {
    const { email } = emailBody.parse(req.body);
    const { error } = await supabase.authClient().auth.resetPasswordForEmail(email);
    // Always 204 so the endpoint can't be used to discover which emails have accounts.
    if (error) console.warn('[auth] password reset email not sent:', error.code ?? error.message);
    res.status(204).end();
  });

  router.post('/auth/logout', requireUser(supabase, staleMs), async (_req, res) => {
    const { user } = context(res);
    const { error } = await supabase.authClient().auth.admin.signOut(user.token, 'local');
    if (error) console.warn('[auth] sign-out failed:', error.code ?? error.message);
    res.status(204).end();
  });

  router.get('/auth/me', requireUser(supabase, staleMs), async (_req, res) => {
    const { user, garden } = context(res);
    res.json({ id: user.id, name: (await garden.getProfileName()) ?? user.email.split('@')[0], email: user.email });
  });

  return router;
}
