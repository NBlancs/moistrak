import { describe, expect, it } from 'vitest';

import { createDemoSnapshot } from '@/services/mock/demo-data';
import { loadRememberMe, loadSession, saveRememberMe, saveSession } from '@/services/session-storage';
import { isLiveEsp32Zone, pickDashboardZone } from '@/utils/moisture';

describe('Remember Me & session persistence', () => {
  it('defaults Remember Me to enabled and persists email + session cleanly', async () => {
    expect(await loadRememberMe()).toEqual({ enabled: true, email: '' });

    const session = {
      user: { id: 'u1', name: 'Demo', email: 'demo@moistrak.app' },
      token: 'tok-123',
      refreshToken: 'ref-456',
      expiresAt: 9999999999,
    };

    await saveRememberMe({ enabled: true, email: 'demo@moistrak.app' });
    await saveSession(session);

    expect(await loadRememberMe()).toEqual({ enabled: true, email: 'demo@moistrak.app' });
    expect(await loadSession()).toEqual(session);

    await saveRememberMe({ enabled: false, email: '' });
    await saveSession(null);
    expect(await loadRememberMe()).toEqual({ enabled: false, email: '' });
    expect(await loadSession()).toBeNull();
  });
});

describe('pickDashboardZone', () => {
  it('prioritizes the live ESP32 channel when live mode is active and nothing is explicitly selected', () => {
    const snap = createDemoSnapshot();
    const zones = [
      ...snap.zones,
      { ...snap.zones[0], id: 'zone-live', label: 'Zone 4', name: 'ESP32 Pot', sensorChannel: 4 },
    ];
    const liveSystem = { simulated: false, liveChannels: [4] };

    expect(isLiveEsp32Zone(zones[3], liveSystem)).toBe(true);
    expect(pickDashboardZone(zones, null, liveSystem)?.id).toBe('zone-live');
    expect(pickDashboardZone(zones, 'zone-2', liveSystem)?.id).toBe('zone-2');
    expect(pickDashboardZone(zones, null, { simulated: true, liveChannels: [4] })?.id).toBe(zones[0].id);
  });
});
