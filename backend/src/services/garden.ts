import { Buffer } from 'node:buffer';
import type { PostgrestError } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';

import type { AppSettings, MonitoringSnapshot, NewZoneInput, NotificationKind, UpdateZoneInput, Zone } from '../contract.ts';
import type { Database } from '../database.types.ts';
import { DEVICE_OFFLINE_MESSAGE, fromDatabaseError, HttpError } from '../http/errors.ts';
import type { DeviceSyncInput } from '../http/schemas.ts';
import type { Db } from '../supabase.ts';
import {
  buildTrends,
  computeEffectiveThreshold,
  DEVICE_COLUMNS,
  type DeviceRow,
  EVENT_COLUMNS,
  isDeviceOnline,
  isNotificationKind,
  NOTIFICATION_COLUMNS,
  type NotificationRow,
  SETTINGS_COLUMNS,
  type SettingsPatch,
  type SettingsRow,
  toNotification,
  toSettings,
  toSettingsPatch,
  toSystemStatus,
  toWateringEvent,
  toZone,
  toZonePatch,
  type WateringEventRow,
  ZONE_COLUMNS,
  type ZoneRow,
} from './mappers.ts';

const HISTORY_LIMIT = 200;
const NOTIFICATION_LIMIT = 50;

const DEFAULT_SETTINGS: SettingsRow = {
  dynamic_threshold: true,
  default_threshold: 40,
  irrigation_mode: 'auto',
  manual_pump_on: false,
  notify_irrigation: true,
  notify_low_moisture: true,
  notify_high_temperature: true,
  notify_connectivity: true,
};

type Result<T> = { data: T | null; error: PostgrestError | null };

/** List query → rows (throws on error). */
function rows<T>(result: Result<T[]>): T[] {
  if (result.error) throw fromDatabaseError(result.error);
  return result.data ?? [];
}

/** maybeSingle() → row or null (throws on error). */
function maybe<T>(result: Result<T>): T | null {
  if (result.error) throw fromDatabaseError(result.error);
  return result.data;
}

type KnownNotificationRow = NotificationRow & { kind: NotificationKind };
const knownKind = (row: NotificationRow): row is KnownNotificationRow => isNotificationKind(row.kind);

export type LiveState = {
  zones: ZoneRow[];
  device: DeviceRow | null;
  /** Ascending by id. */
  events: WateringEventRow[];
  /** Ascending by id; unknown kinds already dropped. */
  notifications: KnownNotificationRow[];
};

export function defaultSproutAvatar(seed: string): string {
  return `https://api.dicebear.com/11.x/sprouts/png?seed=${encodeURIComponent(seed || 'moistrak')}`;
}

/**
 * Everything a signed-in user can read or change. `db` must be a client acting as that
 * user (see `Supabase.asUser`), so Postgres RLS scopes every query to their own garden.
 */
export class GardenService {
  private readonly db: Db;
  private readonly userId: string;
  private readonly staleMs: number;
  private readonly now: () => number;

  constructor(db: Db, userId: string, staleMs: number, now: () => number = Date.now) {
    this.db = db;
    this.userId = userId;
    this.staleMs = staleMs;
    this.now = now;
  }

  async getProfile(): Promise<{ name: string; avatarUrl: string | null } | null> {
    const { data } = await this.db.from('profiles').select('name, avatar_url').eq('id', this.userId).maybeSingle();
    if (!data) return null;
    return { name: data.name, avatarUrl: data.avatar_url ?? null };
  }

