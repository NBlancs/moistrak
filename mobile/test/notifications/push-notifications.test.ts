import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(async () => undefined),
  getPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: vi.fn(async () => 'id-1'),
  addNotificationResponseReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
}));

import { getNotificationRoute, shouldDeliverPush } from '@/services/push-notifications';
import type { AppNotification, AppSettings } from '@/types/domain';

const SETTINGS: AppSettings = {
  dynamicThreshold: true,
  defaultThreshold: 40,
  irrigationMode: 'auto',
  manualPumpOn: false,
  notifications: {
    irrigation: true,
    lowMoisture: false,
    highTemperature: true,
    connectivity: true,
  },
};

function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'notif-1',
    kind: 'irrigation_started',
    title: 'Watering started',
    message: 'Mango Pot pump turned on.',
    createdAt: '2026-12-16T08:00:00.000Z',
    read: false,
    ...overrides,
  };
}

describe('push notification helpers', () => {
  it('delivers unread notifications that match enabled user preferences', () => {
    const delivered = new Set<string>();
    expect(shouldDeliverPush(makeNotification({ kind: 'irrigation_started' }), SETTINGS, delivered)).toBe(true);
    expect(shouldDeliverPush(makeNotification({ kind: 'high_temperature' }), SETTINGS, delivered)).toBe(true);
    expect(shouldDeliverPush(makeNotification({ kind: 'threshold_updated' }), SETTINGS, delivered)).toBe(true);
  });

  it('skips already read, duplicate, or muted notifications', () => {
    const delivered = new Set<string>(['notif-seen']);

    expect(shouldDeliverPush(makeNotification({ read: true }), SETTINGS, delivered)).toBe(false);
    expect(shouldDeliverPush(makeNotification({ id: 'notif-seen' }), SETTINGS, delivered)).toBe(false);
    expect(shouldDeliverPush(makeNotification({ kind: 'low_moisture' }), SETTINGS, delivered)).toBe(false);
  });

  it('resolves deep-link routes to zone detail when zoneId is present or /notifications otherwise', () => {
    expect(getNotificationRoute({ zoneId: 'zone-42' })).toEqual({
      pathname: '/zones/[id]',
      params: { id: 'zone-42' },
    });
    expect(getNotificationRoute({ zoneId: '   ' })).toBe('/notifications');
    expect(getNotificationRoute(undefined)).toBe('/notifications');
  });
});
