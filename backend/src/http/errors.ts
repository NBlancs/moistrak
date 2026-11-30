import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

/** An error whose message is safe to show in the app (`{ message }` body). */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export const DEVICE_OFFLINE_MESSAGE = 'The ESP32 is offline. Changes can be sent once the Wi-Fi connection is restored.';

type PostgrestLikeError = { code?: string; message?: string; details?: string | null };

/** Turns a PostgREST / Postgres error into an HttpError the app can display. */
export function fromDatabaseError(error: PostgrestLikeError, fallback = 'Something went wrong. Please try again.'): HttpError {
  switch (error.code) {
    case 'PGRST301': // JWT expired / invalid
    case 'PGRST303':
      return new HttpError(401, 'Your session has expired. Please sign in again.');
    case '23505':
      if (error.message?.includes('zones_device_channel_key')) {
        return new HttpError(409, 'That sensor channel is already used by another zone.');
      }
      return new HttpError(409, 'That already exists.');
    case '23514':
    case '22P02':
      return new HttpError(400, 'Some of the values are out of range.');
    case '42501':
      return new HttpError(403, 'You are not allowed to change that.');
    default:
      return new HttpError(500, fallback);
  }
}

export const notFound: RequestHandler = (_req, _res, next) => next(new HttpError(404, 'Not found.'));

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    const first = error.issues[0];
    res.status(400).json({ message: first?.message ?? 'Invalid request.', issues: error.issues });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'The request body is not valid JSON.' });
    return;
  }
  console.error('[api] unexpected error', error);
  res.status(500).json({ message: 'Something went wrong on the MOISTRAK server.' });
};
