import { describe, expect, it } from 'vitest';

import { BASELINE_WINDOW_MS, buildLivePoll, RECENT_WINDOW_MS } from '../src/live/feed.ts';
import { eventRow, liveState, notificationRow, NOW, zoneRow } from './fixtures.ts';

const STALE_MS = 20_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('buildLivePoll', () => {
  it('always reports every zone and the device status', () => {
    const state = liveState({ zones: [zoneRow(), zoneRow({ id: 'z2', label: 'Zone 2', position: 2 })] });
    const poll = buildLivePoll(state, { event: 0, notification: 0 }, NOW, STALE_MS);
    expect(poll.events.map((event) => event.type)).toEqual(['zone', 'zone', 'system']);
  });

  it('first poll only re-sends rows recent enough to have been missed after the snapshot', () => {
    const state = liveState({
      events: [eventRow(10, ago(60 * 60 * 1000)), eventRow(11, ago(BASELINE_WINDOW_MS / 2))],
      notifications: [notificationRow(40, ago(60 * 60 * 1000)), notificationRow(41, ago(5_000))],
    });
    const poll = buildLivePoll(state, null, NOW, STALE_MS);
    const ids = poll.events.flatMap((event) =>
      event.type === 'watering' ? [event.event.id] : event.type === 'notification' ? [event.notification.id] : [],
    );
    expect(ids).toEqual(['11', '41']);
    expect(poll.cursor).toEqual({ event: 11, notification: 41 });
  });

  it('does not replay old rows that sit just below the cursor (regression)', () => {
    // Rows below the cursor come back only because they are still inside the recent window;
    // older ones must never be re-sent as new.
    const state = liveState({ events: [eventRow(95, ago(RECENT_WINDOW_MS * 10))] });
    const poll = buildLivePoll(state, { event: 100, notification: 0 }, NOW, STALE_MS);
    expect(poll.events.some((event) => event.type === 'watering')).toBe(false);
    expect(poll.cursor.event).toBe(100);
  });

  it('sends rows above the cursor and late-committed recent rows below it', () => {
    const state = liveState({ events: [eventRow(99, ago(3_000)), eventRow(101, ago(1_000))] });
    const poll = buildLivePoll(state, { event: 100, notification: 0 }, NOW, STALE_MS);
    const ids = poll.events.flatMap((event) => (event.type === 'watering' ? [event.event.recordNo] : []));
    expect(ids).toEqual([99, 101]);
    expect(poll.cursor.event).toBe(101);
  });

  it('marks the device offline when it stops reporting or the demo switch is on', () => {
    const stale = buildLivePoll(liveState({ device: liveState().device && { ...liveState().device!, last_seen_at: ago(60_000) } }), null, NOW, STALE_MS);
    const demo = buildLivePoll(liveState({ device: { ...liveState().device!, demo_offline: true } }), null, NOW, STALE_MS);
    for (const poll of [stale, demo]) {
      const system = poll.events.find((event) => event.type === 'system');
      expect(system?.type === 'system' && system.system.online).toBe(false);
    }
  });
});
