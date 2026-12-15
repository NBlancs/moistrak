/**
 * Domain models shared by the UI and the API layer.
 *
 * These double as the data contract for the future backend: whatever the server
 * (or the ESP32 bridge) returns should be mapped into these shapes inside
 * `src/services/http`, so screens never need to change when the backend lands.
 * All timestamps are ISO-8601 strings; moisture is 0–100 (%); temperature is °C.
 */

export type ZoneId = string;

export type UserRole = 'admin' | 'user';

export type User = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  role?: UserRole;
};

export type UpdateProfileInput = {
  name?: string;
  avatarUrl?: string;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};

export type AuthSession = {
  user: User;
  token: string;
  /** Exchanged for a new session when `token` expires (real backend only). */
  refreshToken?: string;
  /** When `token` expires (Unix seconds). */
  expiresAt?: number;
};

export type SocialProvider = 'facebook' | 'instagram';

/** Keys of the bundled plant photos (see `src/constants/plant-images.ts`). */
export type PlantImageKey = 'mango' | 'lemon' | 'seedlings' | 'strawberry';
export type ZoneImage = PlantImageKey | (string & {});

export type PumpState = 'running' | 'idle';
export type IrrigationMode = 'auto' | 'manual';

export type Zone = {
  id: ZoneId;
  /** Short label shown in lists, e.g. "Zone 1". */
  label: string;
  /** Container / location name, e.g. "Mango Pot". */
  name: string;
  /** Plant name used as the detail screen title, e.g. "Mango". */
  plant: string;
  image: ZoneImage;
  /** ESP32 input the soil sensor is wired to. */
  sensorChannel: number;

  /** Latest soil moisture reading (%). */
  moisture: number;
  /** Latest soil temperature reading (°C). */
  temperature: number;
  /** Latest soil pH reading (0–14). */
  ph: number;
  /** Latest soil nitrogen reading (mg/kg). */
  nitrogen: number;
  /** Latest soil phosphorus reading (mg/kg). */
  phosphorus: number;
  /** Latest soil potassium reading (mg/kg). */
  potassium: number;
  lastReadingAt: string;

  /** User-defined threshold (%). Irrigation starts below this. */
  baseThreshold: number;
  /** Threshold the ESP32 is actually using after temperature adjustment (%). */
  effectiveThreshold: number;

  pump: {
    state: PumpState;
    /** When the pump entered its current state. */
    since: string | null;
  };
  lastWateredAt: string | null;
  waterUsedTodayL: number;
  /** Instantaneous water flow rate from the FS300A sensor (L/min). */
  flowRateLpm: number;
};

export type TrendPoint = {
  timestamp: string;
  moisture: number;
};

export type WateringEvent = {
  id: string;
  /** Sequential record number shown as "ID:n". */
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
  /** Whether the app can currently reach the device over Wi-Fi. */
  online: boolean;
  /** True while readings come from the simulated ESP32 rather than physical hardware. */
  simulated: boolean;
  deviceName: string;
  liveChannels: number[];
  lastSyncAt: string;
  wifi: { ssid: string; rssi: number };
  ipAddress: string;
  firmwareVersion: string;
  components: {
    controller: ComponentStatus;
    dataLogging: ComponentStatus;
    relay: ComponentStatus;
  };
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
  /** Let the ESP32 raise the threshold on hot days (temperature compensation). */
  dynamicThreshold: boolean;
  /** Threshold pre-filled when adding a new zone (%). */
  defaultThreshold: number;
  /** Automatic threshold irrigation vs manual pump on/off override. */
  irrigationMode: IrrigationMode;
  /** Desired pump state when `irrigationMode === 'manual'`. */
  manualPumpOn: boolean;
  notifications: {
    irrigation: boolean;
    lowMoisture: boolean;
    highTemperature: boolean;
    connectivity: boolean;
  };
};

export type NewZoneInput = {
  plant: string;
  name: string;
  image: ZoneImage;
  sensorChannel: number;
  baseThreshold: number;
};

export type UpdateZoneInput = Partial<NewZoneInput>;

/** Everything the app needs to render after sign-in. */
export type MonitoringSnapshot = {
  zones: Zone[];
  trends: Record<ZoneId, TrendPoint[]>;
  history: WateringEvent[];
  notifications: AppNotification[];
  system: SystemStatus;
  settings: AppSettings;
};

/** Real-time messages pushed by the device/backend (WebSocket, MQTT, etc.). */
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
