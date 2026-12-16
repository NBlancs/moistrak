import { createContext, use, useEffect, useReducer, useRef, useState, type PropsWithChildren } from 'react';

import { api, errorMessage } from '@/services';
import { deliverLocalPush, shouldDeliverPush } from '@/services/push-notifications';
import type {
  AppNotification,
  AppSettings,
  LiveEvent,
  MonitoringSnapshot,
  NewZoneInput,
  TrendPoint,
  UpdateZoneInput,
  Zone,
  ZoneId,
} from '@/types/domain';

const HOUR = 60 * 60 * 1000;
const TREND_POINTS = 6;

type Status = 'idle' | 'loading' | 'ready' | 'error';

type State = { status: Status; error: string | null; data: MonitoringSnapshot | null };

type Action =
  | { type: 'reset'; enabled: boolean }
  | { type: 'loading' }
  | { type: 'loaded'; data: MonitoringSnapshot }
  | { type: 'failed'; error: string }
  | { type: 'live'; event: LiveEvent }
  | { type: 'zone'; zone: Zone }
  | { type: 'zones'; zones: Zone[] }
  | { type: 'deleteZone'; zoneId: ZoneId }
  | { type: 'settings'; settings: AppSettings }
  | { type: 'simulated'; simulated: boolean }
  | { type: 'read'; ids?: string[] };

const NOTIFICATION_PREFERENCE: Partial<Record<AppNotification['kind'], keyof AppSettings['notifications']>> = {
  irrigation_started: 'irrigation',
  irrigation_completed: 'irrigation',
  low_moisture: 'lowMoisture',
  high_temperature: 'highTemperature',
  device_offline: 'connectivity',
  device_online: 'connectivity',
};

/** Keeps hourly buckets; the newest bucket always shows the live reading. */
function updateTrend(points: TrendPoint[], zone: Zone): TrendPoint[] {
  const last = points[points.length - 1];
  if (last && Date.parse(zone.lastReadingAt) - Date.parse(last.timestamp) < HOUR) {
    return [...points.slice(0, -1), { ...last, moisture: zone.moisture }];
  }
  return [...points, { timestamp: zone.lastReadingAt, moisture: zone.moisture }].slice(-TREND_POINTS);
}

function upsertZone(data: MonitoringSnapshot, zone: Zone): MonitoringSnapshot {
  const exists = data.zones.some((item) => item.id === zone.id);
  return {
    ...data,
    zones: exists ? data.zones.map((item) => (item.id === zone.id ? zone : item)) : [...data.zones, zone],
    trends: { ...data.trends, [zone.id]: updateTrend(data.trends[zone.id] ?? [], zone) },
  };
}

function applyLiveEvent(data: MonitoringSnapshot, event: LiveEvent): MonitoringSnapshot {
  switch (event.type) {
    case 'zone': {
      const next = upsertZone(data, event.zone);
      return { ...next, system: { ...next.system, lastSyncAt: event.zone.lastReadingAt } };
    }
    case 'watering':
      if (data.history.some((item) => item.id === event.event.id)) return data;
      return { ...data, history: [event.event, ...data.history] };
    case 'notification': {
      const preference = NOTIFICATION_PREFERENCE[event.notification.kind];
      const muted = preference ? !data.settings.notifications[preference] : false;
      if (muted || data.notifications.some((item) => item.id === event.notification.id)) return data;
      return { ...data, notifications: [event.notification, ...data.notifications] };
    }
    case 'system':
      return { ...data, system: event.system };
    default:
      return data;
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'reset':
      return { status: action.enabled ? 'loading' : 'idle', error: null, data: null };
    case 'loading':
      return { ...state, status: 'loading', error: null };
    case 'loaded':
      return { status: 'ready', error: null, data: action.data };
    case 'failed':
      return { ...state, status: 'error', error: action.error };
  }

  const { data } = state;
  if (!data) return state;
  switch (action.type) {
    case 'live':
      return { ...state, data: applyLiveEvent(data, action.event) };
    case 'zone':
      return { ...state, data: upsertZone(data, action.zone) };
    case 'zones':
      return { ...state, data: { ...data, zones: action.zones } };
    case 'deleteZone': {
      const nextTrends = { ...data.trends };
      delete nextTrends[action.zoneId];
      return {
        ...state,
        data: {
          ...data,
          zones: data.zones.filter((item) => item.id !== action.zoneId),
          trends: nextTrends,
        },
      };
    }
    case 'settings':
      return { ...state, data: { ...data, settings: action.settings } };
    case 'simulated':
      return { ...state, data: { ...data, system: { ...data.system, simulated: action.simulated } } };
    case 'read':
      return {
        ...state,
        data: {
          ...data,
          notifications: data.notifications.map((item) =>
            !action.ids || action.ids.includes(item.id) ? { ...item, read: true } : item,
          ),
        },
      };
  }
}

