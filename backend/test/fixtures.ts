import type { LiveState } from '../src/services/garden.ts';
import type { DeviceRow, NotificationRow, WateringEventRow, ZoneRow } from '../src/services/mappers.ts';

export const NOW = Date.parse('2026-09-24T06:30:00.000Z');

export function zoneRow(overrides: Partial<ZoneRow> = {}): ZoneRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    label: 'Zone 1',
    position: 1,
    name: 'Mango Pot',
    plant: 'Mango',
    image: 'mango',
    sensor_channel: 1,
    moisture: 52.3,
    temperature: 27.4,
    ph: 6.3,
    nitrogen: 48,
    phosphorus: 32,
    potassium: 135,
    last_reading_at: '2026-09-24T06:29:58.123456+00:00',
    base_threshold: 40,
    effective_threshold: 40,
    pump_state: 'idle',
    pump_since: null,
    last_watered_at: '2026-09-24T02:00:00+00:00',
    water_used_today_l: 5.4,
    flow_rate_lpm: 0,
    updated_at: '2026-09-24T06:29:58.123456+00:00',
    ...overrides,
  };
}

export function deviceRow(overrides: Partial<DeviceRow> = {}): DeviceRow {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'ESP32 Controller',
    online: true,
    last_seen_at: new Date(NOW - 2000).toISOString(),
    updated_at: new Date(NOW - 2000).toISOString(),
    wifi_ssid: 'Garden-WiFi',
    wifi_rssi: -58,
    ip_address: '192.168.1.50',
    firmware_version: 'v1.0.3',
    demo_offline: false,
    simulated: true,
    live_channels: [4],
    ...overrides,
  };
}

export function eventRow(id: number, endedAt = new Date(NOW - 60 * 60 * 1000).toISOString()): WateringEventRow {
  return {
    id,
    record_no: id,
    zone_id: '11111111-1111-4111-8111-111111111111',
    zone_name: 'Mango Pot',
    started_at: new Date(Date.parse(endedAt) - 180_000).toISOString(),
    ended_at: endedAt,
    duration_sec: 180,
    water_used_l: 0.9,
    moisture_before: 40,
    moisture_after: 58,
  };
}

export function notificationRow(
  id: number,
  createdAt = new Date(NOW - 60 * 60 * 1000).toISOString(),
): NotificationRow & { kind: 'irrigation_completed' } {
  return {
    id,
    kind: 'irrigation_completed',
    title: 'Irrigation completed — Mango Pot',
    message: 'Watered for 3 min (0.9 L). Soil moisture is back to 58%.',
    zone_id: null,
    created_at: createdAt,
    read_at: null,
  };
}

export function liveState(overrides: Partial<LiveState> = {}): LiveState {
  return { zones: [zoneRow()], device: deviceRow(), events: [], notifications: [], ...overrides };
}
