import { env } from '@/config/env';
import type {
  AdminTableName,
  AdminUserSummary,
  AuthSession,
  LiveEvent,
  MonitoringSnapshot,
  Zone,
} from '@/types/domain';

import { ApiError, type MoistrakApi } from '../api';
import { ADMIN_DEMO_USER, createDemoSnapshot, DEMO_USER } from './demo-data';
import { computeEffectiveThreshold } from './device-logic';
import { DeviceSimulator } from './device-simulator';
import { defaultSproutAvatar } from '@/utils/avatar';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function demoSession(overrides: Partial<AuthSession['user']> = {}): AuthSession {
  const email = overrides.email?.trim().toLowerCase();
  const baseUser = email === ADMIN_DEMO_USER.email ? ADMIN_DEMO_USER : DEMO_USER;
  return { user: { ...baseUser, ...overrides }, token: 'demo-token' };
}

/** Demo backend: any email/password signs in; data comes from `demo-data.ts`. */
export function createMockApi(): MoistrakApi {
  let db: MonitoringSnapshot | null = null;
  let simulator: DeviceSimulator | null = null;
  const listeners = new Set<(event: LiveEvent) => void>();

  const getDb = () => (db ??= createDemoSnapshot());
  const emit = (event: LiveEvent) => listeners.forEach((listener) => listener(clone(event)));

  const requireOnline = () => {
    if (!getDb().system.online) {
      throw new ApiError('The ESP32 is offline. Changes can be sent once the Wi-Fi connection is restored.');
    }
  };

  return {
    async signIn(email) {
      await wait(700);
      return demoSession({ email: email.trim().toLowerCase() });
    },

    async signUp(name, email) {
      await wait(900);
      const id = `user-${Date.now()}`;
      return demoSession({ id, name: name.trim(), email: email.trim().toLowerCase(), avatarUrl: defaultSproutAvatar(id) });
    },

    async signInWithProvider() {
      await wait(700);
      return demoSession();
    },

    async requestPasswordReset() {
      await wait(600);
    },

    async getMe() {
      await wait(150);
      return { ...DEMO_USER };
    },

    async updateProfile(patch) {
      await wait(400);
      if (patch.name !== undefined) DEMO_USER.name = patch.name.trim();
      if (patch.avatarUrl !== undefined) DEMO_USER.avatarUrl = patch.avatarUrl;
      return { ...DEMO_USER };
    },

    async uploadAvatar(base64, mimeType) {
      await wait(300);
      DEMO_USER.avatarUrl = `data:${mimeType};base64,${base64}`;
      return { ...DEMO_USER };
    },

    async changePassword() {
      await wait(400);
      return demoSession();
    },

    async signOut() {
      simulator?.stop();
      simulator = null;
      db = null;
    },

    setSession() {},

    onSessionChange() {
      return () => {};
    },

    serverInfo: () => ({ kind: 'demo', label: 'Demo data (offline)' }),

    async getSnapshot() {
      await wait(500);
      return clone(getDb());
    },

    subscribe(listener) {
      listeners.add(listener);
      if (!simulator) {
        simulator = new DeviceSimulator(getDb(), env.simulationTickMs, emit);
        simulator.start();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          simulator?.stop();
          simulator = null;
        }
      };
    },

    async updateZoneThreshold(zoneId, threshold) {
      await wait(450);
      requireOnline();
      const data = getDb();
      const zone = data.zones.find((item) => item.id === zoneId);
      if (!zone) throw new ApiError('Zone not found.', 404);

      const updated: Zone = {
        ...zone,
        baseThreshold: threshold,
        effectiveThreshold: computeEffectiveThreshold(threshold, zone.temperature, data.settings.dynamicThreshold),
      };
      data.zones = data.zones.map((item) => (item.id === zoneId ? updated : item));
      return clone(updated);
    },

    async createZone(input) {
      await wait(600);
      requireOnline();
      const data = getDb();
      const now = new Date().toISOString();
      const number = data.zones.length + 1;
      const temperature = 26 + Math.round(Math.random() * 30) / 10;
      const zone: Zone = {
        id: `zone-${Date.now()}`,
        label: `Zone ${number}`,
        name: input.name,
        plant: input.plant,
        image: input.image,
        sensorChannel: input.sensorChannel,
        moisture: 58 + Math.round(Math.random() * 10),
        temperature,
        ph: Math.round((6.1 + Math.random() * 0.7) * 100) / 100,
        nitrogen: Math.round(38 + Math.random() * 16),
        phosphorus: Math.round(26 + Math.random() * 12),
        potassium: Math.round(105 + Math.random() * 35),
        lastReadingAt: now,
        baseThreshold: input.baseThreshold,
        effectiveThreshold: computeEffectiveThreshold(input.baseThreshold, temperature, data.settings.dynamicThreshold),
        pump: { state: 'idle', since: null },
        lastWateredAt: null,
        waterUsedTodayL: 0,
        flowRateLpm: 0,
      };
      data.zones = [...data.zones, zone];
      data.trends = { ...data.trends, [zone.id]: [{ timestamp: now, moisture: zone.moisture }] };
      simulator?.registerZone(zone);
      return clone(zone);
    },

    async updateZone(zoneId, input) {
      await wait(450);
      const data = getDb();
      const zone = data.zones.find((item) => item.id === zoneId);
      if (!zone) throw new ApiError('Zone not found.', 404);
      if (
        input.sensorChannel !== undefined &&
        data.zones.some((item) => item.id !== zoneId && item.sensorChannel === input.sensorChannel)
      ) {
        throw new ApiError('That sensor channel is already used by another zone.', 409);
      }
      const nextBase = input.baseThreshold ?? zone.baseThreshold;
      const updated: Zone = {
        ...zone,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.plant !== undefined ? { plant: input.plant } : {}),
        ...(input.image !== undefined ? { image: input.image } : {}),
        ...(input.sensorChannel !== undefined ? { sensorChannel: input.sensorChannel } : {}),
        baseThreshold: nextBase,
        effectiveThreshold: computeEffectiveThreshold(nextBase, zone.temperature, data.settings.dynamicThreshold),
      };
      data.zones = data.zones.map((item) => (item.id === zoneId ? updated : item));
      return clone(updated);
    },

    async deleteZone(zoneId) {
      await wait(350);
      const data = getDb();
      if (!data.zones.some((item) => item.id === zoneId)) throw new ApiError('Zone not found.', 404);
      data.zones = data.zones.filter((item) => item.id !== zoneId);
    },

    async reorderZones(zoneIds) {
      await wait(250);
      const data = getDb();
      const byId = new Map(data.zones.map((item) => [item.id, item]));
      const ordered: Zone[] = [];
      const seen = new Set<string>();
      for (const id of zoneIds) {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          seen.add(id);
          ordered.push(found);
        }
      }
      for (const zone of data.zones) {
        if (!seen.has(zone.id)) ordered.push(zone);
      }
      data.zones = ordered.map((zone, index) => ({ ...zone, label: `Zone ${index + 1}` }));
      return clone(data.zones);
    },

    async uploadZonePhoto(base64, mimeType) {
      await wait(250);
      return `data:${mimeType};base64,${base64}`;
    },

    async updateSettings(patch) {
      await wait(300);
      const data = getDb();
      const next = { ...data.settings, ...patch };
      if (patch.irrigationMode === 'auto' && patch.manualPumpOn === undefined) {
        next.manualPumpOn = false;
      }
      data.settings = next;
      return clone(data.settings);
    },

    async markNotificationsRead(ids) {
      const data = getDb();
      data.notifications = data.notifications.map((item) =>
        !ids || ids.includes(item.id) ? { ...item, read: true } : item,
      );
    },

    demo: {
      setDeviceOnline(online) {
        simulator?.setOnline(online);
      },
    },

    admin: {
      async getOverview() {
        await wait(250);
        const data = getDb();
        const totalWater = Math.round(data.history.reduce((sum, item) => sum + item.waterUsedL, 0) * 100) / 100;
        return {
          health: {
            supabase: 'ok',
            runtime: 'local',
            version: '1.0.0',
            checkedAt: new Date().toISOString(),
          },
          counts: {
            users: 2,
            unconfirmedUsers: 1,
            devices: 1,
            devicesOnline: data.system.online ? 1 : 0,
            devicesSimulated: data.system.simulated ? 1 : 0,
            zones: data.zones.length,
            pumpsRunning: data.zones.filter((z) => z.pump.state === 'running').length,
            sensorReadings: data.zones.length * 48,
            wateringEvents: data.history.length,
            notifications: data.notifications.length,
            unreadNotifications: data.notifications.filter((n) => !n.read).length,
          },
          totalWaterUsedL: totalWater,
          recentWatering: clone(data.history.slice(0, 10)),
          recentAlerts: clone(data.notifications.slice(0, 10)),
        };
      },

      async listUsers() {
        await wait(250);
        const data = getDb();
        const users: AdminUserSummary[] = [
          {
            id: ADMIN_DEMO_USER.id,
            name: ADMIN_DEMO_USER.name,
            email: ADMIN_DEMO_USER.email,
            avatarUrl: ADMIN_DEMO_USER.avatarUrl,
            role: 'admin',
            emailConfirmed: true,
            createdAt: new Date(Date.now() - 86_400_000 * 30).toISOString(),
            lastSignInAt: new Date().toISOString(),
            device: null,
            zoneCount: 0,
            wateringCount: 0,
          },
          {
            id: DEMO_USER.id,
            name: DEMO_USER.name,
            email: DEMO_USER.email,
            avatarUrl: DEMO_USER.avatarUrl,
            role: 'user',
            emailConfirmed: true,
            createdAt: new Date(Date.now() - 86_400_000 * 14).toISOString(),
            lastSignInAt: new Date().toISOString(),
            device: {
              id: 'device-demo',
              name: data.system.deviceName,
              online: data.system.online,
              simulated: data.system.simulated,
              demoOffline: !data.system.online,
              firmwareVersion: data.system.firmwareVersion,
              lastSeenAt: data.system.lastSyncAt,
            },
            zoneCount: data.zones.length,
            wateringCount: data.history.length,
          },
          {
            id: 'user-guest',
            name: 'Guest Gardener',
            email: 'guest@moistrak.app',
            avatarUrl: defaultSproutAvatar('user-guest'),
            role: 'user',
            emailConfirmed: false,
            createdAt: new Date(Date.now() - 86_400_000 * 3).toISOString(),
            lastSignInAt: null,
            device: null,
            zoneCount: 0,
            wateringCount: 0,
          },
        ];
        return users;
      },

      async recoverUser(_userId, input) {
        await wait(300);
        return {
          ok: true,
          message:
            input.mode === 'email'
              ? 'Demo mode: password reset email simulated.'
              : 'Demo mode: temporary password updated.',
        };
      },

      async confirmUserEmail() {
        await wait(250);
        return { ok: true, message: 'Demo mode: account email confirmed.' };
      },

      async getTablePage(table: AdminTableName, limit = 25, offset = 0) {
        await wait(200);
        const data = getDb();
        const rowsByTable: Record<AdminTableName, Record<string, unknown>[]> = {
          profiles: [{ id: DEMO_USER.id, name: DEMO_USER.name, avatar_url: DEMO_USER.avatarUrl }],
          devices: [
            {
              id: 'device-demo',
              name: data.system.deviceName,
              online: data.system.online,
              simulated: data.system.simulated,
              firmware_version: data.system.firmwareVersion,
            },
          ],
          zones: data.zones.map((z) => ({
            id: z.id,
            name: z.name,
            plant: z.plant,
            moisture: z.moisture,
            temperature: z.temperature,
            ph: z.ph,
            pump_state: z.pump.state,
          })),
          sensor_readings: data.zones.map((z, idx) => ({
            id: idx + 1,
            zone_id: z.id,
            moisture: z.moisture,
            temperature: z.temperature,
            ph: z.ph,
            recorded_at: z.lastReadingAt,
          })),
          watering_events: data.history.map((e) => ({
            id: e.id,
            record_no: e.recordNo,
            zone_name: e.zoneName,
            water_used_l: e.waterUsedL,
            duration_sec: e.durationSec,
            ended_at: e.endedAt,
          })),
          notifications: data.notifications.map((n) => ({
            id: n.id,
            kind: n.kind,
            title: n.title,
            read: n.read,
            created_at: n.createdAt,
          })),
          user_settings: [
            {
              user_id: DEMO_USER.id,
              irrigation_mode: data.settings.irrigationMode,
              dynamic_threshold: data.settings.dynamicThreshold,
              default_threshold: data.settings.defaultThreshold,
            },
          ],
        };
        const all = rowsByTable[table] ?? [];
        return {
          table,
          total: all.length,
          limit,
          offset,
          rows: all.slice(offset, offset + limit),
        };
      },

      async updateDevice(_deviceId, patch) {
        await wait(250);
        if (patch.demoOffline !== undefined) simulator?.setOnline(!patch.demoOffline);
      },

      async runCleanup() {
        await wait(300);
        return {
          deletedReadings: 0,
          deletedNotifications: 0,
          deletedWateringEvents: 0,
          ranAt: new Date().toISOString(),
        };
      },

      async clearNotifications(readOnly = true) {
        await wait(250);
        const data = getDb();
        const before = data.notifications.length;
        data.notifications = readOnly ? data.notifications.filter((n) => !n.read) : [];
        return { deletedCount: before - data.notifications.length };
      },
    },
  };
}
