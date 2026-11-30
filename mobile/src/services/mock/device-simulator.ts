import type { AppNotification, LiveEvent, MonitoringSnapshot, WateringEvent, Zone, ZoneId } from '@/types/domain';
import { formatDuration, formatLiters, formatPercent } from '@/utils/format';

import { computeEffectiveThreshold, PUMP_FLOW_L_PER_MIN, REFILL_MARGIN } from './device-logic';

/** Per-zone physics for the simulation (demo time runs faster than real soil). */
type ZoneModel = {
  dryPerTick: number;
  risePerTick: number;
  baseTemperature: number;
  basePh: number;
  baseNitrogen: number;
  basePhosphorus: number;
  basePotassium: number;
  phase: number;
  moistureAtPumpStart: number;
};

const noise = (amplitude: number) => (Math.random() * 2 - 1) * amplitude;
const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Stands in for the ESP32 while there is no backend: emits sensor readings every tick and
 * applies the same threshold-controlled irrigation the firmware does. While "offline" it keeps
 * irrigating (as the real device would) but buffers events until the connection returns.
 */
export class DeviceSimulator {
  private timer: ReturnType<typeof setInterval> | null = null;
  private models = new Map<ZoneId, ZoneModel>();
  private buffered: LiveEvent[] = [];
  private notificationSeq = 0;

  constructor(
    private readonly db: MonitoringSnapshot,
    private readonly tickMs: number,
    private readonly emit: (event: LiveEvent) => void,
  ) {
    db.zones.forEach((zone) => this.registerZone(zone));
  }

