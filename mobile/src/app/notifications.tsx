import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { useNow } from '@/hooks/use-now';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, radius, shadow, spacing } from '@/theme';
import type { AppNotification, NotificationKind } from '@/types/domain';
import { timeAgo } from '@/utils/format';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const KIND: Record<NotificationKind, { icon: IconName; color: string; background: string }> = {
  irrigation_started: { icon: 'water-pump', color: colors.info, background: '#E3EEFD' },
  irrigation_completed: { icon: 'water-check', color: '#15803D', background: '#E3F6EA' },
  low_moisture: { icon: 'water-alert', color: colors.danger, background: '#FDE7E7' },
  high_temperature: { icon: 'thermometer-alert', color: '#D97706', background: '#FFF1DD' },
  device_offline: { icon: 'wifi-off', color: '#5F6368', background: '#ECECEC' },
  device_online: { icon: 'wifi', color: '#15803D', background: '#E3F6EA' },
  threshold_updated: { icon: 'tune-variant', color: colors.primary, background: '#E3F2EA' },
};

/** In-app notification center (irrigation events, alerts, connectivity). */
export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const { notifications, unreadCount, markNotificationsRead } = useMoistrak();
  const now = useNow(30_000);

  const open = (notification: AppNotification) => {
    if (!notification.read) markNotificationsRead([notification.id]);
    if (notification.zoneId) router.navigate({ pathname: '/zones/[id]', params: { id: notification.zoneId } });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        {unreadCount > 0 && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => markNotificationsRead()}>
            <Text style={styles.markAll}>Mark all as read</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
        ListHeaderComponent={
          <View style={styles.titleBlock}>
            <Text variant="title" accessibilityRole="header">
              Notifications
            </Text>
            <Text variant="caption">{unreadCount ? `${unreadCount} unread` : 'You are all caught up'}</Text>
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={<Text variant="caption" style={styles.empty}>No notifications yet.</Text>}
        renderItem={({ item }) => <NotificationItem notification={item} now={now} onPress={() => open(item)} />}
      />
    </View>
  );
}

function NotificationItem({ notification, now, onPress }: { notification: AppNotification; now: number; onPress: () => void }) {
  const kind = KIND[notification.kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${notification.read ? '' : 'Unread. '}${notification.title}. ${notification.message}. ${timeAgo(notification.createdAt, now)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.item, !notification.read && styles.itemUnread, pressed && styles.pressed]}>
      <View style={[styles.icon, { backgroundColor: kind.background }]}>
        <MaterialCommunityIcons name={kind.icon} size={22} color={kind.color} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{notification.title}</Text>
        <Text style={styles.message}>{notification.message}</Text>
        <Text style={styles.time}>{timeAgo(notification.createdAt, now)}</Text>
      </View>
      {!notification.read && <View style={styles.unreadDot} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  markAll: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.primary,
  },
  content: {
    paddingHorizontal: spacing.screen,
  },
  titleBlock: {
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  separator: {
    height: spacing.md,
  },
  item: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  itemUnread: {
    backgroundColor: '#F5FBF7',
    borderColor: '#CFE6D8',
    ...shadow.soft,
  },
  pressed: {
    opacity: 0.8,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  message: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: '#3D4842',
  },
  time: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: 2,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
    marginTop: 6,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.xxl,
  },
});
