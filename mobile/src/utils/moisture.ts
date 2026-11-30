import { colors } from '@/theme';
import type { SystemStatus, Zone, ZoneId } from '@/types/domain';

export type MoistureBandKey = 'dry' | 'low' | 'optimal' | 'wet';

/** Display bands for the DRY / LOW / OPTIMAL / WET scale (upper bound exclusive). */
export const MOISTURE_BANDS: { key: MoistureBandKey; label: string; from: number; to: number; color: string }[] = [
  { key: 'dry', label: 'Dry', from: 0, to: 25, color: colors.scaleDry },
  { key: 'low', label: 'Low', from: 25, to: 50, color: colors.scaleLow },
  { key: 'optimal', label: 'Optimal', from: 50, to: 75, color: colors.scaleOptimal },
  { key: 'wet', label: 'Wet', from: 75, to: 100, color: colors.scaleWet },
];

export function getMoistureBand(moisture: number) {
  return MOISTURE_BANDS.find((band) => moisture < band.to) ?? MOISTURE_BANDS[MOISTURE_BANDS.length - 1];
}

export type ZoneCondition = 'below_threshold' | 'watering' | 'ok';

export function getZoneCondition(zone: Zone): ZoneCondition {
  if (zone.moisture < zone.effectiveThreshold) return 'below_threshold';
  if (zone.pump.state === 'running') return 'watering';
  return 'ok';
}

export const CONDITION_COLORS: Record<ZoneCondition, string> = {
  below_threshold: colors.danger,
  watering: colors.info,
  ok: colors.success,
};

export function getTemperatureStatus(celsius: number): { label: string; good: boolean } {
  if (celsius < 15) return { label: 'Cold', good: false };
  if (celsius <= 32) return { label: 'Normal', good: true };
  if (celsius <= 38) return { label: 'Warm', good: false };
  return { label: 'Hot', good: false };
}

export type ReadingTone = 'good' | 'info' | 'warning' | 'danger' | 'neutral';

export function getPhStatus(ph: number): { label: string; tone: ReadingTone } {
  if (!Number.isFinite(ph)) return { label: 'Unknown', tone: 'neutral' };
  if (ph < 5.5) return { label: 'Acidic', tone: 'warning' };
  if (ph <= 7.5) return { label: 'Optimal', tone: 'good' };
  return { label: 'Alkaline', tone: 'warning' };
}

export type NutrientKind = 'nitrogen' | 'phosphorus' | 'potassium';

const NUTRIENT_RANGES: Record<NutrientKind, { low: number; high: number }> = {
  nitrogen: { low: 25, high: 80 },
  phosphorus: { low: 15, high: 60 },
  potassium: { low: 60, high: 200 },
};

export function getNutrientStatus(kind: NutrientKind, value: number): { label: string; tone: ReadingTone } {
  if (!Number.isFinite(value)) return { label: 'Unknown', tone: 'neutral' };
  const range = NUTRIENT_RANGES[kind];
  if (value < range.low) return { label: 'Low', tone: 'warning' };
  if (value <= range.high) return { label: 'Optimal', tone: 'good' };
  return { label: 'High', tone: 'info' };
}

export function getWifiQuality(rssi: number): { label: string; icon: 'wifi-strength-4' | 'wifi-strength-3' | 'wifi-strength-2' | 'wifi-strength-1' } {
  if (rssi >= -55) return { label: 'Excellent', icon: 'wifi-strength-4' };
  if (rssi >= -67) return { label: 'Good', icon: 'wifi-strength-3' };
  if (rssi >= -75) return { label: 'Fair', icon: 'wifi-strength-2' };
  return { label: 'Weak', icon: 'wifi-strength-1' };
}

export function isLiveEsp32Zone(zone: Pick<Zone, 'sensorChannel'>, system: Pick<SystemStatus, 'simulated' | 'liveChannels'> | null | undefined): boolean {
  return Boolean(system && !system.simulated && system.liveChannels.includes(zone.sensorChannel));
}

export function pickDashboardZone(
  zones: readonly Zone[],
  selectedId: ZoneId | null,
  system: Pick<SystemStatus, 'simulated' | 'liveChannels'> | null | undefined,
): Zone | undefined {
  if (selectedId) {
    const selected = zones.find((item) => item.id === selectedId);
    if (selected) return selected;
  }
  if (system && !system.simulated && system.liveChannels.length > 0) {
    const live = zones.find((item) => system.liveChannels.includes(item.sensorChannel));
    if (live) return live;
  }
  return zones[0];
}

/** Interpolates between two hex colors; used to shade trend bars by value. */
export function mixColor(from: string, to: string, t: number): string {
  const clamp = Math.min(1, Math.max(0, t));
  const a = parseInt(from.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const channel = (shift: number) => {
    const start = (a >> shift) & 0xff;
    const end = (b >> shift) & 0xff;
    return Math.round(start + (end - start) * clamp);
  };
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0')}`;
}
