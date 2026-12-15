import { AppState } from 'react-native';

import type {
  AdminCleanupResult,
  AdminOverview,
  AdminRecoveryInput,
  AdminTableName,
  AdminTablePage,
  AdminUserSummary,
  AppSettings,
  AuthSession,
  LiveEvent,
  MonitoringSnapshot,
  SystemStatus,
  UpdateProfileInput,
  UpdateZoneInput,
  User,
  UserRole,
  Zone,
} from '@/types/domain';

import { ApiError, type MoistrakApi, type ServerInfo } from '../api';

/**
 * Client for the MOISTRAK API (see backend/README.md). The same API runs in two places:
 *
 *   1. Supabase Edge Functions — tried first, reachable from anywhere
 *   2. The local Node server   — fallback on the same Wi-Fi (e.g. no internet)
 *
 * Requests go to whichever server answered last and move to the other one when it can't be
 * reached. Both share one Supabase database, so sessions and data are identical on either.
 *
 *   POST  /auth/login | /auth/register | /auth/refresh | /auth/forgot-password | /auth/logout
 *   GET   /snapshot                                   → MonitoringSnapshot
 *   GET   /live?event=<id>&notification=<id>          → { events: LiveEvent[], cursor }
 *   PUT   /zones/:id/threshold  { threshold }         → Zone
 *   POST  /zones                NewZoneInput          → Zone
 *   PATCH /settings             Partial<AppSettings>  → AppSettings
 *   POST  /notifications/read   { ids? }              → 204
 *   POST  /demo/device          { online }            → 204   (while the ESP32 is simulated)
 */

type Server = { url: string; kind: 'cloud' | 'local' };
type LiveCursor = { event: number; notification: number };
type LivePoll = { events: LiveEvent[]; cursor: LiveCursor };

type Options = {
  servers: Server[];
  livePollMs: number;
  demoControls: boolean;
};

/** Statuses meaning "this server can't serve the request right now" → try the other one. */
const UNAVAILABLE = new Set([502, 503, 504, 546]);
const REQUEST_TIMEOUT_MS = 12_000;
/** Refresh this long before the access token actually expires. */
const REFRESH_MARGIN_S = 60;
/** After falling back to another server, try the primary (hosted) one again after this long. */
const RETRY_PRIMARY_AFTER_MS = 60_000;
/** Consecutive failed live polls before the app shows the device as unreachable. */
const OFFLINE_AFTER_FAILURES = 2;
const LIVE_TYPES = new Set<LiveEvent['type']>(['zone', 'watering', 'notification', 'system']);

function isLiveEvent(value: unknown): value is LiveEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Record<string, unknown>;
  const payload = { zone: event.zone, watering: event.event, notification: event.notification, system: event.system };
  return LIVE_TYPES.has(event.type as LiveEvent['type']) && typeof payload[event.type as LiveEvent['type']] === 'object';
}

