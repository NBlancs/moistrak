import { env } from '@/config/env';
import type { AuthSession, LiveEvent, MonitoringSnapshot, Zone } from '@/types/domain';

import { ApiError, type MoistrakApi } from '../api';
import { createDemoSnapshot, DEMO_USER } from './demo-data';
import { computeEffectiveThreshold } from './device-logic';
import { DeviceSimulator } from './device-simulator';
import { defaultSproutAvatar } from '@/utils/avatar';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function demoSession(overrides: Partial<AuthSession['user']> = {}): AuthSession {
  return { user: { ...DEMO_USER, ...overrides }, token: 'demo-token' };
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
  };
}