  start() {
    this.timer ??= setInterval(() => this.tick(), this.tickMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  registerZone(zone: Zone) {
    // Zone 3 (the small lychee pot) dries quickly so the demo shows full irrigation cycles.
    const fastDrying = zone.id === 'zone-3';
    this.models.set(zone.id, {
      dryPerTick: fastDrying ? 0.2 : 0.02 + Math.random() * 0.02,
      risePerTick: 1.1,
      baseTemperature: zone.temperature,
      basePh: zone.ph,
      baseNitrogen: zone.nitrogen,
      basePhosphorus: zone.phosphorus,
      basePotassium: zone.potassium,
      phase: Math.random() * Math.PI * 2,
      moistureAtPumpStart: zone.moisture,
    });
  }

  setOnline(online: boolean) {
    if (this.db.system.online === online) return;
    const now = Date.now();
    this.db.system = {
      ...this.db.system,
      online,
      lastSyncAt: online ? new Date(now).toISOString() : this.db.system.lastSyncAt,
      components: {
        ...this.db.system.components,
        controller: online ? 'active' : 'offline',
        dataLogging: online ? 'connected' : 'offline',
      },
    };
    this.emit({ type: 'system', system: this.db.system });

    if (online) {
      const synced = this.buffered.filter((event) => event.type === 'watering').length;
      this.buffered.forEach((event) => this.emit(event));
      this.buffered = [];
      this.db.zones.forEach((zone) => this.emit({ type: 'zone', zone }));
      this.emit({
        type: 'notification',
        notification: this.notification(
          'device_online',
          'ESP32 back online',
          synced
            ? `Connection restored. ${synced} watering event${synced > 1 ? 's' : ''} recorded offline were synced.`
            : 'Connection restored. Live readings resumed.',
        ),
      });
    } else {
      this.emit({
        type: 'notification',
        notification: this.notification(
          'device_offline',
          'ESP32 offline',
          'Lost Wi-Fi connection. Irrigation continues on the device using its stored thresholds.',
        ),
      });
    }
  }

  private tick() {
    const now = Date.now();
    const events: LiveEvent[] = [];

    this.db.zones = this.db.zones.map((zone) => {
      const next = this.step(zone, now, events);
      events.push({ type: 'zone', zone: next });
      return next;
    });

    const relay = this.db.zones.some((zone) => zone.pump.state === 'running') ? 'active' : 'standby';
    if (this.db.system.components.relay !== relay) {
      this.db.system = { ...this.db.system, components: { ...this.db.system.components, relay } };
      events.push({ type: 'system', system: this.db.system });
    }

    if (this.db.system.online) {
      this.db.system = { ...this.db.system, lastSyncAt: new Date(now).toISOString() };
      events.forEach((event) => this.emit(event));
    } else {
      // Zone readings can't reach the app; history & notifications are kept for later sync.
      this.buffered.push(...events.filter((event) => event.type === 'watering' || event.type === 'notification'));
    }
  }

  private step(zone: Zone, now: number, events: LiveEvent[]): Zone {
    const model = this.models.get(zone.id);
    if (!model) return zone;

    model.phase += 0.04;
    const temperature = round1(model.baseTemperature + Math.sin(model.phase) * 1.2 + noise(0.1));
    const ph = round2(clamp(model.basePh + Math.sin(model.phase * 0.5) * 0.1 + noise(0.03), 3.0, 9.0));
    const nitrogen = Math.round(clamp(model.baseNitrogen + noise(2), 0, 1999));
    const phosphorus = Math.round(clamp(model.basePhosphorus + noise(1.5), 0, 1999));
    const potassium = Math.round(clamp(model.basePotassium + noise(3), 0, 1999));
    const effectiveThreshold = computeEffectiveThreshold(zone.baseThreshold, temperature, this.db.settings.dynamicThreshold);
    const nowIso = new Date(now).toISOString();

    let { moisture, pump, lastWateredAt, waterUsedTodayL } = zone;

    if (pump.state === 'running') {
      moisture = round1(clamp(moisture + model.risePerTick + noise(0.2), 0, 100));
      waterUsedTodayL = round1(waterUsedTodayL + PUMP_FLOW_L_PER_MIN * (this.tickMs / 60_000));

      if (moisture >= effectiveThreshold + REFILL_MARGIN) {
        const startedAt = pump.since ?? nowIso;
        const durationSec = Math.max(1, (now - Date.parse(startedAt)) / 1000);
        const event: WateringEvent = {
          id: `evt-${now}-${zone.id}`,
          recordNo: Math.max(0, ...this.db.history.map((item) => item.recordNo)) + 1,
          zoneId: zone.id,
          zoneName: zone.name,
          startedAt,
          endedAt: nowIso,
          durationSec,
          waterUsedL: round1((durationSec / 60) * PUMP_FLOW_L_PER_MIN),
          moistureBefore: Math.round(model.moistureAtPumpStart),
          moistureAfter: Math.round(moisture),
        };
        this.db.history = [event, ...this.db.history];
        pump = { state: 'idle', since: nowIso };
        lastWateredAt = nowIso;
        events.push({ type: 'watering', event });
        events.push({
          type: 'notification',
          notification: this.notification(
            'irrigation_completed',
            `Irrigation completed — ${zone.name}`,
            `Watered for ${formatDuration(durationSec)} (${formatLiters(event.waterUsedL)}). Soil moisture is back to ${formatPercent(moisture)}.`,
            zone.id,
          ),
        });
      }
    } else {
      moisture = round1(clamp(moisture - model.dryPerTick + noise(0.12), 0, 100));

      if (moisture < effectiveThreshold) {
        model.moistureAtPumpStart = moisture;
        pump = { state: 'running', since: nowIso };
        events.push({
          type: 'notification',
          notification: this.notification(
            'irrigation_started',
            `Irrigation started — ${zone.name}`,
            `Moisture fell to ${formatPercent(moisture)}, below the ${formatPercent(effectiveThreshold)} threshold. The pump switched on automatically.`,
            zone.id,
          ),
        });
      }
    }

    return {
      ...zone,
      moisture,
      temperature,
      ph,
      nitrogen,
      phosphorus,
      potassium,
      effectiveThreshold,
      pump,
      lastWateredAt,
      waterUsedTodayL,
      lastReadingAt: nowIso,
    };
  }

  private notification(kind: AppNotification['kind'], title: string, message: string, zoneId?: ZoneId): AppNotification {
    this.notificationSeq += 1;
    const notification: AppNotification = {
      id: `ntf-live-${Date.now()}-${this.notificationSeq}`,
      kind,
      title,
      message,
      zoneId,
      createdAt: new Date().toISOString(),
      read: false,
    };
    this.db.notifications = [notification, ...this.db.notifications];
    return notification;
  }
}
