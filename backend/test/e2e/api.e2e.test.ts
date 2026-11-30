/**
 * End-to-end: real servers, real Supabase, the seeded demo account.
 *
 *   npm run dev            # local server on :3000 (in another terminal)
 *   npm run test:e2e       # tests the hosted API and the local one
 *
 * E2E_SERVERS (comma-separated base URLs), E2E_EMAIL and E2E_PASSWORD override the defaults.
 * Every change made here (threshold, demo Wi-Fi switch) is reverted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AuthSession, LiveEvent, MonitoringSnapshot, SystemStatus, Zone } from '../../src/contract.ts';

const SERVERS = (
  process.env.E2E_SERVERS ??
  'https://twmdytjqchiifotbgjht.supabase.co/functions/v1/moistrak-api,http://localhost:3000/api'
).split(',');
const EMAIL = process.env.E2E_EMAIL ?? 'demo@moistrak.app';
const PASSWORD = process.env.E2E_PASSWORD ?? 'moistrak123';

type LivePoll = { events: LiveEvent[]; cursor: { event: number; notification: number } };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.each(SERVERS)('MOISTRAK API at %s', (base) => {
  let session: AuthSession;
  let zone: Zone;

  async function call<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
        ...init.headers,
      },
    });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
  }

  const live = (cursor?: LivePoll['cursor']) =>
    call<LivePoll>(`/live${cursor ? `?event=${cursor.event}&notification=${cursor.notification}` : ''}`);

  async function waitForSystem(predicate: (system: SystemStatus) => boolean, timeoutMs = 20_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const { body } = await live();
      const system = body.events.find((event) => event.type === 'system');
      if (system?.type === 'system' && predicate(system.system)) return system.system;
      await sleep(1500);
    }
    throw new Error('device status did not change in time');
  }

  beforeAll(async () => {
    const { status, body } = await call<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    expect(status).toBe(200);
    session = body;
  });

  afterAll(async () => {
    await call('/demo/device', { method: 'POST', body: JSON.stringify({ online: true }) });
  });

  it('is healthy and talks to Supabase', async () => {
    const { status, body } = await call<{ ok: boolean; supabase: string }>('/health');
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, supabase: 'ok' });
  });

  it('rejects wrong passwords with a readable message', async () => {
    const { status, body } = await call<{ message: string }>('/auth/login', {
      method: 'POST',
      headers: { Authorization: '' },
      body: JSON.stringify({ email: EMAIL, password: 'definitely-wrong' }),
    });
    expect(status).toBe(401);
    expect(body.message).toBe('Incorrect email or password.');
  });

  it('returns a complete snapshot', async () => {
    const { status, body } = await call<MonitoringSnapshot>('/snapshot');
    expect(status).toBe(200);
    expect(body.zones.length).toBeGreaterThanOrEqual(3);
    zone = body.zones[0];
    for (const item of body.zones) {
      expect(item.moisture).toBeGreaterThanOrEqual(0);
      expect(item.moisture).toBeLessThanOrEqual(100);
      expect(body.trends[item.id].length).toBeGreaterThan(0);
      expect(body.trends[item.id].length).toBeLessThanOrEqual(6);
    }
    expect(body.history.length).toBeGreaterThan(0);
    const ended = body.history.map((event) => Date.parse(event.endedAt));
    expect([...ended].sort((a, b) => b - a)).toEqual(ended); // newest first
    expect(body.system.online).toBe(true);
    expect(body.settings.defaultThreshold).toBeGreaterThanOrEqual(10);
  });

  it('streams sensor readings that keep changing', async () => {
    const first = await live();
    expect(first.status).toBe(200);
    const before = first.body.events.find((event) => event.type === 'zone');
    await sleep(6_500); // the virtual ESP32 reports every 5 s
    const second = await live(first.body.cursor);
    const after = second.body.events.find((event) => event.type === 'zone' && event.zone.id === before?.zone.id);
    expect(before?.type).toBe('zone');
    expect(after?.type === 'zone' && before?.type === 'zone' && Date.parse(after.zone.lastReadingAt) > Date.parse(before.zone.lastReadingAt)).toBe(true);
  });

  it('saves a threshold and reports it back through the live feed', async () => {
    const { body: start } = await live();
    const next = zone.baseThreshold === 45 ? 44 : 45;
    try {
      const updated = await call<Zone>(`/zones/${zone.id}/threshold`, {
        method: 'PUT',
        body: JSON.stringify({ threshold: next }),
      });
      expect(updated.status).toBe(200);
      expect(updated.body.baseThreshold).toBe(next);
      expect(updated.body.effectiveThreshold).toBeGreaterThanOrEqual(next);

      const { body } = await live(start.cursor);
      const confirmation = body.events.find(
        (event) => event.type === 'notification' && event.notification.kind === 'threshold_updated',
      );
      expect(confirmation?.type === 'notification' && confirmation.notification.message).toContain(`${next}%`);
    } finally {
      await call(`/zones/${zone.id}/threshold`, { method: 'PUT', body: JSON.stringify({ threshold: zone.baseThreshold }) });
    }
  });

  it('validates input', async () => {
    const tooHigh = await call<{ message: string }>(`/zones/${zone.id}/threshold`, {
      method: 'PUT',
      body: JSON.stringify({ threshold: 95 }),
    });
    expect(tooHigh.status).toBe(400);
    const duplicate = await call<{ message: string }>('/zones', {
      method: 'POST',
      body: JSON.stringify({ plant: 'Basil', name: 'Basil Pot', image: 'strawberry', sensorChannel: zone.sensorChannel, baseThreshold: 40 }),
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.message).toMatch(/sensor channel/);
  });

  it('simulates Wi-Fi loss and recovery', async () => {
    const off = await call('/demo/device', { method: 'POST', body: JSON.stringify({ online: false }) });
    expect(off.status).toBe(204);
    await waitForSystem((system) => !system.online);

    const blocked = await call<{ message: string }>(`/zones/${zone.id}/threshold`, {
      method: 'PUT',
      body: JSON.stringify({ threshold: 41 }),
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/offline/);

    await call('/demo/device', { method: 'POST', body: JSON.stringify({ online: true }) });
    const system = await waitForSystem((status) => status.online);
    expect(system.components.controller).toBe('active');
  });

  it('refreshes the session', async () => {
    const { status, body } = await call<AuthSession>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(status).toBe(200);
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe(EMAIL);
    session = body;
  });
});
