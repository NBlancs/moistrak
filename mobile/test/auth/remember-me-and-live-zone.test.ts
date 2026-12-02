import { describe, expect, it } from 'vitest';

import { createDemoSnapshot } from '@/services/mock/demo-data';
import { createMockApi } from '@/services/mock/mock-api';
import { loadRememberMe, loadSession, saveRememberMe, saveSession } from '@/services/session-storage';
import { defaultSproutAvatar, randomSproutAvatar } from '@/utils/avatar';
import { isLiveEsp32Zone, pickDashboardZone } from '@/utils/moisture';

describe('Remember Me & session persistence', () => {
  it('defaults Remember Me to enabled and persists email, password, and session cleanly', async () => {
    expect(await loadRememberMe()).toEqual({ enabled: true, email: '', password: '' });

    const session = {
      user: { id: 'u1', name: 'Demo', email: 'demo@moistrak.app', avatarUrl: defaultSproutAvatar('u1') },
      token: 'tok-123',
      refreshToken: 'ref-456',
      expiresAt: 9999999999,
    };

    await saveRememberMe({ enabled: true, email: 'demo@moistrak.app', password: 'secret-password' });
    await saveSession(session);

    expect(await loadRememberMe()).toEqual({ enabled: true, email: 'demo@moistrak.app', password: 'secret-password' });
    expect(await loadSession()).toEqual(session);

    await saveRememberMe({ enabled: false, email: '', password: '' });
    await saveSession(null);
    expect(await loadRememberMe()).toEqual({ enabled: false, email: '', password: '' });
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

describe('DiceBear Sprouts avatars & profile updates', () => {
  it('generates deterministic Sprouts PNG URLs seeded by user ID and random URLs on demand', () => {
    expect(defaultSproutAvatar('user-123')).toBe('https://api.dicebear.com/11.x/sprouts/png?seed=user-123');
    const a = randomSproutAvatar();
    expect(a).toMatch(/^https:\/\/api\.dicebear\.com\/11\.x\/sprouts\/png\?seed=sprout-/);
  });

  it('updates username and avatar on mockApi', async () => {
    const mock = createMockApi();
    const updated = await mock.updateProfile({ name: 'Garden Pro', avatarUrl: defaultSproutAvatar('new-seed') });
    expect(updated.name).toBe('Garden Pro');
    expect(updated.avatarUrl).toBe('https://api.dicebear.com/11.x/sprouts/png?seed=new-seed');

    const uploaded = await mock.uploadAvatar('AAAA', 'image/png');
    expect(uploaded.avatarUrl).toBe('data:image/png;base64,AAAA');
  });
});
