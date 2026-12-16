import * as Notifications from 'expo-notifications';
import type { Href } from 'expo-router';
import { Platform } from 'react-native';

import type { AppNotification, AppSettings, NotificationKind } from '@/types/domain';

export const PUSH_CHANNEL_ID = 'moistrak-alerts';

export type PushPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export const NOTIFICATION_PREFERENCE_MAP: Partial<Record<NotificationKind, keyof AppSettings['notifications']>> = {
  irrigation_started: 'irrigation',
  irrigation_completed: 'irrigation',
  low_moisture: 'lowMoisture',
  high_temperature: 'highTemperature',
  device_offline: 'connectivity',
  device_online: 'connectivity',
};

let configured = false;

/** Returns true when a live notification should trigger a local OS push alert. */
export function shouldDeliverPush(
  notification: AppNotification,
  settings: AppSettings | null,
  deliveredIds: ReadonlySet<string>,
): boolean {
  if (notification.read || deliveredIds.has(notification.id)) return false;
  if (!settings) return true;
  const preference = NOTIFICATION_PREFERENCE_MAP[notification.kind];
  return preference ? settings.notifications[preference] : true;
}

/** Resolves the deep-link target when a user taps a push notification. */
export function getNotificationRoute(data: Record<string, unknown> | undefined): Href {
  const zoneId = data?.zoneId;
  if (typeof zoneId === 'string' && zoneId.trim().length > 0) {
    return { pathname: '/zones/[id]', params: { id: zoneId } };
  }
  return '/notifications';
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: 'MOISTRAK Alerts',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#0B5E3A',
    sound: 'default',
  });
}

/** Configures foreground presentation and Android notification channel once per launch. */
export function configurePushNotifications(): void {
  if (Platform.OS === 'web' || configured) return;
  configured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });

  void ensureAndroidChannel().catch(() => undefined);
}

/** Reads the current OS push notification permission status. */
export async function getPushPermissionStatus(): Promise<PushPermissionStatus> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unsupported';
  }
}

/** Requests OS push notification permission (Android 13+ POST_NOTIFICATIONS / iOS) if needed. */
export async function requestPushPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await ensureAndroidChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

/** Displays a native OS push alert immediately for an incoming MOISTRAK event. */
export async function deliverLocalPush(notification: AppNotification): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    await ensureAndroidChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: notification.title,
        body: notification.message,
        sound: 'default',
        data: {
          notificationId: notification.id,
          zoneId: notification.zoneId ?? null,
          kind: notification.kind,
        },
      },
      trigger: null,
    });
  } catch {
    // Non-fatal: the in-app notification center still holds the alert.
  }
}

/** Triggers a sample native push notification from Settings to verify device delivery. */
export async function sendTestPushNotification(): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'Push notifications are only supported on Android and iOS devices.' };
  }
  const granted = await requestPushPermission();
  if (!granted) {
    return {
      ok: false,
      reason: 'Notification permission is disabled. Enable notifications for MOISTRAK in your device settings.',
    };
  }
  await deliverLocalPush({
    id: `test-${Date.now()}`,
    kind: 'irrigation_started',
    title: 'MOISTRAK Push Alerts Active',
    message: 'You will receive real-time alerts for watering cycles, low moisture, high soil temperature, and ESP32 status.',
    createdAt: new Date().toISOString(),
    read: false,
  });
  return { ok: true };
}

/** Subscribes to notification taps and returns an unsubscribe callback. */
export function subscribeToNotificationTaps(onNavigate: (target: Href) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as Record<string, unknown> | undefined;
    onNavigate(getNotificationRoute(data));
  });
  return () => {
    subscription.remove();
  };
}
