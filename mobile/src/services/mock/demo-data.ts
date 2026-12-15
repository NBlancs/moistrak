import type {
  AppNotification,
  MonitoringSnapshot,
  TrendPoint,
  User,
  WateringEvent,
  Zone,
  ZoneId,
} from '@/types/domain';

import { PUMP_FLOW_L_PER_MIN } from './device-logic';
import { defaultSproutAvatar } from '@/utils/avatar';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const DEMO_USER: User = {
  id: 'user-demo',
  name: 'Demo Gardener',
  email: 'demo@moistrak.app',
  avatarUrl: defaultSproutAvatar('user-demo'),
  role: 'user',
};

export const ADMIN_DEMO_USER: User = {
  id: 'user-admin',
  name: 'MOISTRAK Admin',
  email: 'admin@moistrak.app',
  avatarUrl: defaultSproutAvatar('user-admin'),
  role: 'admin',
};

type ZoneSeed = Omit<Zone, 'lastReadingAt' | 'pump' | 'lastWateredAt' | 'waterUsedTodayL' | 'flowRateLpm'> & {
  pumpRunningForMs: number | null;
  /** Hourly moisture for the last 6 h, oldest first (last value = current reading). */
  trend: number[];
};

const ZONE_SEEDS: ZoneSeed[] = [
  {
    id: 'zone-1',
    label: 'Zone 1',
    name: 'Mango Pot',
    plant: 'Mango',
    image: 'mango',
    sensorChannel: 1,
    moisture: 62,
    temperature: 27.4,
    ph: 6.3,
    nitrogen: 48,
    phosphorus: 32,
    potassium: 135,
    baseThreshold: 40,
    effectiveThreshold: 40,
    pumpRunningForMs: null,
    trend: [44, 71, 68, 66, 64, 62],
  },
  {
    id: 'zone-2',
    label: 'Zone 2',
    name: 'Lemon Pot',
    plant: 'Lemon',
    image: 'lemon',
    sensorChannel: 2,
    moisture: 55,
    temperature: 28.1,
    ph: 6.1,
    nitrogen: 52,
    phosphorus: 28,
    potassium: 125,
    baseThreshold: 35,
    effectiveThreshold: 35,
    pumpRunningForMs: null,
    trend: [52, 49, 61, 59, 57, 55],
  },
  {
    id: 'zone-3',
    label: 'Zone 3',
    name: 'Lychee Pot',
    plant: 'Lychee',
    image: 'seedlings',
    sensorChannel: 3,
    moisture: 31,
    temperature: 31.2,
    ph: 6.5,
    nitrogen: 42,
    phosphorus: 34,
    potassium: 115,
    baseThreshold: 40,
    effectiveThreshold: 45, // +5% heat adjustment (≥30 °C)
    pumpRunningForMs: 40_000,
    trend: [58, 52, 46, 41, 36, 31],
  },
];

/**
 * [zone, hours ago it ended, duration in minutes, moisture before → after], newest first.
 * Durations add up to 78 min → 78 L. The newest three match the zones' trend charts.
 */
const HISTORY_SEEDS: [ZoneId, number, number, number?, number?][] = [
  ['zone-2', 4, 4, 49, 61],
  ['zone-1', 6, 6, 44, 71],
  ['zone-3', 9, 5, 43, 60],
  ['zone-2', 28, 7],
  ['zone-3', 33, 4],
  ['zone-1', 50, 5],
  ['zone-3', 58, 6],
  ['zone-2', 76, 3],
  ['zone-3', 84, 5],
  ['zone-1', 100, 6],
  ['zone-3', 110, 5],
  ['zone-2', 130, 4],
  ['zone-1', 150, 7],
  ['zone-3', 170, 6],
  ['zone-2', 190, 5],
];

function iso(ms: number) {
  return new Date(ms).toISOString();
}

