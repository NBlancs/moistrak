/**
 * Irrigation rules the simulated ESP32 follows. In the real system these live in the
 * firmware; the app only displays what the device reports.
 */

/** Pump keeps running until moisture reaches threshold + margin (hysteresis). */
export const REFILL_MARGIN = 15;

/** Approximate flow of the small DC pump, in litres per minute. */
export const PUMP_FLOW_L_PER_MIN = 1.0;

/**
 * Dynamic thresholding: on hot days the soil dries faster, so the device waters
 * a little earlier. Limited to temperature — no weather, humidity or species data.
 */
export function computeEffectiveThreshold(baseThreshold: number, temperature: number, dynamic: boolean): number {
  if (!dynamic) return baseThreshold;
  const heatBonus = temperature >= 35 ? 10 : temperature >= 30 ? 5 : 0;
  return Math.min(90, baseThreshold + heatBonus);
}
