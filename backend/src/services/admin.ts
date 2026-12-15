import type { User as AuthRecord } from '@supabase/supabase-js';

import type {
  AdminCleanupResult,
  AdminOverview,
  AdminRecoveryInput,
  AdminTableName,
  AdminTablePage,
  AdminUserSummary,
  AppNotification,
  NotificationKind,
  UserRole,
} from '../contract.ts';
import type { Database } from '../database.types.ts';
import { isAdminUser } from '../http/auth-middleware.ts';
import { fromDatabaseError, HttpError } from '../http/errors.ts';
import type { Db, Supabase } from '../supabase.ts';
import { defaultSproutAvatar } from './garden.ts';
import {
  DEVICE_COLUMNS,
  type DeviceRow,
  EVENT_COLUMNS,
  isDeviceOnline,
  isNotificationKind,
  iso,
  NOTIFICATION_COLUMNS,
  type NotificationRow,
  toNotification,
  toWateringEvent,
  type WateringEventRow,
} from './mappers.ts';

const TABLE_ORDER_COLUMN: Record<AdminTableName, string> = {
  profiles: 'created_at',
  devices: 'created_at',
  zones: 'created_at',
  sensor_readings: 'recorded_at',
  watering_events: 'ended_at',
  notifications: 'created_at',
  user_settings: 'updated_at',
};

const KNOWN_NOTIFICATION = (row: NotificationRow): row is NotificationRow & { kind: NotificationKind } =>
  isNotificationKind(row.kind);

/**
 * Privileged administration service backed by the Supabase service-role client.
 * Only instantiated after `requireAdmin` verifies the caller's JWT and admin role.
 */
export class AdminService {
  private readonly supabase: Supabase;
  private readonly db: Db;
  private readonly staleMs: number;
  private readonly adminEmails: string[];

  constructor(supabase: Supabase, db: Db, staleMs: number, adminEmails: string[] = []) {
    this.supabase = supabase;
    this.db = db;
    this.staleMs = staleMs;
    this.adminEmails = adminEmails;
  }

