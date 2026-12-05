import { describe, expect, it } from 'vitest';

import { computeEffectiveThreshold } from '@/services/mock/device-logic';
import { createDemoSnapshot } from '@/services/mock/demo-data';
import { createMockApi } from '@/services/mock/mock-api';
import { formatFlowRate, formatNutrient, formatPh, formatTemperature } from '@/utils/format';
import { getNutrientStatus, getPhStatus, getTemperatureStatus } from '@/utils/moisture';

describe('NPK, Soil pH & Temperature formatting', () => {
  it('formats pH to one decimal place and nutrients in mg/kg', () => {
    expect(formatPh(6.34)).toBe('6.3');
    expect(formatPh(7)).toBe('7.0');
    expect(formatPh(Number.NaN)).toBe('—');

    expect(formatNutrient(48.4)).toBe('48 mg/kg');
    expect(formatNutrient(135)).toBe('135 mg/kg');
    expect(formatNutrient(Number.NaN)).toBe('—');

    expect(formatTemperature(27.6)).toBe('28°C');
  });

  it('classifies soil pH across acidic, optimal, and alkaline bands', () => {
    expect(getPhStatus(4.9)).toEqual({ label: 'Acidic', tone: 'warning' });
    expect(getPhStatus(5.5)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getPhStatus(6.3)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getPhStatus(7.5)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getPhStatus(8.1)).toEqual({ label: 'Alkaline', tone: 'warning' });
    expect(getPhStatus(Number.NaN)).toEqual({ label: 'Unknown', tone: 'neutral' });
  });

  it('classifies N, P, K nutrient levels accurately', () => {
    expect(getNutrientStatus('nitrogen', 15)).toEqual({ label: 'Low', tone: 'warning' });
    expect(getNutrientStatus('nitrogen', 48)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getNutrientStatus('nitrogen', 110)).toEqual({ label: 'High', tone: 'info' });

    expect(getNutrientStatus('phosphorus', 10)).toEqual({ label: 'Low', tone: 'warning' });
    expect(getNutrientStatus('phosphorus', 32)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getNutrientStatus('phosphorus', 75)).toEqual({ label: 'High', tone: 'info' });

    expect(getNutrientStatus('potassium', 40)).toEqual({ label: 'Low', tone: 'warning' });
    expect(getNutrientStatus('potassium', 135)).toEqual({ label: 'Optimal', tone: 'good' });
    expect(getNutrientStatus('potassium', 250)).toEqual({ label: 'High', tone: 'info' });
  });

  it('evaluates temperature bands and dynamic heat adjustment', () => {
    expect(getTemperatureStatus(12)).toEqual({ label: 'Cold', good: false });
    expect(getTemperatureStatus(27)).toEqual({ label: 'Normal', good: true });
    expect(getTemperatureStatus(35)).toEqual({ label: 'Warm', good: false });
    expect(getTemperatureStatus(40)).toEqual({ label: 'Hot', good: false });

    expect(computeEffectiveThreshold(40, 27, true)).toBe(40);
    expect(computeEffectiveThreshold(40, 31, true)).toBe(45);
    expect(computeEffectiveThreshold(40, 36, true)).toBe(50);
    expect(computeEffectiveThreshold(40, 36, false)).toBe(40);
  });

  it('seeds every demo zone with valid pH, N, P, K, and temperature data', () => {
    const snapshot = createDemoSnapshot();
    expect(snapshot.zones.length).toBeGreaterThanOrEqual(3);
    for (const zone of snapshot.zones) {
      expect(zone.temperature).toBeGreaterThan(0);
      expect(zone.ph).toBeGreaterThanOrEqual(0);
      expect(zone.ph).toBeLessThanOrEqual(14);
      expect(zone.nitrogen).toBeGreaterThanOrEqual(0);
      expect(zone.phosphorus).toBeGreaterThanOrEqual(0);
      expect(zone.potassium).toBeGreaterThanOrEqual(0);
      expect(zone.flowRateLpm).toBeGreaterThanOrEqual(0);
    }
  });

  it('formats water flow rate and toggles Automatic / Manual pump mode cleanly', async () => {
    expect(formatFlowRate(0)).toBe('0.0 L/min');
    expect(formatFlowRate(2.46)).toBe('2.5 L/min');
    expect(formatFlowRate(Number.NaN)).toBe('—');

    const mock = createMockApi();
    const manualOn = await mock.updateSettings({ irrigationMode: 'manual', manualPumpOn: true });
    expect(manualOn.irrigationMode).toBe('manual');
    expect(manualOn.manualPumpOn).toBe(true);

    const backToAuto = await mock.updateSettings({ irrigationMode: 'auto' });
    expect(backToAuto.irrigationMode).toBe('auto');
    expect(backToAuto.manualPumpOn).toBe(false);
  });
});
