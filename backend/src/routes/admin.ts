import { Router } from 'express';

import type { Config } from '../config.ts';
import { adminContext, requireAdmin } from '../http/auth-middleware.ts';
import {
  adminCleanupBody,
  adminClearNotificationsBody,
  adminDevicePatchBody,
  adminRecoveryBody,
  adminRoleBody,
  adminTableParam,
  adminTableQuery,
  deviceIdParam,
  userIdParam,
} from '../http/schemas.ts';
import type { Supabase } from '../supabase.ts';

type AdminRouteOptions = {
  runtime: 'local' | 'supabase-edge';
  version: string;
};

/** Administrator endpoints for account recovery, user/table reports, and system maintenance. */
export function adminRoutes(supabase: Supabase, config: Config, { runtime, version }: AdminRouteOptions): Router {
  const router = Router();
  const adminAuth = requireAdmin(supabase, config);

  router.get('/admin/overview', adminAuth, async (_req, res) => {
    res.json(await adminContext(res).admin.getOverview(runtime, version));
  });

  router.get('/admin/users', adminAuth, async (_req, res) => {
    res.json(await adminContext(res).admin.listUsers());
  });

  router.post('/admin/users/:id/recovery', adminAuth, async (req, res) => {
    const { id } = userIdParam.parse(req.params);
    const input = adminRecoveryBody.parse(req.body);
    res.json(await adminContext(res).admin.recoverUser(id, input));
  });

  router.post('/admin/users/:id/confirm', adminAuth, async (req, res) => {
    const { id } = userIdParam.parse(req.params);
    res.json(await adminContext(res).admin.confirmUserEmail(id));
  });

  router.patch('/admin/users/:id/role', adminAuth, async (req, res) => {
    const { id } = userIdParam.parse(req.params);
    const { role } = adminRoleBody.parse(req.body);
    const { user, admin } = adminContext(res);
    res.json(await admin.setUserRole(user.id, id, role));
  });

  router.get('/admin/tables/:table', adminAuth, async (req, res) => {
    const { table } = adminTableParam.parse(req.params);
    const { limit, offset } = adminTableQuery.parse(req.query);
    res.json(await adminContext(res).admin.getTablePage(table, limit, offset));
  });

  router.patch('/admin/devices/:id', adminAuth, async (req, res) => {
    const { id } = deviceIdParam.parse(req.params);
    const patch = adminDevicePatchBody.parse(req.body);
    await adminContext(res).admin.updateDevice(id, patch);
    res.status(204).end();
  });

  router.post('/admin/maintenance/cleanup', adminAuth, async (req, res) => {
    const input = adminCleanupBody.parse(req.body ?? {});
    res.json(await adminContext(res).admin.runCleanup(input));
  });

  router.post('/admin/maintenance/clear-notifications', adminAuth, async (req, res) => {
    const { readOnly } = adminClearNotificationsBody.parse(req.body ?? {});
    res.json(await adminContext(res).admin.clearNotifications(readOnly));
  });

  return router;
}
