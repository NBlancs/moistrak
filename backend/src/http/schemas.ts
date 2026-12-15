import { z } from 'zod';

const email = z
  .string({ error: 'Please enter your email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "That email doesn't look right." }));
const password = z
  .string({ error: 'Please enter your password.' })
  .min(6, { error: 'Password must be at least 6 characters.' })
  .max(72, { error: 'Password must be at most 72 characters.' });
const threshold = z
  .number({ error: 'Threshold must be a number.' })
  .int({ error: 'Threshold must be a whole number.' })
  .min(10, { error: 'Threshold must be between 10% and 80%.' })
  .max(80, { error: 'Threshold must be between 10% and 80%.' });

export const loginBody = z.object({ email, password: z.string().min(1, { error: 'Please enter your password.' }) });

export const registerBody = z.object({
  name: z.string().trim().min(2, { error: 'Please enter your name.' }).max(80),
  email,
  password,
});

export const emailBody = z.object({ email });

export const refreshBody = z.object({ refreshToken: z.string().min(10, { error: 'Missing refresh token.' }) });

export const profilePatchBody = z
  .object({
    name: z.string().trim().min(2, { error: 'Username must be at least 2 characters.' }).max(80),
    avatarUrl: z
      .string({ error: 'Invalid profile image URL.' })
      .trim()
      .max(500)
      .refine((value) => /^https?:\/\/.+/.test(value), { error: 'Profile image must be an http(s) URL.' }),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No profile changes to save.' });

export const changePasswordBody = z.object({
  currentPassword: z.string({ error: 'Please enter your current password.' }).min(1, { error: 'Please enter your current password.' }),
  newPassword: password,
});

export const zoneIdParam = z.object({ id: z.uuid({ error: 'Zone not found.' }) });

export const thresholdBody = z.object({ threshold });

const PRESET_IMAGES = new Set(['mango', 'lemon', 'seedlings', 'strawberry']);
const zoneImage = z
  .string({ error: 'Pick or upload a photo for the zone.' })
  .trim()
  .min(1, { error: 'Pick or upload a photo for the zone.' })
  .max(500)
  .refine((value) => PRESET_IMAGES.has(value) || /^https?:\/\/.+/.test(value), {
    error: 'Pick a preset photo or upload an image.',
  });

export const newZoneBody = z.object({
  plant: z.string().trim().min(2, { error: 'Enter the plant name.' }).max(60),
  name: z.string().trim().min(1, { error: 'Enter a name for the pot or bed.' }).max(60),
  image: zoneImage,
  sensorChannel: z.number().int().min(1, { error: 'Pick a sensor channel.' }).max(8, { error: 'Pick a sensor channel.' }),
  baseThreshold: threshold,
});

export const updateZoneBody = z
  .object({
    plant: z.string().trim().min(2, { error: 'Enter the plant name.' }).max(60),
    name: z.string().trim().min(1, { error: 'Enter a name for the pot or bed.' }).max(60),
    image: zoneImage,
    sensorChannel: z.number().int().min(1, { error: 'Pick a sensor channel.' }).max(8, { error: 'Pick a sensor channel.' }),
    baseThreshold: threshold,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes to save.' });

export const zonePhotoBody = z.object({
  base64: z.string().min(16, { error: 'Missing image data.' }).max(4_500_000, { error: 'Image is too large (max 3 MB).' }),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp'], { error: 'Only JPEG, PNG, or WebP images are supported.' }),
});

export const reorderZonesBody = z.object({
  zoneIds: z.array(z.uuid({ error: 'Invalid zone ID.' })).min(1).max(32),
});

export const settingsBody = z
  .object({
    dynamicThreshold: z.boolean(),
    defaultThreshold: threshold,
    irrigationMode: z.enum(['auto', 'manual']),
    manualPumpOn: z.boolean(),
    notifications: z
      .object({
        irrigation: z.boolean(),
        lowMoisture: z.boolean(),
        highTemperature: z.boolean(),
        connectivity: z.boolean(),
      })
      .partial(),
  })
  .partial();

export const readNotificationsBody = z.object({
  ids: z.array(z.string().max(20)).max(500).optional(),
});

export const demoDeviceBody = z
  .object({
    online: z.boolean({ error: '`online` must be true or false.' }).optional(),
    simulated: z.boolean({ error: '`simulated` must be true or false.' }).optional(),
  })
  .refine((val) => val.online !== undefined || val.simulated !== undefined, {
    message: 'Specify `online` or `simulated`.',
  });

const cursorValue = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
/** GET /live?event=<id>&notification=<id> — both omitted on a client's first poll. */
export const liveQuery = z
  .object({ event: cursorValue.optional(), notification: cursorValue.optional() })
  .transform(({ event, notification }) =>
    event === undefined || notification === undefined ? null : { event, notification },
  );

const deviceReading = z.object({
  sensorChannel: z.number().int().min(1).max(8),
  moisture: z.number().min(0).max(100),
  temperature: z.number().min(-20).max(80).optional(),
  ph: z.number().min(0).max(14).optional(),
  nitrogen: z.number().min(0).max(5000).optional(),
  phosphorus: z.number().min(0).max(5000).optional(),
  potassium: z.number().min(0).max(5000).optional(),
  pumpState: z.enum(['running', 'idle']).optional(),
  waterUsedTodayL: z.number().min(0).max(10000).optional(),
  flowRateLpm: z.number().min(0).transform((value) => Math.min(200, value)).optional(),
});

const deviceWateringEvent = z.object({
  sensorChannel: z.number().int().min(1).max(8),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  waterUsedL: z.number().min(0).max(10000),
  moistureBefore: z.number().min(0).max(100),
  moistureAfter: z.number().min(0).max(100),
});

export const deviceSyncBody = z.object({
  firmwareVersion: z.string().trim().min(1).max(40).optional(),
  wifiSsid: z.string().trim().min(1).max(64).optional(),
  wifiRssi: z.number().int().min(-127).max(0).optional(),
  ipAddress: z.union([z.ipv4(), z.ipv6()]).optional(),
  handover: z.boolean().optional(),
  readings: z.array(deviceReading).min(1).max(8),
  wateringEvents: z.array(deviceWateringEvent).max(20).optional(),
});

export type DeviceSyncInput = z.infer<typeof deviceSyncBody>;

export const userIdParam = z.object({ id: z.uuid({ error: 'User not found.' }) });
export const deviceIdParam = z.object({ id: z.uuid({ error: 'Device not found.' }) });

export const adminRecoveryBody = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('email') }),
  z.object({ mode: z.literal('set_password'), newPassword: password }),
]);

export const adminRoleBody = z.object({
  role: z.enum(['admin', 'user'], { error: 'Role must be admin or user.' }),
});

export const adminTableParam = z.object({
  table: z.enum(
    ['profiles', 'devices', 'zones', 'sensor_readings', 'watering_events', 'notifications', 'user_settings'],
    { error: 'Unknown database table.' },
  ),
});

export const adminTableQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const adminDevicePatchBody = z
  .object({
    simulated: z.boolean().optional(),
    demoOffline: z.boolean().optional(),
  })
  .refine((val) => val.simulated !== undefined || val.demoOffline !== undefined, {
    message: 'Specify `simulated` or `demoOffline`.',
  });

export const adminCleanupBody = z.object({
  readingsDays: z.number().int().min(1).max(365).default(14),
  notificationsDays: z.number().int().min(1).max(365).default(30),
  wateringDays: z.number().int().min(1).max(365).default(90),
});

export const adminClearNotificationsBody = z.object({
  readOnly: z.boolean().default(true),
});
