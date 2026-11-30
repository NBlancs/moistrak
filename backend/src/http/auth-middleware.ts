import type { RequestHandler, Response } from 'express';

import { GardenService } from '../services/garden.ts';
import type { AuthUser, Supabase } from '../supabase.ts';
import { HttpError } from './errors.ts';

type RequestContext = { user: AuthUser; garden: GardenService };

export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return match?.[1] ?? null;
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

export function context(res: Response): RequestContext {
  const value = res.locals.context as RequestContext | undefined;
  if (!value) throw new Error('requireUser middleware missing');
  return value;
}
