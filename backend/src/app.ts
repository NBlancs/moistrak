import cors from 'cors';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';

import type { Config } from './config.ts';
import { errorHandler, notFound } from './http/errors.ts';
import { adminRoutes } from './routes/admin.ts';
import { authRoutes } from './routes/auth.ts';
import { gardenRoutes } from './routes/garden.ts';
import type { Supabase } from './supabase.ts';

export const VERSION = '1.0.0';

const requestLogger: RequestHandler = (req, res, next) => {
  const started = performance.now();
  res.on('finish', () => {
    const ms = Math.round(performance.now() - started);
    console.log(`[api] ${req.method} ${req.originalUrl.split('?')[0]} → ${res.statusCode} (${ms} ms)`);
  });
  next();
};

type AppOptions = {
  config: Config;
  supabase: Supabase;
  /** Where the API is mounted: `/api` locally, `/<function-name>` on Supabase Edge. */
  basePath?: string;
  /** Label reported by /health so the app (and you) can tell the servers apart. */
  runtime?: 'local' | 'supabase-edge';
};

export function createApp({ config, supabase, basePath = '/api', runtime = 'local' }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  // The app authenticates with bearer tokens (no cookies), so any origin may call the API.
  app.use(cors());
  const jsonDefault = express.json({ limit: '32kb' });
  const jsonPhoto = express.json({ limit: '4mb' });
  app.use((req, res, next) =>
    req.path === `${basePath}/zones/photo` ? jsonPhoto(req, res, next) : jsonDefault(req, res, next),
  );
  if (config.LOG_REQUESTS) app.use(requestLogger);

  app.get([`${basePath}/health`, '/health'], async (_req, res) => {
    const supabaseUp = await supabase.ping();
    res.status(supabaseUp ? 200 : 503).json({
      ok: supabaseUp,
      service: 'moistrak-backend',
      version: VERSION,
      runtime,
      supabase: supabaseUp ? 'ok' : 'unreachable',
      time: new Date().toISOString(),
    });
  });

  app.get(['/', basePath], (_req, res) => {
    res.json({ service: 'moistrak-backend', version: VERSION, runtime, api: basePath, health: `${basePath}/health` });
  });

  app.use(
    basePath,
    authRoutes(supabase, {
      staleMs: config.DEVICE_STALE_MS,
      rateLimited: config.RATE_LIMIT,
      allowSignups: config.ALLOW_SIGNUPS,
      autoConfirmSignup: config.AUTO_CONFIRM_SIGNUP,
      adminEmails: config.ADMIN_EMAILS,
    }),
  );
  app.use(basePath, gardenRoutes(supabase, config));
  app.use(basePath, adminRoutes(supabase, config, { runtime, version: VERSION }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
