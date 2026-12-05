import type {
  AppNotification,
  AppSettings,
  NotificationKind,
  PumpState,
  SystemStatus,
  TrendPoint,
  UpdateZoneInput,
  WateringEvent,
  Zone,
  ZoneImage,
} from '../contract.ts';
import type { Database, Tables } from '../database.types.ts';

/** Row shapes as PostgREST returns them for the column lists below. */
export type ZoneRow = Pick<
  Tables<'zones'>,
  | 'id'
  | 'label'
  | 'position'
  | 'name'
  | 'plant'
  | 'image'
  | 'sensor_channel'
  | 'moisture'
  | 'temperature'
  | 'ph'
  | 'nitrogen'
  | 'phosphorus'
  | 'potassium'
  | 'last_reading_at'
  | 'base_threshold'
  | 'effective_threshold'
  | 'pump_state'
  | 'pump_since'
  | 'last_watered_at'
  | 'water_used_today_l'
  | 'flow_rate_lpm'
  | 'updated_at'
>;
export type DeviceRow = Pick<
  Tables<'devices'>,
  | 'id'
  | 'name'
  | 'online'
  | 'last_seen_at'
  | 'updated_at'
  | 'wifi_ssid'
  | 'wifi_rssi'
  | 'ip_address'
  | 'firmware_version'
  | 'demo_offline'
  | 'simulated'
  | 'live_channels'
>;
export type WateringEventRow = Pick<
  Tables<'watering_events'>,
  | 'id'
  | 'record_no'
  | 'zone_id'
  | 'zone_name'
  | 'started_at'
  | 'ended_at'
  | 'duration_sec'
  | 'water_used_l'
  | 'moisture_before'
  | 'moisture_after'
>;
export type NotificationRow = Pick<Tables<'notifications'>, 'id' | 'kind' | 'title' | 'message' | 'zone_id' | 'created_at' | 'read_at'>;
export type SettingsRow = Pick<
  Tables<'user_settings'>,
  | 'dynamic_threshold'
  | 'default_threshold'
  | 'irrigation_mode'
  | 'manual_pump_on'
  | 'notify_irrigation'
  | 'notify_low_moisture'
  | 'notify_high_temperature'
  | 'notify_connectivity'
>;
export type TrendRow = Tables<'zone_trends'>;

const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  'irrigation_started',
  'irrigation_completed',
  'low_moisture',
  'high_temperature',
  'device_offline',
  'device_online',
  'threshold_updated',
];

export const ZONE_COLUMNS =
  'id, label, position, name, plant, image, sensor_channel, moisture, temperature, ph, nitrogen, phosphorus, potassium, last_reading_at, base_threshold, effective_threshold, pump_state, pump_since, last_watered_at, water_used_today_l, flow_rate_lpm, updated_at';
export const DEVICE_COLUMNS =
  'id, name, online, last_seen_at, updated_at, wifi_ssid, wifi_rssi, ip_address, firmware_version, demo_offline, simulated, live_channels';
export const EVENT_COLUMNS =
  'id, record_no, zone_id, zone_name, started_at, ended_at, duration_sec, water_used_l, moisture_before, moisture_after';
export const NOTIFICATION_COLUMNS = 'id, kind, title, message, zone_id, created_at, read_at';
export const SETTINGS_COLUMNS =
  'dynamic_threshold, default_threshold, irrigation_mode, manual_pump_on, notify_irrigation, notify_low_moisture, notify_high_temperature, notify_connectivity';

const HOUR_MS = 60 * 60 * 1000;
const TREND_POINTS = 6;

/** Postgres timestamps carry microseconds; normalise to `…sss Z`, which every JS engine parses. */
export function iso(value: string): string;
export function iso(value: string | null): string | null;
export function iso(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

const num = (value: number | string) => Number(value);

export function toZone(row: ZoneRow): Zone {
  return {
    id: row.id,
    label: row.label ?? `Zone ${row.position}`,
    name: row.name,
    plant: row.plant,
    image: (row.image || 'seedlings') as ZoneImage,
    sensorChannel: row.sensor_channel,
    moisture: num(row.moisture),
    temperature: num(row.temperature),
    ph: num(row.ph),
    nitrogen: num(row.nitrogen),
    phosphorus: num(row.phosphorus),
    potassium: num(row.potassium),
    lastReadingAt: iso(row.last_reading_at),
    baseThreshold: row.base_threshold,
    effectiveThreshold: row.effective_threshold,
    pump: { state: row.pump_state === 'running' ? 'running' : ('idle' satisfies PumpState), since: iso(row.pump_since) },
    lastWateredAt: iso(row.last_watered_at),
    waterUsedTodayL: num(row.water_used_today_l),
    flowRateLpm: num(row.flow_rate_lpm ?? 0),
  };
}

export function toWateringEvent(row: WateringEventRow): WateringEvent {
  return {
    id: String(row.id),
    recordNo: row.record_no,
    zoneId: row.zone_id,
    zoneName: row.zone_name,
    startedAt: iso(row.started_at),
    endedAt: iso(row.ended_at),
    durationSec: row.duration_sec,
    waterUsedL: num(row.water_used_l),
    moistureBefore: row.moisture_before,
    moistureAfter: row.moisture_after,
  };
}

export function isNotificationKind(kind: string): kind is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(kind);
}