function startOfToday(now: number) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Builds a fresh, internally consistent data set relative to `now`. */
export function createDemoSnapshot(now: number = Date.now()): MonitoringSnapshot {
  const zoneName = (id: ZoneId) => ZONE_SEEDS.find((zone) => zone.id === id)?.name ?? id;

  const history: WateringEvent[] = HISTORY_SEEDS.map(([zoneId, hoursAgo, minutes, before, after], index) => {
    const start = Math.floor((now - hoursAgo * HOUR - minutes * MINUTE) / MINUTE) * MINUTE;
    const moistureBefore = before ?? 36 + (index % 5);
    return {
      id: `evt-${HISTORY_SEEDS.length - index}`,
      recordNo: HISTORY_SEEDS.length - index,
      zoneId,
      zoneName: zoneName(zoneId),
      startedAt: iso(start),
      endedAt: iso(start + minutes * MINUTE),
      durationSec: minutes * 60,
      waterUsedL: minutes * PUMP_FLOW_L_PER_MIN,
      moistureBefore,
      moistureAfter: after ?? moistureBefore + 18 + (index % 4) * 3,
    };
  });

  const todayStart = startOfToday(now);

  const zones: Zone[] = ZONE_SEEDS.map(({ pumpRunningForMs, trend: _trend, ...seed }) => {
    const zoneEvents = history.filter((event) => event.zoneId === seed.id);
    const lastEvent = zoneEvents[0];
    const waterToday = zoneEvents
      .filter((event) => Date.parse(event.startedAt) >= todayStart)
      .reduce((sum, event) => sum + event.waterUsedL, 0);
    return {
      ...seed,
      lastReadingAt: iso(now - 2_000),
      lastWateredAt: lastEvent?.endedAt ?? null,
      waterUsedTodayL: waterToday,
      flowRateLpm: pumpRunningForMs !== null ? PUMP_FLOW_L_PER_MIN : 0,
      pump:
        pumpRunningForMs !== null
          ? { state: 'running', since: iso(now - pumpRunningForMs) }
          : { state: 'idle', since: lastEvent?.endedAt ?? null },
    };
  });

  const trends: Record<ZoneId, TrendPoint[]> = Object.fromEntries(
    ZONE_SEEDS.map((seed) => [
      seed.id,
      seed.trend.map((moisture, index) => ({
        timestamp: iso(now - (seed.trend.length - 1 - index) * HOUR),
        moisture,
      })),
    ]),
  );

  const notifications: AppNotification[] = [
    {
      id: 'ntf-7',
      kind: 'irrigation_started',
      title: 'Irrigation started — Lychee Pot',
      message: 'Moisture fell to 31%, below the 45% threshold. The pump switched on automatically.',
      zoneId: 'zone-3',
      createdAt: iso(now - 40_000),
      read: false,
    },
    {
      id: 'ntf-6',
      kind: 'irrigation_completed',
      title: 'Irrigation completed — Lemon Pot',
      message: 'Watered for 4 min (4.0 L). Soil moisture is back to 61%.',
      zoneId: 'zone-2',
      createdAt: iso(now - 4 * HOUR),
      read: false,
    },
    {
      id: 'ntf-5',
      kind: 'high_temperature',
      title: 'Warm soil — Lychee Pot',
      message: 'Soil temperature reached 31°C. The threshold was raised by 5% to compensate.',
      zoneId: 'zone-3',
      createdAt: iso(now - 5 * HOUR),
      read: true,
    },
    {
      id: 'ntf-4',
      kind: 'irrigation_completed',
      title: 'Irrigation completed — Mango Pot',
      message: 'Watered for 6 min (6.0 L). Soil moisture is back to 71%.',
      zoneId: 'zone-1',
      createdAt: iso(now - 6 * HOUR),
      read: true,
    },
    {
      id: 'ntf-3',
      kind: 'device_online',
      title: 'ESP32 back online',
      message: 'Connection restored. Readings recorded while offline were synced.',
      createdAt: iso(now - 20 * HOUR),
      read: true,
    },
    {
      id: 'ntf-2',
      kind: 'device_offline',
      title: 'ESP32 offline',
      message: 'Lost Wi-Fi connection. Irrigation continued on the device using its stored thresholds.',
      createdAt: iso(now - 21 * HOUR),
      read: true,
    },
    {
      id: 'ntf-1',
      kind: 'threshold_updated',
      title: 'Threshold updated — Mango Pot',
      message: 'Moisture threshold set to 40%.',
      zoneId: 'zone-1',
      createdAt: iso(now - 48 * HOUR),
      read: true,
    },
  ];

  return {
    zones,
    trends,
    history,
    notifications,
    system: {
      online: true,
      simulated: true,
      deviceName: 'ESP32 Controller',
      liveChannels: [],
      lastSyncAt: iso(now - 2_000),
      wifi: { ssid: 'Garden-WiFi', rssi: -58 },
      ipAddress: '192.168.1.50',
      firmwareVersion: 'v1.0.3',
      components: {
        controller: 'active',
        dataLogging: 'connected',
        relay: zones.some((zone) => zone.pump.state === 'running') ? 'active' : 'standby',
      },
    },
    settings: {
      dynamicThreshold: true,
      defaultThreshold: 40,
      irrigationMode: 'auto',
      manualPumpOn: false,
      notifications: {
        irrigation: true,
        lowMoisture: true,
        highTemperature: true,
        connectivity: true,
      },
    },
  };
}
