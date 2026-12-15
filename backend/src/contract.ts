/**
 * The JSON contract shared with the mobile app.
 * Mirrors `mobile/src/types/domain.ts` — keep the two in sync.
 * Timestamps are ISO-8601 strings, moisture is 0–100 (%), temperature is °C.
 */

export type ZoneId = string;

export type UserRole = 'admin' | 'user';

export type User = { id: string; name: string; email: string; avatarUrl: string; role?: UserRole };

export type UpdateProfileInput = { name?: string; avatarUrl?: string };

export type ChangePasswordInput = { currentPassword: string; newPassword: string };

export type AuthSession = {
  user: User;
  token: string;
  /** Exchanged at POST /auth/refresh for a new session. */
  refreshToken: string;
  /** When `token` expires (Unix seconds). */
  expiresAt: number;
};

export type PlantImageKey = 'mango' | 'lemon' | 'seedlings' | 'strawberry';
export type ZoneImage = PlantImageKey | (string & {});
export type PumpState = 'running' | 'idle';
export type IrrigationMode = 'auto' | 'manual';

export type Zone = {
  id: ZoneId;
  label: string;
  name: string;
  plant: string;
  image: ZoneImage;
  sensorChannel: number;
  moisture: number;
  temperature: number;
  ph: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  lastReadingAt: string;
  baseThreshold: number;
  effectiveThreshold: number;
  pump: { state: PumpState; since: string | null };
  lastWateredAt: string | null;
  waterUsedTodayL: number;
  flowRateLpm: number;
};

export type TrendPoint = { timestamp: string; moisture: number };

export type WateringEvent = {
  id: string;
  recordNo: number;
  zoneId: ZoneId;
  zoneName: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  waterUsedL: number;
  moistureBefore: number;
  moistureAfter: number;
};

export type ComponentStatus = 'active' | 'connected' | 'standby' | 'offline';

export type SystemStatus = {
  online: boolean;
  simulated: boolean;
  deviceName: string;
  liveChannels: number[];
  lastSyncAt: string;
  wifi: { ssid: string; rssi: number };
  ipAddress: string;
  firmwareVersion: string;
  components: { controller: ComponentStatus; dataLogging: ComponentStatus; relay: ComponentStatus };
};

export type NotificationKind =
  | 'irrigation_started'
  | 'irrigation_completed'
  | 'low_moisture'
  | 'high_temperature'
  | 'device_offline'
  | 'device_online'
  | 'threshold_updated';

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  zoneId?: ZoneId;
  createdAt: string;
  read: boolean;
};

export type AppSettings = {
  dynamicThreshold: boolean;
  defaultThreshold: number;
  irrigationMode: IrrigationMode;
  manualPumpOn: boolean;
  notifications: { irrigation: boolean; lowMoisture: boolean; highTemperature: boolean; connectivity: boolean };
};

export type NewZoneInput = {
  plant: string;
  name: string;
  image: ZoneImage;
  sensorChannel: number;
  baseThreshold: number;
};

export type UpdateZoneInput = Partial<NewZoneInput>;

export type MonitoringSnapshot = {
  zones: Zone[];
  trends: Record<ZoneId, TrendPoint[]>;
  history: WateringEvent[];
  notifications: AppNotification[];
  system: SystemStatus;
  settings: AppSettings;
};

export type LiveEvent =
  | { type: 'zone'; zone: Zone }
  | { type: 'watering'; event: WateringEvent }
  | { type: 'notification'; notification: AppNotification }
  | { type: 'system'; system: SystemStatus };

export type AdminTableName =
  | 'profiles'
  | 'devices'
  | 'zones'
  | 'sensor_readings'
  | 'watering_events'
  | 'notifications'
  | 'user_settings';

export type AdminUserDeviceSummary = {
  id: string;
  name: string;
  online: boolean;
  simulated: boolean;
  demoOffline: boolean;
  firmwareVersion: string;
  lastSeenAt: string | null;
};

export type AdminUserSummary = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: UserRole;
  emailConfirmed: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  device: AdminUserDeviceSummary | null;
  zoneCount: number;
  wateringCount: number;
};

export type AdminOverview = {
  health: {
    supabase: 'ok' | 'unreachable';
    runtime: 'local' | 'supabase-edge';
    version: string;
    checkedAt: string;
  };
  counts: {
    users: number;
    unconfirmedUsers: number;
    devices: number;
    devicesOnline: number;
    devicesSimulated: number;
    zones: number;
    pumpsRunning: number;
    sensorReadings: number;
    wateringEvents: number;
    notifications: number;
    unreadNotifications: number;
  };
  totalWaterUsedL: number;
  recentWatering: WateringEvent[];
  recentAlerts: AppNotification[];
};

export type AdminTablePage = {
  table: AdminTableName;
  total: number;
  limit: number;
  offset: number;
  rows: Record<string, unknown>[];
};

export type AdminCleanupResult = {
  deletedReadings: number;
  deletedNotifications: number;
  deletedWateringEvents: number;
  ranAt: string;
};

export type AdminRecoveryInput = { mode: 'email' } | { mode: 'set_password'; newPassword: string };