/** Callers filter unknown kinds first (see isNotificationKind). */
export function toNotification(row: NotificationRow & { kind: NotificationKind }): AppNotification {
  return {
    id: String(row.id),
    kind: row.kind,
    title: row.title,
    message: row.message,
    ...(row.zone_id ? { zoneId: row.zone_id } : {}),
    createdAt: iso(row.created_at),
    read: row.read_at !== null,
  };
}

export function toSettings(row: SettingsRow): AppSettings {
  return {
    dynamicThreshold: row.dynamic_threshold,
    defaultThreshold: row.default_threshold,
    irrigationMode: row.irrigation_mode === 'manual' ? 'manual' : 'auto',
    manualPumpOn: Boolean(row.manual_pump_on),
    notifications: {
      irrigation: row.notify_irrigation,
      lowMoisture: row.notify_low_moisture,
      highTemperature: row.notify_high_temperature,
      connectivity: row.notify_connectivity,
    },
  };
}

/** What PATCH /settings accepts: any subset, including individual notification switches. */
export type SettingsPatch = Partial<Omit<AppSettings, 'notifications'>> & {
  notifications?: Partial<AppSettings['notifications']>;
};

/** Maps the app's partial settings patch onto column names. */
export function toSettingsPatch(patch: SettingsPatch): Partial<SettingsRow> {
  const row: Partial<SettingsRow> = {};
  if (patch.dynamicThreshold !== undefined) row.dynamic_threshold = patch.dynamicThreshold;
  if (patch.defaultThreshold !== undefined) row.default_threshold = patch.defaultThreshold;
  if (patch.irrigationMode !== undefined) {
    row.irrigation_mode = patch.irrigationMode;
    if (patch.irrigationMode === 'auto' && patch.manualPumpOn === undefined) {
      row.manual_pump_on = false;
    }
  }
  if (patch.manualPumpOn !== undefined) row.manual_pump_on = patch.manualPumpOn;
  const n = patch.notifications;
  if (n?.irrigation !== undefined) row.notify_irrigation = n.irrigation;
  if (n?.lowMoisture !== undefined) row.notify_low_moisture = n.lowMoisture;
  if (n?.highTemperature !== undefined) row.notify_high_temperature = n.highTemperature;
  if (n?.connectivity !== undefined) row.notify_connectivity = n.connectivity;
  return row;
}

/** Warm soil dries faster, so water earlier (+5% at 30 °C, +10% at 35 °C). */
export function computeEffectiveThreshold(baseThreshold: number, temperature: number, dynamic: boolean): number {
  if (!dynamic) return baseThreshold;
  const bonus = temperature >= 35 ? 10 : temperature >= 30 ? 5 : 0;
  return Math.min(90, baseThreshold + bonus);
}

/** A device counts as online only while it keeps reporting (and the demo Wi-Fi switch is off). */
export function isDeviceOnline(device: DeviceRow, now: number, staleMs: number): boolean {
  if (!device.online || device.demo_offline || !device.last_seen_at) return false;
  return now - Date.parse(device.last_seen_at) <= staleMs;
}

export function toZonePatch(input: UpdateZoneInput): Database['public']['Tables']['zones']['Update'] {
  const patch: Database['public']['Tables']['zones']['Update'] = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.plant !== undefined) patch.plant = input.plant;
  if (input.image !== undefined) patch.image = input.image;
  if (input.sensorChannel !== undefined) patch.sensor_channel = input.sensorChannel;
  if (input.baseThreshold !== undefined) patch.base_threshold = input.baseThreshold;
  return patch;
}

export function toSystemStatus(device: DeviceRow, zones: Pick<Zone, 'pump'>[], now: number, staleMs: number): SystemStatus {
  const online = isDeviceOnline(device, now, staleMs);
  return {
    online,
    simulated: device.simulated,
    deviceName: device.name,
    liveChannels: device.live_channels ?? [],
    lastSyncAt: iso(device.last_seen_at ?? device.updated_at),
    wifi: { ssid: device.wifi_ssid ?? 'Unknown network', rssi: device.wifi_rssi ?? -90 },
    ipAddress: typeof device.ip_address === 'string' ? device.ip_address : '—',
    firmwareVersion: device.firmware_version,
    components: {
      controller: online ? 'active' : 'offline',
      dataLogging: online ? 'connected' : 'offline',
      relay: zones.some((zone) => zone.pump.state === 'running') ? 'active' : 'standby',
    },
  };
}

/**
 * Hourly trend per zone (oldest → now). The newest point always shows the live reading,
 * matching how the app keeps extending the chart from live `zone` events.
 */
export function buildTrends(rows: TrendRow[], zones: Zone[], now: number): Record<string, TrendPoint[]> {
  const currentHour = Math.floor(now / HOUR_MS) * HOUR_MS;
  const trends: Record<string, TrendPoint[]> = {};

  for (const zone of zones) {
    const points = rows
      .filter((row): row is { zone_id: string; bucket: string; moisture: number } =>
        row.zone_id === zone.id && row.bucket !== null && row.moisture !== null,
      )
      .map((row) => ({ timestamp: iso(row.bucket), moisture: num(row.moisture) }))
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    const last = points[points.length - 1];
    if (last && Date.parse(last.timestamp) >= currentHour) {
      last.moisture = zone.moisture;
    } else {
      points.push({ timestamp: zone.lastReadingAt, moisture: zone.moisture });
    }
    trends[zone.id] = points.slice(-TREND_POINTS);
  }
  return trends;
}
