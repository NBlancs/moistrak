import type { LiveEvent } from '../contract.ts';
import type { LiveState } from '../services/garden.ts';
import { toNotification, toSystemStatus, toWateringEvent, toZone } from '../services/mappers.ts';

/** Rows read on a client's first poll (it has just loaded the snapshot). */
export const BASELINE_SIZE = 20;
/** First poll re-sends rows this recent, covering the gap between the snapshot and the poll. */
export const BASELINE_WINDOW_MS = 2 * 60 * 1000;
/**
 * Later polls also re-read rows created this recently: ids can commit out of order across
 * transactions, so a row with an id just below the cursor may only become visible now.
 * The app ignores ids it already has.
 */
export const RECENT_WINDOW_MS = 20 * 1000;

export type LiveCursor = { event: number; notification: number };
export type LivePoll = { events: LiveEvent[]; cursor: LiveCursor };

/**
 * One poll of GET /live. Stateless: the client sends back the cursor from the previous
 * response. Always includes every zone and the device status (small, and they change on
 * each reading), plus watering events and notifications that are new since the cursor.
 */
export function buildLivePoll(state: LiveState, cursor: LiveCursor | null, now: number, staleMs: number): LivePoll {
  const zones = state.zones.map(toZone);
  const events: LiveEvent[] = zones.map((zone) => ({ type: 'zone', zone }));
  if (state.device) events.push({ type: 'system', system: toSystemStatus(state.device, zones, now, staleMs) });

  const isNew = (id: number, after: number | undefined, createdAt: string) =>
    after === undefined ? now - Date.parse(createdAt) <= BASELINE_WINDOW_MS : id > after || now - Date.parse(createdAt) <= RECENT_WINDOW_MS;

  let maxEvent = cursor?.event ?? 0;
  for (const row of state.events) {
    maxEvent = Math.max(maxEvent, row.id);
    if (isNew(row.id, cursor?.event, row.ended_at)) events.push({ type: 'watering', event: toWateringEvent(row) });
  }

  let maxNotification = cursor?.notification ?? 0;
  for (const row of state.notifications) {
    maxNotification = Math.max(maxNotification, row.id);
    if (isNew(row.id, cursor?.notification, row.created_at)) {
      events.push({ type: 'notification', notification: toNotification(row) });
    }
  }

  return { events, cursor: { event: maxEvent, notification: maxNotification } };
}
