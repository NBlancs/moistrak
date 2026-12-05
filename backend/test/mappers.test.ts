import { describe, expect, it } from 'vitest';

import { buildTrends, toNotification, toSettingsPatch, toSystemStatus, toZone } from '../src/services/mappers.ts';
import { deviceRow, notificationRow, NOW, zoneRow } from './fixtures.ts';

describe('toZone', () => {
  it('maps a row to the app contract with millisecond ISO timestamps', () => {
    const zone = toZone(zoneRow({ pump_state: 'running', pump_since: '2026-09-24T06:28:00.5+00:00' }));
    expect(zone).toMatchObject({
      label: 'Zone 1',
      sensorChannel: 1,
      moisture: 52.3,
      temperature: 27.4,
      ph: 6.3,
      nitrogen: 48,
      phosphorus: 32,
      potassium: 135,
      lastReadingAt: '2026-09-24T06:29:58.123Z',
      pump: { state: 'running', since: '2026-09-24T06:28:00.500Z' },
      waterUsedTodayL: 5.4,
    });
  });

  it('preserves custom photo URLs and falls back when empty', () => {
    const custom = toZone(zoneRow({ image: 'https://example.supabase.co/storage/v1/object/public/plant-photos/a.jpg' }));
    expect(custom.image).toBe('https://example.supabase.co/storage/v1/object/public/plant-photos/a.jpg');
    const zone = toZone(zoneRow({ label: null, position: 4, image: '' }));
    expect(zone.label).toBe('Zone 4');
    expect(zone.image).toBe('seedlings');
  });

  it('preserves zero NPK and acidic pH readings without falling back to defaults', () => {
    const zone = toZone(zoneRow({ moisture: 0, temperature: 31.8, ph: 3.26, nitrogen: 0, phosphorus: 0, potassium: 0 }));
    expect(zone).toMatchObject({
      moisture: 0,
      temperature: 31.8,
      ph: 3.26,
      nitrogen: 0,
      phosphorus: 0,
      potassium: 0,
    });
  });
});

describe('buildTrends', () => {
  const zone = toZone(zoneRow({ moisture: 47.2 }));
  const hour = (h: number) => new Date(Math.floor(NOW / 3_600_000) * 3_600_000 - h * 3_600_000).toISOString();

  it('shows the live reading in the current hour bucket', () => {
    const rows = [0, 1, 2].map((h) => ({ zone_id: zone.id, bucket: hour(h), moisture: 60 - h }));
    const trend = buildTrends(rows, [zone], NOW)[zone.id];
    expect(trend.map((point) => point.moisture)).toEqual([58, 59, 47.2]);
  });

  it('appends the live reading when the current hour has no logged reading yet, keeping 6 points', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((h) => ({ zone_id: zone.id, bucket: hour(h), moisture: 50 }));
    const trend = buildTrends(rows, [zone], NOW)[zone.id];
    expect(trend).toHaveLength(6);
    expect(trend.at(-1)).toEqual({ timestamp: zone.lastReadingAt, moisture: 47.2 });
  });
});

describe('toSystemStatus', () => {
  it('derives component states from connectivity and pumps', () => {
    const running = [{ pump: { state: 'running' as const, since: null } }];
    expect(toSystemStatus(deviceRow(), running, NOW, 20_000).components).toEqual({
      controller: 'active',
      dataLogging: 'connected',
      relay: 'active',
    });
    const offline = toSystemStatus(deviceRow({ online: false, simulated: false }), [], NOW, 20_000);
    expect(offline).toMatchObject({ online: false, simulated: false, components: { controller: 'offline', relay: 'standby' } });
  });
});

describe('toNotification / toSettingsPatch', () => {
  it('omits zoneId when the notification is not about a zone', () => {
    expect('zoneId' in toNotification(notificationRow(1))).toBe(false);
  });

  it('only maps the settings that were sent', () => {
    expect(toSettingsPatch({ notifications: { lowMoisture: false } })).toEqual({ notify_low_moisture: false });
    expect(toSettingsPatch({ dynamicThreshold: true, defaultThreshold: 45 })).toEqual({
      dynamic_threshold: true,
      default_threshold: 45,
    });
    expect(toSettingsPatch({ irrigationMode: 'manual', manualPumpOn: true })).toEqual({
      irrigation_mode: 'manual',
      manual_pump_on: true,
    });
    expect(toSettingsPatch({ irrigationMode: 'auto' })).toEqual({
      irrigation_mode: 'auto',
      manual_pump_on: false,
    });
  });
});
