import { Router } from 'express';

import type { Config } from '../config.ts';
import { context, requireUser } from '../http/auth-middleware.ts';
import { HttpError } from '../http/errors.ts';
import {
  demoDeviceBody,
  deviceSyncBody,
  liveQuery,
  newZoneBody,
  readNotificationsBody,
  reorderZonesBody,
  settingsBody,
  thresholdBody,
  updateZoneBody,
  zoneIdParam,
  zonePhotoBody,
} from '../http/schemas.ts';
import { BASELINE_SIZE, buildLivePoll, RECENT_WINDOW_MS } from '../live/feed.ts';
import type { Supabase } from '../supabase.ts';

/** Monitoring + configuration endpoints (see mobile/src/services/http/http-api.ts). */
export function gardenRoutes(supabase: Supabase, config: Config): Router {
  const router = Router();
  const auth = requireUser(supabase, config.DEVICE_STALE_MS);

  router.get('/snapshot', auth, async (_req, res) => {
    res.json(await context(res).garden.getSnapshot());
  });

  // Live readings: the app polls this every few seconds (works the same on Supabase Edge and locally).
  router.get('/live', auth, async (req, res) => {
    const cursor = liveQuery.parse(req.query);
    const now = Date.now();
    const state = await context(res).garden.getLiveState(cursor, new Date(now - RECENT_WINDOW_MS), BASELINE_SIZE);
    res.set('Cache-Control', 'no-store');
    res.json(buildLivePoll(state, cursor, now, config.DEVICE_STALE_MS));
  });

  router.put('/zones/:id/threshold', auth, async (req, res) => {
    const { id } = zoneIdParam.parse(req.params);
    const { threshold } = thresholdBody.parse(req.body);
    res.json(await context(res).garden.updateThreshold(id, threshold));
  });

  router.post('/zones', auth, async (req, res) => {
    const input = newZoneBody.parse(req.body);
    res.status(201).json(await context(res).garden.createZone(input));
  });

  router.put('/zones/reorder', auth, async (req, res) => {
    if (!supabase.admin) {
      throw new HttpError(503, 'Reordering zones requires SUPABASE_SECRET_KEY on the server.');
    }
    const { zoneIds } = reorderZonesBody.parse(req.body);
    res.json(await context(res).garden.reorderZones(supabase.admin, zoneIds));
  });

  router.patch('/zones/:id', auth, async (req, res) => {
    const { id } = zoneIdParam.parse(req.params);
    const input = updateZoneBody.parse(req.body);
    res.json(await context(res).garden.updateZone(id, input));
  });

  router.delete('/zones/:id', auth, async (req, res) => {
    const { id } = zoneIdParam.parse(req.params);
    await context(res).garden.deleteZone(id);
    res.status(204).end();
  });

  router.post('/zones/photo', auth, async (req, res) => {
    if (!supabase.admin) {
      throw new HttpError(503, 'Uploading photos requires SUPABASE_SECRET_KEY on the server.');
    }
    const { base64, mimeType } = zonePhotoBody.parse(req.body);
    const url = await context(res).garden.uploadZonePhoto(supabase.admin, base64, mimeType);
    res.status(201).json({ url });
  });

  router.patch('/settings', auth, async (req, res) => {
    const patch = settingsBody.parse(req.body);
    res.json(await context(res).garden.updateSettings(patch));
  });

  router.post('/notifications/read', auth, async (req, res) => {
    const { ids } = readNotificationsBody.parse(req.body ?? {});
    await context(res).garden.markNotificationsRead(ids);
    res.status(204).end();
  });

  if (config.DEMO_CONTROLS) {
    // Backs the app's Demo mode controls (Wi-Fi loss simulation + simulated/live ESP32 toggle).
    router.post('/demo/device', auth, async (req, res) => {
      const patch = demoDeviceBody.parse(req.body);
      await context(res).garden.setDemoDevice(patch, supabase.admin);
      res.status(204).end();
    });
  }

  router.post('/device/sync', auth, async (req, res) => {
    if (!supabase.admin) {
      throw new HttpError(503, 'Device sync requires SUPABASE_SECRET_KEY on the server.');
    }
    const payload = deviceSyncBody.parse(req.body);
    res.json(await context(res).garden.syncDevice(supabase.admin, payload,
      config.DEVICE_KEY_HASHES, req.get('X-Moistrak-Device-Key')));
  });

  return router;
}