  private async listAuthUsers(): Promise<AuthRecord[]> {
    const { data, error } = await this.db.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) throw new HttpError(502, `Could not load auth users: ${error.message}`);
    return data.users ?? [];
  }

  async getOverview(runtime: 'local' | 'supabase-edge', version: string): Promise<AdminOverview> {
    const [
      supabaseOk,
      authUsers,
      devicesResult,
      zonesResult,
      readingsCount,
      wateringCount,
      notificationsCount,
      unreadCount,
      recentEventsResult,
      recentAlertsResult,
      waterTotalsResult,
    ] = await Promise.all([
      this.supabase.ping(),
      this.listAuthUsers(),
      this.db.from('devices').select(DEVICE_COLUMNS),
      this.db.from('zones').select('id, pump_state'),
      this.db.from('sensor_readings').select('id', { count: 'exact', head: true }),
      this.db.from('watering_events').select('id', { count: 'exact', head: true }),
      this.db.from('notifications').select('id', { count: 'exact', head: true }),
      this.db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
      this.db.from('watering_events').select(EVENT_COLUMNS).order('ended_at', { ascending: false }).limit(15),
      this.db.from('notifications').select(NOTIFICATION_COLUMNS).order('created_at', { ascending: false }).limit(15),
      this.db.from('watering_events').select('water_used_l').order('ended_at', { ascending: false }).limit(1000),
    ]);

    if (devicesResult.error) throw fromDatabaseError(devicesResult.error);
    if (zonesResult.error) throw fromDatabaseError(zonesResult.error);
    if (readingsCount.error) throw fromDatabaseError(readingsCount.error);
    if (wateringCount.error) throw fromDatabaseError(wateringCount.error);
    if (notificationsCount.error) throw fromDatabaseError(notificationsCount.error);
    if (unreadCount.error) throw fromDatabaseError(unreadCount.error);
    if (recentEventsResult.error) throw fromDatabaseError(recentEventsResult.error);
    if (recentAlertsResult.error) throw fromDatabaseError(recentAlertsResult.error);
    if (waterTotalsResult.error) throw fromDatabaseError(waterTotalsResult.error);

    const now = Date.now();
    const devices = (devicesResult.data ?? []) as DeviceRow[];
    const zones = zonesResult.data ?? [];
    const totalWaterUsedL = Math.round(
      (waterTotalsResult.data ?? []).reduce((sum, row) => sum + Number(row.water_used_l ?? 0), 0) * 100,
    ) / 100;

    const recentAlerts: AppNotification[] = ((recentAlertsResult.data ?? []) as NotificationRow[])
      .filter(KNOWN_NOTIFICATION)
      .map(toNotification);

    return {
      health: {
        supabase: supabaseOk ? 'ok' : 'unreachable',
        runtime,
        version,
        checkedAt: new Date(now).toISOString(),
      },
      counts: {
        users: authUsers.length,
        unconfirmedUsers: authUsers.filter((user) => !user.email_confirmed_at).length,
        devices: devices.length,
        devicesOnline: devices.filter((device) => isDeviceOnline(device, now, this.staleMs)).length,
        devicesSimulated: devices.filter((device) => device.simulated).length,
        zones: zones.length,
        pumpsRunning: zones.filter((zone) => zone.pump_state === 'running').length,
        sensorReadings: readingsCount.count ?? 0,
        wateringEvents: wateringCount.count ?? 0,
        notifications: notificationsCount.count ?? 0,
        unreadNotifications: unreadCount.count ?? 0,
      },
      totalWaterUsedL,
      recentWatering: ((recentEventsResult.data ?? []) as WateringEventRow[]).map(toWateringEvent),
      recentAlerts,
    };
  }

  async listUsers(): Promise<AdminUserSummary[]> {
    const [authUsers, profilesRes, devicesRes, zonesRes, eventsRes] = await Promise.all([
      this.listAuthUsers(),
      this.db.from('profiles').select('id, name, avatar_url'),
      this.db.from('devices').select('id, user_id, name, online, simulated, demo_offline, firmware_version, last_seen_at'),
      this.db.from('zones').select('user_id'),
      this.db.from('watering_events').select('user_id'),
    ]);

    if (profilesRes.error) throw fromDatabaseError(profilesRes.error);
    if (devicesRes.error) throw fromDatabaseError(devicesRes.error);
    if (zonesRes.error) throw fromDatabaseError(zonesRes.error);
    if (eventsRes.error) throw fromDatabaseError(eventsRes.error);

    const profilesById = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
    const devicesByUser = new Map((devicesRes.data ?? []).map((d) => [d.user_id, d]));

    const zoneCounts = new Map<string, number>();
    for (const row of zonesRes.data ?? []) {
      zoneCounts.set(row.user_id, (zoneCounts.get(row.user_id) ?? 0) + 1);
    }

    const wateringCounts = new Map<string, number>();
    for (const row of eventsRes.data ?? []) {
      wateringCounts.set(row.user_id, (wateringCounts.get(row.user_id) ?? 0) + 1);
    }

    const now = Date.now();

    return authUsers
      .map((authUser): AdminUserSummary => {
        const profile = profilesById.get(authUser.id);
        const device = devicesByUser.get(authUser.id);
        const email = authUser.email ?? '';
        const metaName = typeof authUser.user_metadata?.name === 'string' ? authUser.user_metadata.name : null;
        const appRoleAdmin = authUser.app_metadata?.role === 'admin';
        const isAdmin = isAdminUser(email, appRoleAdmin, this.adminEmails);

        return {
          id: authUser.id,
          name: profile?.name ?? metaName ?? (email.split('@')[0] || 'Gardener'),
          email,
          avatarUrl: profile?.avatar_url ?? defaultSproutAvatar(authUser.id),
          role: isAdmin ? 'admin' : 'user',
          emailConfirmed: Boolean(authUser.email_confirmed_at),
          createdAt: iso(authUser.created_at),
          lastSignInAt: authUser.last_sign_in_at ? iso(authUser.last_sign_in_at) : null,
          device: device
            ? {
                id: device.id,
                name: device.name,
                online: Boolean(device.online) && !device.demo_offline && Boolean(device.last_seen_at) && now - Date.parse(device.last_seen_at!) <= this.staleMs,
                simulated: Boolean(device.simulated),
                demoOffline: Boolean(device.demo_offline),
                firmwareVersion: device.firmware_version,
                lastSeenAt: device.last_seen_at ? iso(device.last_seen_at) : null,
              }
            : null,
          zoneCount: zoneCounts.get(authUser.id) ?? 0,
          wateringCount: wateringCounts.get(authUser.id) ?? 0,
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async recoverUser(userId: string, input: AdminRecoveryInput): Promise<{ ok: true; message: string }> {
    const { data: userRes, error: lookupError } = await this.db.auth.admin.getUserById(userId);
    if (lookupError || !userRes.user) {
      throw new HttpError(404, 'User account not found.');
    }

    if (input.mode === 'email') {
      const email = userRes.user.email;
      if (!email) throw new HttpError(400, 'This account does not have an email address.');
      const { error } = await this.supabase.authClient().auth.resetPasswordForEmail(email);
      if (error) throw new HttpError(400, error.message || 'Could not send password reset email.');
      return { ok: true, message: `Password reset email sent to ${email}.` };
    }

    const { error } = await this.db.auth.admin.updateUserById(userId, { password: input.newPassword });
    if (error) throw new HttpError(400, error.message || 'Could not update user password.');
    return { ok: true, message: `Password updated for ${userRes.user.email ?? 'user'}.` };
  }

  async confirmUserEmail(userId: string): Promise<{ ok: true; message: string }> {
    const { data: userRes, error: lookupError } = await this.db.auth.admin.getUserById(userId);
    if (lookupError || !userRes.user) {
      throw new HttpError(404, 'User account not found.');
    }
    const { error } = await this.db.auth.admin.updateUserById(userId, { email_confirm: true });
    if (error) throw new HttpError(400, error.message || 'Could not confirm email.');
    return { ok: true, message: `${userRes.user.email ?? 'Account'} email confirmed.` };
  }

  async setUserRole(actorId: string, targetId: string, role: UserRole): Promise<{ id: string; role: UserRole }> {
    if (actorId === targetId && role !== 'admin') {
      throw new HttpError(400, 'You cannot remove your own admin access.');
    }
    const { data: userRes, error: lookupError } = await this.db.auth.admin.getUserById(targetId);
    if (lookupError || !userRes.user) {
      throw new HttpError(404, 'User account not found.');
    }
    const nextMeta = { ...(userRes.user.app_metadata ?? {}), role };
    const { error } = await this.db.auth.admin.updateUserById(targetId, { app_metadata: nextMeta });
    if (error) throw new HttpError(400, error.message || 'Could not update user role.');
    return { id: targetId, role };
  }

  async getTablePage(table: AdminTableName, limit: number, offset: number): Promise<AdminTablePage> {
    const orderCol = TABLE_ORDER_COLUMN[table];
    const { data, count, error } = await this.db
      .from(table)
      .select('*', { count: 'exact' })
      .order(orderCol, { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw fromDatabaseError(error);
    return {
      table,
      total: count ?? 0,
      limit,
      offset,
      rows: (data ?? []) as unknown as Record<string, unknown>[],
    };
  }

  async updateDevice(deviceId: string, patch: { simulated?: boolean; demoOffline?: boolean }): Promise<void> {
    const update: Database['public']['Tables']['devices']['Update'] = {};
    if (patch.simulated !== undefined) update.simulated = patch.simulated;
    if (patch.demoOffline !== undefined) update.demo_offline = patch.demoOffline;

    const { data, error } = await this.db.from('devices').update(update).eq('id', deviceId).select('id').maybeSingle();
    if (error) throw fromDatabaseError(error);
    if (!data) throw new HttpError(404, 'Device not found.');
  }

  async runCleanup(input: {
    readingsDays: number;
    notificationsDays: number;
    wateringDays: number;
  }): Promise<AdminCleanupResult> {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const readingsCutoff = new Date(now - input.readingsDays * dayMs).toISOString();
    const notificationsCutoff = new Date(now - input.notificationsDays * dayMs).toISOString();
    const wateringCutoff = new Date(now - input.wateringDays * dayMs).toISOString();

    const [readingsRes, notificationsRes, wateringRes] = await Promise.all([
      this.db.from('sensor_readings').delete({ count: 'exact' }).lt('recorded_at', readingsCutoff),
      this.db.from('notifications').delete({ count: 'exact' }).lt('created_at', notificationsCutoff),
      this.db.from('watering_events').delete({ count: 'exact' }).lt('ended_at', wateringCutoff),
    ]);

    if (readingsRes.error) throw fromDatabaseError(readingsRes.error);
    if (notificationsRes.error) throw fromDatabaseError(notificationsRes.error);
    if (wateringRes.error) throw fromDatabaseError(wateringRes.error);

    return {
      deletedReadings: readingsRes.count ?? 0,
      deletedNotifications: notificationsRes.count ?? 0,
      deletedWateringEvents: wateringRes.count ?? 0,
      ranAt: new Date(now).toISOString(),
    };
  }

  async clearNotifications(readOnly: boolean): Promise<{ deletedCount: number }> {
    const query = this.db.from('notifications').delete({ count: 'exact' });
    const { count, error } = readOnly ? await query.not('read_at', 'is', null) : await query.gte('id', 0);
    if (error) throw fromDatabaseError(error);
    return { deletedCount: count ?? 0 };
  }
}