type MoistrakContextValue = {
  status: Status;
  error: string | null;
  zones: Zone[];
  trends: Record<ZoneId, TrendPoint[]>;
  history: MonitoringSnapshot['history'];
  notifications: AppNotification[];
  system: MonitoringSnapshot['system'] | null;
  settings: AppSettings | null;
  unreadCount: number;
  reload: () => void;
  updateThreshold: (zoneId: ZoneId, threshold: number) => Promise<void>;
  addZone: (input: NewZoneInput) => Promise<Zone>;
  updateZone: (zoneId: ZoneId, input: UpdateZoneInput) => Promise<Zone>;
  deleteZone: (zoneId: ZoneId) => Promise<void>;
  reorderZones: (zoneIds: ZoneId[]) => Promise<void>;
  uploadZonePhoto: (base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp') => Promise<string>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  markNotificationsRead: (ids?: string[]) => void;
  /** Present while the ESP32 is simulated (demo controls). */
  setDeviceOnline: ((online: boolean) => void) | null;
  /** Switches the backend controller between simulated demo data and live ESP32 readings. */
  setSimulated: ((simulated: boolean) => Promise<void>) | null;
};

const MoistrakContext = createContext<MoistrakContextValue | null>(null);

const EMPTY_ZONES: Zone[] = [];
const EMPTY_HISTORY: MonitoringSnapshot['history'] = [];
const EMPTY_NOTIFICATIONS: AppNotification[] = [];
const EMPTY_TRENDS: Record<ZoneId, TrendPoint[]> = {};

/**
 * Loads the monitoring snapshot once signed in, then applies live events from the
 * device. Data is dropped whenever the user signs out.
 */
export function MoistrakProvider({ enabled, children }: PropsWithChildren<{ enabled: boolean }>) {
  const [state, dispatch] = useReducer(reducer, {
    status: enabled ? 'loading' : 'idle',
    error: null,
    data: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [wasEnabled, setWasEnabled] = useState(enabled);
  const deliveredPushIdsRef = useRef<Set<string>>(new Set());
  const settingsRef = useRef<AppSettings | null>(null);

  // Reset during render when the session changes, so no stale data is ever shown.
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    dispatch({ type: 'reset', enabled });
  }

  useEffect(() => {
    settingsRef.current = state.data?.settings ?? null;
  }, [state.data?.settings]);

  useEffect(() => {
    if (!enabled) {
      deliveredPushIdsRef.current.clear();
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    api
      .getSnapshot()
      .then((data) => {
        if (cancelled) return;
        settingsRef.current = data.settings;
        for (const item of data.notifications) {
          deliveredPushIdsRef.current.add(item.id);
        }
        dispatch({ type: 'loaded', data });
        unsubscribe = api.subscribe((event) => {
          if (
            event.type === 'notification' &&
            shouldDeliverPush(event.notification, settingsRef.current, deliveredPushIdsRef.current)
          ) {
            deliveredPushIdsRef.current.add(event.notification.id);
            void deliverLocalPush(event.notification);
          }
          dispatch({ type: 'live', event });
        });
      })
      .catch((error) => {
        if (!cancelled) dispatch({ type: 'failed', error: errorMessage(error) });
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [enabled, attempt]);

  const data = state.data;

  const value: MoistrakContextValue = {
    status: state.status,
    error: state.error,
    zones: data?.zones ?? EMPTY_ZONES,
    trends: data?.trends ?? EMPTY_TRENDS,
    history: data?.history ?? EMPTY_HISTORY,
    notifications: data?.notifications ?? EMPTY_NOTIFICATIONS,
    system: data?.system ?? null,
    settings: data?.settings ?? null,
    unreadCount: data?.notifications.filter((item) => !item.read).length ?? 0,

    reload: () => {
      dispatch({ type: 'loading' });
      setAttempt((value) => value + 1);
    },

    updateThreshold: async (zoneId, threshold) => {
      const zone = await api.updateZoneThreshold(zoneId, threshold);
      dispatch({ type: 'zone', zone });
    },

    addZone: async (input) => {
      const zone = await api.createZone(input);
      dispatch({ type: 'zone', zone });
      return zone;
    },

    updateZone: async (zoneId, input) => {
      const zone = await api.updateZone(zoneId, input);
      dispatch({ type: 'zone', zone });
      return zone;
    },

    deleteZone: async (zoneId) => {
      await api.deleteZone(zoneId);
      dispatch({ type: 'deleteZone', zoneId });
    },

    reorderZones: async (zoneIds) => {
      if (!data) return;
      const previous = data.zones;
      const byId = new Map(previous.map((item) => [item.id, item]));
      const nextZones: Zone[] = [];
      const seen = new Set<string>();
      for (const id of zoneIds) {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          seen.add(id);
          nextZones.push(found);
        }
      }
      for (const zone of previous) {
        if (!seen.has(zone.id)) nextZones.push(zone);
      }
      const optimistic = nextZones.map((zone, index) => ({ ...zone, label: `Zone ${index + 1}` }));
      dispatch({ type: 'zones', zones: optimistic });
      try {
        const saved = await api.reorderZones(optimistic.map((zone) => zone.id));
        dispatch({ type: 'zones', zones: saved });
      } catch (error) {
        dispatch({ type: 'zones', zones: previous });
        throw error;
      }
    },

    uploadZonePhoto: (base64, mimeType) => api.uploadZonePhoto(base64, mimeType),

    updateSettings: async (patch) => {
      if (!data) return;
      const previous = data.settings;
      dispatch({ type: 'settings', settings: { ...previous, ...patch } });
      try {
        dispatch({ type: 'settings', settings: await api.updateSettings(patch) });
      } catch (error) {
        dispatch({ type: 'settings', settings: previous });
        throw error;
      }
    },

    markNotificationsRead: (ids) => {
      dispatch({ type: 'read', ids });
      api.markNotificationsRead(ids).catch(() => {
        // Read state is cosmetic; a failed sync is retried on the next load.
      });
    },

    setDeviceOnline: api.demo ? (online) => api.demo?.setDeviceOnline(online) : null,

    setSimulated: api.demo?.setSimulated
      ? async (simulated) => {
          if (!data) return;
          const previous = data.system.simulated;
          dispatch({ type: 'simulated', simulated });
          try {
            await api.demo?.setSimulated?.(simulated);
            const fresh = await api.getSnapshot();
            dispatch({ type: 'loaded', data: fresh });
          } catch (error) {
            dispatch({ type: 'simulated', simulated: previous });
            throw error;
          }
        }
      : null,
  };

  return <MoistrakContext value={value}>{children}</MoistrakContext>;
}

export function useMoistrak() {
  const context = use(MoistrakContext);
  if (!context) throw new Error('useMoistrak must be used inside <MoistrakProvider>');
  return context;
}

export function useZone(id: ZoneId | undefined) {
  const { zones } = useMoistrak();
  return zones.find((zone) => zone.id === id) ?? null;
}