  async updateProfile(patch: { name?: string; avatarUrl?: string }): Promise<{ name: string; avatarUrl: string | null }> {
    const update: Database['public']['Tables']['profiles']['Update'] = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.avatarUrl !== undefined ? { avatar_url: patch.avatarUrl } : {}),
    };
    const row = maybe<{ name: string; avatar_url: string | null }>(
      await this.db
        .from('profiles')
        .update(update)
        .eq('id', this.userId)
        .select('name, avatar_url')
        .maybeSingle(),
    );
    if (!row) throw new HttpError(404, 'Profile not found.');
    return { name: row.name, avatarUrl: row.avatar_url ?? null };
  }

  async getSnapshot(): Promise<MonitoringSnapshot> {
    const [zoneRows, device, trendRows, eventRows, notificationRows, settingsRow] = await Promise.all([
      this.db.from('zones').select(ZONE_COLUMNS).order('position').then(rows),
      this.getDevice(),
      this.db.from('zone_trends').select('zone_id, bucket, moisture').then(rows),
      this.db
        .from('watering_events')
        .select(EVENT_COLUMNS)
        .order('ended_at', { ascending: false })
        .limit(HISTORY_LIMIT)
        .then(rows),
      this.db
        .from('notifications')
        .select(NOTIFICATION_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(NOTIFICATION_LIMIT)
        .then(rows),
      this.db.from('user_settings').select(SETTINGS_COLUMNS).maybeSingle().then(maybe),
    ]);

    const now = this.now();
    const zones = zoneRows.map(toZone);
    return {
      zones,
      trends: buildTrends(trendRows, zones, now),
      history: eventRows.map(toWateringEvent),
      notifications: notificationRows.filter(knownKind).map(toNotification),
      system: toSystemStatus(device, zones, now, this.staleMs),
      settings: toSettings(settingsRow ?? DEFAULT_SETTINGS),
    };
  }

  async getDevice(): Promise<DeviceRow> {
    const device = maybe(await this.db.from('devices').select(DEVICE_COLUMNS).maybeSingle());
    if (!device) throw new HttpError(404, 'No MOISTRAK controller is linked to this account yet.');
    return device;
  }

  /** Configuration changes travel to the ESP32, so they need it to be reachable. */
  private async requireOnlineDevice(): Promise<DeviceRow> {
    const device = await this.getDevice();
    if (!isDeviceOnline(device, this.now(), this.staleMs)) throw new HttpError(409, DEVICE_OFFLINE_MESSAGE);
    return device;
  }

  async updateThreshold(zoneId: string, threshold: number): Promise<Zone> {
    await this.requireOnlineDevice();
    const row = maybe(
      await this.db
        .from('zones')
        .update({ base_threshold: threshold })
        .eq('id', zoneId)
        .select(ZONE_COLUMNS)
        .maybeSingle(),
    );
    if (!row) throw new HttpError(404, 'Zone not found.');
    return toZone(row);
  }

  async createZone(input: NewZoneInput): Promise<Zone> {
    const MAX_ZONES_PER_USER = 16;
    const { count, error: countError } = await this.db
      .from('zones')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', this.userId);
    if (countError) throw fromDatabaseError(countError);
    if ((count ?? 0) >= MAX_ZONES_PER_USER) {
      throw new HttpError(409, `You can have at most ${MAX_ZONES_PER_USER} zones per account.`);
    }

    const device = await this.getDevice();
    // position, first readings and effective_threshold are filled in by the zones_before_write trigger.
    const insert = {
      device_id: device.id,
      user_id: this.userId,
      name: input.name,
      plant: input.plant,
      image: input.image,
      sensor_channel: input.sensorChannel,
      base_threshold: input.baseThreshold,
    } as Database['public']['Tables']['zones']['Insert'];
    const row = maybe(await this.db.from('zones').insert(insert).select(ZONE_COLUMNS).single());
    if (!row) throw new HttpError(500, 'Could not add the zone.');
    return toZone(row);
  }

  async updateZone(zoneId: string, input: UpdateZoneInput): Promise<Zone> {
    const patch = toZonePatch(input);
    const row = maybe(
      await this.db
        .from('zones')
        .update(patch)
        .eq('id', zoneId)
        .eq('user_id', this.userId)
        .select(ZONE_COLUMNS)
        .maybeSingle(),
    );
    if (!row) throw new HttpError(404, 'Zone not found.');
    return toZone(row);
  }

  async deleteZone(zoneId: string): Promise<void> {
    const row = maybe(
      await this.db
        .from('zones')
        .delete()
        .eq('id', zoneId)
        .eq('user_id', this.userId)
        .select('id')
        .maybeSingle(),
    );
    if (!row) throw new HttpError(404, 'Zone not found.');
  }

  /**
   * Reorders the user's zones safely under the unique (device_id, position) constraint
   * using a two-phase position update scoped strictly to `this.userId`.
   */
  async reorderZones(admin: Db, zoneIds: string[]): Promise<Zone[]> {
    const existing = rows(
      await admin
        .from('zones')
        .select(ZONE_COLUMNS)
        .eq('user_id', this.userId)
        .order('position'),
    );
    if (existing.length === 0) return [];

    const byId = new Map(existing.map((zone) => [zone.id, zone]));
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    for (const id of zoneIds) {
      if (byId.has(id) && !seen.has(id)) {
        seen.add(id);
        orderedIds.push(id);
      }
    }
    for (const zone of existing) {
      if (!seen.has(zone.id)) orderedIds.push(zone.id);
    }

    const unchanged = existing.every((zone, index) => zone.id === orderedIds[index] && zone.position === index + 1);
    if (unchanged) return existing.map(toZone);

    // Phase 1: move to non-conflicting temporary positions (> 0, within smallint).
    for (let index = 0; index < orderedIds.length; index += 1) {
      const { error } = await admin
        .from('zones')
        .update({ position: 1000 + index + 1 })
        .eq('id', orderedIds[index])
        .eq('user_id', this.userId);
      if (error) throw fromDatabaseError(error);
    }

    // Phase 2: assign final sequential positions 1..N (Postgres updates generated `label`).
    for (let index = 0; index < orderedIds.length; index += 1) {
      const { error } = await admin
        .from('zones')
        .update({ position: index + 1 })
        .eq('id', orderedIds[index])
        .eq('user_id', this.userId);
      if (error) throw fromDatabaseError(error);
    }

    const updated = rows(
      await admin
        .from('zones')
        .select(ZONE_COLUMNS)
        .eq('user_id', this.userId)
        .order('position'),
    );
    return updated.map(toZone);
  }

  async uploadZonePhoto(admin: Db, base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): Promise<string> {
    return this.uploadPublicPhoto(admin, this.userId, 20, base64, mimeType);
  }

  async uploadAvatarPhoto(admin: Db, base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): Promise<string> {
    return this.uploadPublicPhoto(admin, `avatars/${this.userId}`, 20, base64, mimeType);
  }

  private async uploadPublicPhoto(
    admin: Db,
    folder: string,
    maxFiles: number,
    base64: string,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  ): Promise<string> {
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
    const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    let binary: string;
    try {
      binary = atob(clean);
    } catch {
      throw new HttpError(400, 'Invalid image encoding.');
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    if (bytes.byteLength === 0 || bytes.byteLength > 3 * 1024 * 1024) {
      throw new HttpError(400, 'Photo must be between 1 byte and 3 MB.');
    }

    const { data: existingPhotos, error: listError } = await admin.storage
      .from('plant-photos')
      .list(folder, { limit: maxFiles + 1 });
    if (listError) {
      console.error('[storage] photo quota check failed:', listError);
      throw new HttpError(500, 'Could not verify photo storage quota.');
    }
    if ((existingPhotos?.length ?? 0) >= maxFiles) {
      throw new HttpError(429, `Photo upload limit reached (${maxFiles} photos per account).`);
    }

    const path = `${folder}/${crypto.randomUUID()}.${extMap[mimeType]}`;
    const body = typeof Blob !== 'undefined' ? new Blob([bytes], { type: mimeType }) : bytes;
    const { error } = await admin.storage.from('plant-photos').upload(path, body, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) {
      console.error('[storage] photo upload failed:', error);
      throw new HttpError(500, 'Could not store the photo.');
    }

    const { data } = admin.storage.from('plant-photos').getPublicUrl(path);
    return data.publicUrl;
  }

  async updateSettings(patch: SettingsPatch): Promise<AppSettings> {
    const columns = toSettingsPatch(patch);
    const row =
      Object.keys(columns).length > 0
        ? maybe(
            await this.db
              .from('user_settings')
              .update(columns)
              .eq('user_id', this.userId)
              .select(SETTINGS_COLUMNS)
              .maybeSingle(),
          )
        : maybe(await this.db.from('user_settings').select(SETTINGS_COLUMNS).eq('user_id', this.userId).maybeSingle());
    return toSettings(row ?? DEFAULT_SETTINGS);
  }

  async markNotificationsRead(ids?: string[]): Promise<void> {
    let query = this.db
      .from('notifications')
      .update({ read_at: new Date(this.now()).toISOString() })
      .is('read_at', null);
    if (ids) {
      const numeric = ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
      if (numeric.length === 0) return;
      query = query.in('id', numeric);
    }
    const { error } = await query;
    if (error) throw fromDatabaseError(error);
  }

  /** Demo switches: toggle simulated Wi-Fi loss or switch between simulated demo data and live ESP32 data. */
  async setDemoDevice(patch: { online?: boolean; simulated?: boolean }, admin: Db | null): Promise<void> {
    if (patch.online !== undefined) {
      const { error } = await this.db.from('devices').update({ demo_offline: !patch.online }).eq('user_id', this.userId);
      if (error) throw fromDatabaseError(error);
    }
    if (patch.simulated !== undefined) {
      if (!admin) throw new HttpError(503, 'Switching data source requires SUPABASE_SECRET_KEY on the server.');
      const { error } = await admin
        .from('devices')
        .update({ simulated: patch.simulated, ...(patch.simulated ? { demo_offline: false } : {}) })
        .eq('user_id', this.userId);
      if (error) throw fromDatabaseError(error);
    }
  }

  /**
   * Ingests live readings and status from the physical ESP32 using the server's admin client,
   * scoped strictly to `this.userId`. Returns current zone thresholds so the firmware stays in sync.
   */
  async syncDevice(admin: Db, input: DeviceSyncInput,
    registry: Record<string, string> | undefined, key: string | undefined) {
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const [deviceRes, settingsRes] = await Promise.all([
      admin
        .from('devices')
        .select('id, online, last_seen_at, simulated')
        .eq('user_id', this.userId)
        .maybeSingle(),
      admin.from('user_settings').select(SETTINGS_COLUMNS).eq('user_id', this.userId).maybeSingle(),
    ]);

    const device = maybe(deviceRes);
    if (!device) throw new HttpError(404, 'No MOISTRAK controller is linked to this account yet.');
    // Bind proof to the device selected by the signed-in owner, before any writes.
    if (registry !== undefined) {
      const expected = registry[device.id];
      if (!expected || !key || !/^[0-9a-f]{64}$/.test(key) ||
          !timingSafeEqual(createHash('sha256').update(key).digest(), Buffer.from(expected, 'hex'))) {
        throw new HttpError(403, 'Controller authorization required.');
      }
    }
    const settings = maybe(settingsRes) ?? DEFAULT_SETTINGS;

    const nextSimulated = input.handover === false ? device.simulated : false;
    const liveChannels = [...new Set(input.readings.map((r) => r.sensorChannel))].sort((a, b) => a - b);
    const zoneList = rows(
      await admin
        .from('zones')
        .select(ZONE_COLUMNS)
        .eq('device_id', device.id)
        .eq('user_id', this.userId)
        .order('position'),
    );

    if (nextSimulated) {
      await admin.from('devices').update({ live_channels: liveChannels }).eq('id', device.id).eq('user_id', this.userId);
      return this.syncResponse(nowIso, true, settings, zoneList);
    }

    const wasOffline =
      !device.simulated && (!device.online || !device.last_seen_at || nowMs - Date.parse(device.last_seen_at) > this.staleMs);

    const { error: deviceError } = await admin
      .from('devices')
      .update({
        online: true,
        last_seen_at: nowIso,
        demo_offline: false,
        simulated: false,
        live_channels: liveChannels,
        ...(input.firmwareVersion !== undefined ? { firmware_version: input.firmwareVersion } : {}),
        ...(input.wifiSsid !== undefined ? { wifi_ssid: input.wifiSsid } : {}),
        ...(input.wifiRssi !== undefined ? { wifi_rssi: input.wifiRssi } : {}),
        ...(input.ipAddress !== undefined ? { ip_address: input.ipAddress } : {}),
      })
      .eq('id', device.id)
      .eq('user_id', this.userId);
    if (deviceError) throw fromDatabaseError(deviceError);

    if (wasOffline && settings.notify_connectivity) {
      const { error: onlineNotifyError } = await admin.from('notifications').insert({
        user_id: this.userId,
        zone_id: null,
        kind: 'device_online',
        title: 'ESP32 back online',
        message: 'Connection restored. Live readings resumed.',
      });
      if (onlineNotifyError) throw fromDatabaseError(onlineNotifyError);
    }

    const byChannel = new Map(zoneList.map((zone) => [zone.sensor_channel, zone]));

    for (const reading of input.readings) {
      const zone = byChannel.get(reading.sensorChannel);
      if (!zone) continue;
      const updated = await this.applyZoneReading(admin, zone, reading, settings, nowMs, nowIso);
      if (updated) byChannel.set(reading.sensorChannel, updated);
    }

    for (const event of input.wateringEvents ?? []) {
      const zone = byChannel.get(event.sensorChannel);
      if (zone) await this.insertWateringEvent(admin, zone, event);
    }

    const syncedZones = [...byChannel.values()].sort((a, b) => a.position - b.position);
    return this.syncResponse(nowIso, false, settings, syncedZones);
  }

  private syncResponse(serverTime: string, simulated: boolean, settings: SettingsRow, zones: ZoneRow[]) {
    return {
      ok: true,
      serverTime,
      simulated,
      dynamicThreshold: settings.dynamic_threshold,
      irrigationMode: settings.irrigation_mode === 'manual' ? 'manual' : 'auto',
      manualPumpOn: Boolean(settings.manual_pump_on),
      zones: zones.map((zone) => ({
        id: zone.id,
        sensorChannel: zone.sensor_channel,
        baseThreshold: zone.base_threshold,
        effectiveThreshold: zone.effective_threshold,
        pumpState: zone.pump_state,
      })),
    };
  }

  private async applyZoneReading(
    admin: Db,
    zone: ZoneRow,
    reading: DeviceSyncInput['readings'][number],
    settings: SettingsRow,
    nowMs: number,
    nowIso: string,
  ): Promise<ZoneRow | null> {
    const moisture = Math.round(Math.max(0, Math.min(100, reading.moisture)) * 10) / 10;
    const temperature =
      reading.temperature !== undefined ? Math.round(reading.temperature * 10) / 10 : Number(zone.temperature);
    const ph =
      reading.ph !== undefined ? Math.round(Math.max(0, Math.min(14, reading.ph)) * 100) / 100 : Number(zone.ph);
    const nitrogen =
      reading.nitrogen !== undefined ? Math.round(Math.max(0, Math.min(5000, reading.nitrogen))) : Number(zone.nitrogen);
    const phosphorus =
      reading.phosphorus !== undefined ? Math.round(Math.max(0, Math.min(5000, reading.phosphorus))) : Number(zone.phosphorus);
    const potassium =
      reading.potassium !== undefined ? Math.round(Math.max(0, Math.min(5000, reading.potassium))) : Number(zone.potassium);
    const flowRateLpm =
      reading.flowRateLpm !== undefined
        ? Math.round(Math.max(0, Math.min(200, reading.flowRateLpm)) * 100) / 100
        : Number(zone.flow_rate_lpm ?? 0);
    const effectiveThreshold = computeEffectiveThreshold(zone.base_threshold, temperature, settings.dynamic_threshold);

    const zonePatch: Database['public']['Tables']['zones']['Update'] = {
      moisture,
      temperature,
      ph,
      nitrogen,
      phosphorus,
      potassium,
      flow_rate_lpm: flowRateLpm,
      effective_threshold: effectiveThreshold,
      last_reading_at: nowIso,
    };
    if (reading.pumpState !== undefined) {
      zonePatch.pump_state = reading.pumpState;
      if (reading.pumpState !== zone.pump_state) {
        zonePatch.pump_since = nowIso;
        if (reading.pumpState === 'idle') zonePatch.last_watered_at = nowIso;
      }
    }
    if (reading.waterUsedTodayL !== undefined) {
      zonePatch.water_used_today_l = Math.round(reading.waterUsedTodayL * 100) / 100;
    }

    const updated = maybe(
      await admin
        .from('zones')
        .update(zonePatch)
        .eq('id', zone.id)
        .eq('user_id', this.userId)
        .select(ZONE_COLUMNS)
        .maybeSingle(),
    );

    const { data: latestReading, error: latestReadingError } = await admin
      .from('sensor_readings')
      .select('recorded_at')
      .eq('zone_id', zone.id)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestReadingError) throw fromDatabaseError(latestReadingError);
    if (!latestReading || nowMs - Date.parse(latestReading.recorded_at) >= 60_000) {
      const { error: insertReadingError } = await admin.from('sensor_readings').insert({
        zone_id: zone.id,
        user_id: this.userId,
        recorded_at: nowIso,
        moisture,
        temperature,
        ph,
        nitrogen,
        phosphorus,
        potassium,
        flow_rate_lpm: flowRateLpm,
      });
      if (insertReadingError) throw fromDatabaseError(insertReadingError);
    }

    if (temperature >= 30 && settings.notify_high_temperature) {
      const sixHoursAgo = new Date(nowMs - 6 * 60 * 60 * 1000).toISOString();
      const recentHeat = maybe(
        await admin
          .from('notifications')
          .select('id')
          .eq('user_id', this.userId)
          .eq('zone_id', zone.id)
          .eq('kind', 'high_temperature')
          .gte('created_at', sixHoursAgo)
          .limit(1)
          .maybeSingle(),
      );
      if (!recentHeat) {
        const bonus = temperature >= 35 ? 10 : 5;
        const { error: heatNotifyError } = await admin.from('notifications').insert({
          user_id: this.userId,
          zone_id: zone.id,
          kind: 'high_temperature',
          title: `Warm soil — ${zone.name}`,
          message: settings.dynamic_threshold
            ? `Soil temperature reached ${Math.round(temperature)}°C. The threshold was raised by ${bonus}% to compensate.`
            : `Soil temperature reached ${Math.round(temperature)}°C. Dynamic threshold is off, so watering still starts below ${zone.base_threshold}%.`,
        });
        if (heatNotifyError) throw fromDatabaseError(heatNotifyError);
      }
    }

    if (moisture < 25 && settings.notify_low_moisture) {
      const sixHoursAgo = new Date(nowMs - 6 * 60 * 60 * 1000).toISOString();
      const recentLow = maybe(
        await admin
          .from('notifications')
          .select('id')
          .eq('user_id', this.userId)
          .eq('zone_id', zone.id)
          .eq('kind', 'low_moisture')
          .gte('created_at', sixHoursAgo)
          .limit(1)
          .maybeSingle(),
      );
      if (!recentLow) {
        const { error: lowNotifyError } = await admin.from('notifications').insert({
          user_id: this.userId,
          zone_id: zone.id,
          kind: 'low_moisture',
          title: `Low moisture — ${zone.name}`,
          message: `Soil moisture dropped to ${Math.round(moisture)}%, into the dry range.`,
        });
        if (lowNotifyError) throw fromDatabaseError(lowNotifyError);
      }
    }

    return updated;
  }

  private async insertWateringEvent(
    admin: Db,
    zone: ZoneRow,
    event: NonNullable<DeviceSyncInput['wateringEvents']>[number],
  ): Promise<void> {
    const startedMs = Date.parse(event.startedAt);
    const endedMs = Date.parse(event.endedAt);
    if (!Number.isFinite(startedMs) || !Number.isFinite(endedMs) || endedMs < startedMs) return;

    const { error } = await admin.from('watering_events').insert({
      user_id: this.userId,
      zone_id: zone.id,
      record_no: 0, // Assigned sequentially per user by watering_events_assign_record_no trigger.
      zone_name: zone.name,
      started_at: new Date(startedMs).toISOString(),
      ended_at: new Date(endedMs).toISOString(),
      duration_sec: Math.round((endedMs - startedMs) / 1000),
      water_used_l: Math.round(event.waterUsedL * 100) / 100,
      moisture_before: Math.round(event.moistureBefore),
      moisture_after: Math.round(event.moistureAfter),
    });
    if (error) throw fromDatabaseError(error);
  }

  /**
   * Current zones + device, plus watering events / notifications that are newer than the cursor
   * or were created after `recentSince`. Without a cursor, the newest `baselineSize` rows.
   */
  async getLiveState(
    cursor: { event: number; notification: number } | null,
    recentSince: Date,
    baselineSize: number,
  ): Promise<LiveState> {
    const since = `"${recentSince.toISOString()}"`;
    const eventQuery = this.db.from('watering_events').select(EVENT_COLUMNS);
    const notificationQuery = this.db.from('notifications').select(NOTIFICATION_COLUMNS);
    const events = cursor
      ? eventQuery.or(`id.gt.${cursor.event},created_at.gt.${since}`).order('id').limit(100)
      : eventQuery.order('id', { ascending: false }).limit(baselineSize);
    const notifications = cursor
      ? notificationQuery.or(`id.gt.${cursor.notification},created_at.gt.${since}`).order('id').limit(100)
      : notificationQuery.order('id', { ascending: false }).limit(baselineSize);

    const [zones, device, eventRows, notificationRows] = await Promise.all([
      this.db.from('zones').select(ZONE_COLUMNS).order('position').then(rows),
      this.db.from('devices').select(DEVICE_COLUMNS).maybeSingle().then(maybe),
      events.then(rows),
      notifications.then(rows),
    ]);

    return {
      zones,
      device,
      events: [...eventRows].sort((a, b) => a.id - b.id),
      notifications: notificationRows.filter(knownKind).sort((a, b) => a.id - b.id),
    };
  }
}