function describe(server: Server): ServerInfo {
  if (server.kind === 'cloud') return { kind: 'cloud', label: 'Cloud · Supabase' };
  const host = server.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return { kind: 'local', label: `Local · ${host}` };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function createHttpApi({ servers, livePollMs, demoControls }: Options): MoistrakApi {
  const pool = servers.filter((server, index) => server.url && servers.findIndex((s) => s.url === server.url) === index);
  let active = 0;
  let activeSince = 0;
  let session: AuthSession | null = null;
  let refreshing: Promise<AuthSession | null> | null = null;
  const sessionListeners = new Set<(session: AuthSession | null) => void>();
  /** Live pollers, so demo actions can ask for an immediate refresh. */
  const pollers = new Set<() => void>();

  /** Sends to the active server, failing over to the others; sticks with whichever answers. */
  async function send(path: string, init: RequestInit): Promise<Response> {
    // The hosted API is the primary: after a while on the fallback, give it another chance.
    if (active !== 0 && Date.now() - activeSince > RETRY_PRIMARY_AFTER_MS) active = 0;
    let unavailable: Response | null = null;
    for (let attempt = 0; attempt < pool.length; attempt++) {
      const index = (active + attempt) % pool.length;
      try {
        const response = await fetchWithTimeout(`${pool[index].url}${path}`, init, REQUEST_TIMEOUT_MS);
        if (UNAVAILABLE.has(response.status) && attempt < pool.length - 1) {
          unavailable = response;
          continue;
        }
        if (index !== active) activeSince = Date.now();
        active = index;
        return response;
      } catch {
        // Unreachable or timed out: try the next server.
      }
    }
    if (unavailable) return unavailable;
    throw new ApiError('Cannot reach the MOISTRAK server. Check your internet or Wi-Fi connection.');
  }

  async function parse<T>(response: Response): Promise<T> {
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiError(body?.message ?? `Request failed (${response.status}).`, response.status);
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  function setSession(next: AuthSession | null, notify: boolean) {
    session = next;
    if (notify) sessionListeners.forEach((listener) => listener(next));
  }

  /** Exchanges the refresh token for a new session. Concurrent callers share one request. */
  function refresh(): Promise<AuthSession | null> {
    const refreshToken = session?.refreshToken;
    if (!refreshToken) return Promise.resolve(null);
    refreshing ??= (async () => {
      try {
        const response = await send('/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (response.status === 401 || response.status === 400) {
          setSession(null, true); // refresh token revoked or expired: sign out
          return null;
        }
        const next = await parse<AuthSession>(response);
        setSession(next, true);
        return next;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function request<T>(path: string, init: RequestInit = {}, { auth = true, retry = true } = {}): Promise<T> {
    if (auth && session?.expiresAt && session.expiresAt - REFRESH_MARGIN_S < Date.now() / 1000) {
      await refresh().catch(() => undefined);
    }
    const token = auth ? session?.token : undefined;
    const response = await send(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });

    if (response.status === 401 && auth && retry && session?.refreshToken) {
      const renewed = await refresh();
      if (renewed) return request<T>(path, init, { auth, retry: false });
      throw new ApiError('Your session has expired. Please sign in again.', 401);
    }
    return parse<T>(response);
  }

  const post = <T>(path: string, body?: unknown, auth = true) =>
    request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, { auth });

  const kickPollers = () => pollers.forEach((kick) => kick());

  return {
    setSession(next) {
      setSession(next, false);
    },

    onSessionChange(listener) {
      sessionListeners.add(listener);
      return () => {
        sessionListeners.delete(listener);
      };
    },

    serverInfo: () => describe(pool[active]),

    signIn: (email, password) => post<AuthSession>('/auth/login', { email, password }, false),
    signUp: (name, email, password) => post<AuthSession>('/auth/register', { name, email, password }, false),
    async signInWithProvider(provider) {
      // TODO: implement with expo-auth-session once Facebook/Instagram apps are registered.
      throw new ApiError(`Sign in with ${provider === 'facebook' ? 'Facebook' : 'Instagram'} is not available yet.`);
    },
    requestPasswordReset: (email) => post<void>('/auth/forgot-password', { email }, false),
    getMe: () => request<User>('/auth/me'),
    updateProfile: (patch: UpdateProfileInput) => request<User>('/auth/profile', { method: 'PATCH', body: JSON.stringify(patch) }),
    uploadAvatar: (base64, mimeType) => post<User>('/auth/avatar', { base64, mimeType }),
    changePassword: (currentPassword, newPassword) => post<AuthSession>('/auth/password', { currentPassword, newPassword }),
    async signOut() {
      // Best effort: the session is dropped locally either way.
      if (session) await post<void>('/auth/logout').catch(() => undefined);
    },

    getSnapshot: () => request<MonitoringSnapshot>('/snapshot'),

    subscribe(listener) {
      let cursor: LiveCursor | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let inFlight = false;
      let stopped = false;
      let failures = 0;
      let lastSystem: SystemStatus | null = null;

      const emit = (event: LiveEvent) => {
        if (event.type === 'system') lastSystem = event.system;
        listener(event);
      };

      const poll = async () => {
        timer = null;
        if (stopped || inFlight) return;
        // Don't burn battery or requests while the app is in the background.
        if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
          inFlight = true;
          try {
            const query = cursor ? `?event=${cursor.event}&notification=${cursor.notification}` : '';
            const result = await request<LivePoll>(`/live${query}`);
            if (stopped) return;
            cursor = result.cursor;
            failures = 0;
            result.events.filter(isLiveEvent).forEach(emit);
          } catch (error) {
            failures += 1;
            // Neither server answers: show the device as unreachable until polls succeed again.
            if (failures === OFFLINE_AFTER_FAILURES && lastSystem?.online && !(error instanceof ApiError && error.status)) {
              emit({
                type: 'system',
                system: {
                  ...lastSystem,
                  online: false,
                  components: { ...lastSystem.components, controller: 'offline', dataLogging: 'offline' },
                },
              });
            }
          } finally {
            inFlight = false;
          }
        }
        if (!stopped) timer = setTimeout(poll, livePollMs);
      };

      const kick = () => {
        if (timer) clearTimeout(timer);
        void poll();
      };
      pollers.add(kick);
      const appState = AppState.addEventListener('change', (state) => {
        if (state === 'active') kick();
      });
      void poll();

      return () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        pollers.delete(kick);
        appState.remove();
      };
    },

    updateZoneThreshold: (zoneId, threshold) =>
      request<Zone>(`/zones/${zoneId}/threshold`, { method: 'PUT', body: JSON.stringify({ threshold }) }),
    createZone: (input) => post<Zone>('/zones', input),
    updateZone: (zoneId, input: UpdateZoneInput) =>
      request<Zone>(`/zones/${zoneId}`, { method: 'PATCH', body: JSON.stringify(input) }),
    deleteZone: (zoneId) => request<void>(`/zones/${zoneId}`, { method: 'DELETE' }),
    reorderZones: (zoneIds) => request<Zone[]>('/zones/reorder', { method: 'PUT', body: JSON.stringify({ zoneIds }) }),
    uploadZonePhoto: async (base64, mimeType) => {
      const { url } = await post<{ url: string }>('/zones/photo', { base64, mimeType });
      return url;
    },
    updateSettings: (patch) => request<AppSettings>('/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
    markNotificationsRead: (ids) => post<void>('/notifications/read', { ids }),

    demo: demoControls
      ? {
          setDeviceOnline(online) {
            post<void>('/demo/device', { online })
              .then(() => {
                // The simulated ESP32 reacts on its next 5 s tick; refresh a few times to show it promptly.
                kickPollers();
                setTimeout(kickPollers, 2500);
                setTimeout(kickPollers, 6000);
              })
              .catch(() => undefined);
          },
          async setSimulated(simulated) {
            await post<void>('/demo/device', { simulated });
            kickPollers();
            setTimeout(kickPollers, 1500);
            setTimeout(kickPollers, 5500);
          },
        }
      : undefined,

    admin: {
      getOverview: () => request<AdminOverview>('/admin/overview'),
      listUsers: () => request<AdminUserSummary[]>('/admin/users'),
      recoverUser: (userId, input: AdminRecoveryInput) =>
        post<{ ok: true; message: string }>(`/admin/users/${userId}/recovery`, input),
      confirmUserEmail: (userId) => post<{ ok: true; message: string }>(`/admin/users/${userId}/confirm`),
      setUserRole: (userId, role: UserRole) =>
        request<{ id: string; role: UserRole }>(`/admin/users/${userId}/role`, {
          method: 'PATCH',
          body: JSON.stringify({ role }),
        }),
      getTablePage: (table: AdminTableName, limit = 25, offset = 0) =>
        request<AdminTablePage>(`/admin/tables/${table}?limit=${limit}&offset=${offset}`),
      updateDevice: (deviceId, patch) =>
        request<void>(`/admin/devices/${deviceId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
      runCleanup: (input) => post<AdminCleanupResult>('/admin/maintenance/cleanup', input ?? {}),
      clearNotifications: (readOnly = true) =>
        post<{ deletedCount: number }>('/admin/maintenance/clear-notifications', { readOnly }),
    },
  };
}
