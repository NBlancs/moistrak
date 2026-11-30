import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAuth } from '@/store/auth-provider';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, shadow, spacing } from '@/theme';

import { Avatar } from './avatar';
import { Text } from './ui/text';

/** Notifications bell (with unread badge) and profile avatar, as white circles over the header photo. */
export function HeaderActions({ showProfile = true }: { showProfile?: boolean }) {
  const { unreadCount } = useMoistrak();
  const { session } = useAuth();

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        hitSlop={8}
        onPress={() => router.push('/notifications')}
        style={({ pressed }) => [styles.circle, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="bell-outline" size={22} color={colors.text} />
        {unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </View>
        )}
      </Pressable>
      {showProfile && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
          onPress={() => router.navigate('/settings')}
          style={({ pressed }) => [styles.avatarRing, pressed && styles.pressed]}>
          <Avatar uri={session?.user.avatarUrl} seed={session?.user.id} size={40} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  avatarRing: {
    padding: 2,
    borderRadius: 24,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  pressed: {
    opacity: 0.7,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  badgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.white,
  },
});
