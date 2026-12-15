import type { RequestHandler, Response } from 'express';

import type { Config } from '../config.ts';
import { AdminService } from '../services/admin.ts';
import { GardenService } from '../services/garden.ts';
import type { AuthUser, Supabase } from '../supabase.ts';
import { HttpError } from './errors.ts';

type RequestContext = { user: AuthUser; garden: GardenService };
type AdminRequestContext = { user: AuthUser; admin: AdminService };

export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return match?.[1] ?? null;
}

export function isAdminUser(email: string, appMetadataAdmin: boolean, adminEmails: string[]): boolean {
  return appMetadataAdmin || adminEmails.includes(email.trim().toLowerCase());
}

/** Verifies the Supabase access token and attaches a per-user (RLS-scoped) GardenService. */
export function requireUser(supabase: Supabase, staleMs: number): RequestHandler {
  return async (req, res, next) => {
    const token = bearerToken(req.get('authorization'));
    if (!token) return next(new HttpError(401, 'Please sign in.'));
    const user = await supabase.verifyToken(token);
    if (!user) return next(new HttpError(401, 'Your session has expired. Please sign in again.'));
    const context: RequestContext = { user, garden: new GardenService(supabase.asUser(token), user.id, staleMs) };
    res.locals.context = context;
    next();
  };
}

/** Verifies bearer token, checks admin role/allowlist, and requires `SUPABASE_SECRET_KEY`. */
export function requireAdmin(supabase: Supabase, config: Config): RequestHandler {
  return async (req, res, next) => {
    const token = bearerToken(req.get('authorization'));
    if (!token) return next(new HttpError(401, 'Please sign in.'));
    const user = await supabase.verifyToken(token);
    if (!user) return next(new HttpError(401, 'Your session has expired. Please sign in again.'));
    if (!isAdminUser(user.email, user.isAdmin, config.ADMIN_EMAILS)) {
      return next(new HttpError(403, 'Administrator access is required.'));
    }
    if (!supabase.admin) {
      return next(new HttpError(503, 'Admin endpoints require SUPABASE_SECRET_KEY on the server.'));
    }
    const adminCtx: AdminRequestContext = {
      user,
      admin: new AdminService(supabase, supabase.admin, config.DEVICE_STALE_MS, config.ADMIN_EMAILS),
    };
    res.locals.adminContext = adminCtx;
    next();
  };
}

export function context(res: Response): RequestContext {
  const value = res.locals.context as RequestContext | undefined;
  if (!value) throw new Error('requireUser middleware missing');
  return value;
}

export function adminContext(res: Response): AdminRequestContext {
  const value = res.locals.adminContext as AdminRequestContext | undefined;
  if (!value) throw new Error('requireAdmin middleware missing');
  return value;
}
