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
  NewZoneInput,
  SocialProvider,
  UpdateProfileInput,
  UpdateZoneInput,
  User,
  UserRole,
  Zone,
  ZoneId,
} from '@/types/domain';

export type ServerInfo = { kind: 'cloud' | 'local' | 'demo'; label: string };

/**
 * Everything the app needs from "the backend".
 *
 * Two implementations exist:
 *  - `http/http-api.ts`  REST client for the MOISTRAK API (Supabase-hosted, local server as fallback)
 *  - `mock/mock-api.ts`  demo data + a simulated ESP32, no server (EXPO_PUBLIC_USE_MOCK_API=true)
 *
 * Screens never import either directly — they go through the providers in `src/store`,
 * which call the instance exported from `src/services/index.ts`.
 */
export interface MoistrakApi {
  // --- Auth ---
  signIn(email: string, password: string): Promise<AuthSession>;
  signUp(name: string, email: string, password: string): Promise<AuthSession>;
  signInWithProvider(provider: SocialProvider): Promise<AuthSession>;
  requestPasswordReset(email: string): Promise<void>;
  getMe(): Promise<User>;
  updateProfile(patch: UpdateProfileInput): Promise<User>;
  uploadAvatar(base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): Promise<User>;
  changePassword(currentPassword: string, newPassword: string): Promise<AuthSession>;
  signOut(): Promise<void>;
  /** Attach (or clear) the session whose token is used for later requests. */
  setSession(session: AuthSession | null): void;
  /**
   * Called when the API renews the session on its own (so it can be persisted), or with
   * `null` when it has expired for good. Returns an unsubscribe function.
   */
  onSessionChange(listener: (session: AuthSession | null) => void): () => void;
  /** Which server is answering right now, for display in Settings. */
  serverInfo(): ServerInfo;

  // --- Monitoring ---
  /** Initial load after sign-in: zones, trends, history, notifications, device status, settings. */
  getSnapshot(): Promise<MonitoringSnapshot>;
  /** Real-time readings and events. Returns an unsubscribe function. */
  subscribe(listener: (event: LiveEvent) => void): () => void;

  // --- Configuration ---
  /** Sends a new moisture threshold to the ESP32 (stored locally on the device). */
  updateZoneThreshold(zoneId: ZoneId, threshold: number): Promise<Zone>;
  createZone(input: NewZoneInput): Promise<Zone>;
  updateZone(zoneId: ZoneId, input: UpdateZoneInput): Promise<Zone>;
  deleteZone(zoneId: ZoneId): Promise<void>;
  reorderZones(zoneIds: ZoneId[]): Promise<Zone[]>;
  uploadZonePhoto(base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): Promise<string>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  /** Marks the given notifications (or all, when omitted) as read. */
  markNotificationsRead(ids?: string[]): Promise<void>;

  /** Demo-only controls, available while the ESP32 is simulated. */
  demo?: {
    /** Simulates the phone losing Wi-Fi contact with the ESP32. */
    setDeviceOnline(online: boolean): void;
    /** Switches the backend device between simulated demo data and live ESP32 readings. */
    setSimulated?(simulated: boolean): Promise<void>;
  };

  /** Admin dashboard endpoints (requires admin role). */
  admin: {
    getOverview(): Promise<AdminOverview>;
    listUsers(): Promise<AdminUserSummary[]>;
    recoverUser(userId: string, input: AdminRecoveryInput): Promise<{ ok: true; message: string }>;
    confirmUserEmail(userId: string): Promise<{ ok: true; message: string }>;
    setUserRole(userId: string, role: UserRole): Promise<{ id: string; role: UserRole }>;
    getTablePage(table: AdminTableName, limit?: number, offset?: number): Promise<AdminTablePage>;
    updateDevice(deviceId: string, patch: { simulated?: boolean; demoOffline?: boolean }): Promise<void>;
    runCleanup(input?: { readingsDays?: number; notificationsDays?: number; wateringDays?: number }): Promise<AdminCleanupResult>;
    clearNotifications(readOnly?: boolean): Promise<{ deletedCount: number }>;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
