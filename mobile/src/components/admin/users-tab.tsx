import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PaginationBar } from '@/components/admin/pagination-bar';
import { Avatar } from '@/components/avatar';
import { Card } from '@/components/ui/card';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { colors, fonts, radius, spacing } from '@/theme';
import type { AdminUserSummary } from '@/types/domain';
import { timeAgo } from '@/utils/format';
import { paginateList } from '@/utils/pagination';

const PAGE_SIZE = 5;

type UserFilter = 'all' | 'admins' | 'unconfirmed';

type UsersTabProps = {
  users: AdminUserSummary[];
  now: number;
  onSelectUser: (user: AdminUserSummary) => void;
};

/** Searchable, paginated directory of Supabase user accounts and their device/zone reports. */
export function UsersTab({ users, now, onSelectUser }: UsersTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [page, setPage] = useState(1);

  const query = search.trim().toLowerCase();
  const filtered = users.filter((user) => {
    if (filter === 'admins' && user.role !== 'admin') return false;
    if (filter === 'unconfirmed' && user.emailConfirmed) return false;
    if (!query) return true;
    return user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query);
  });

  const paged = paginateList(filtered, page, PAGE_SIZE);

  const filters: { id: UserFilter; label: string }[] = [
    { id: 'all', label: `All (${users.length})` },
    { id: 'admins', label: `Admins (${users.filter((u) => u.role === 'admin').length})` },
    { id: 'unconfirmed', label: `Unconfirmed (${users.filter((u) => !u.emailConfirmed).length})` },
  ];

  return (
    <View style={styles.root}>
      <Card style={styles.banner}>
        <MaterialCommunityIcons name="lock-reset" size={18} color={colors.primary} />
        <Text style={styles.bannerText}>
          Account recovery: tap any user below to send a password reset email, set a temporary password, or confirm their email.
        </Text>
      </Card>

      <TextField
        label="Search users"
        placeholder="Search by name or email"
        value={search}
        onChangeText={(value) => {
          setSearch(value);
          setPage(1);
        }}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <View style={styles.filterRow}>
        {filters.map((item) => {
          const active = filter === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setFilter(item.id);
                setPage(1);
              }}
              style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, pressed && styles.pressed]}>
              <Text style={[styles.filterText, active && styles.filterTextActive]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {paged.items.length === 0 ? (
        <Card>
          <Text variant="caption" style={styles.empty}>
            No matching user accounts found.
          </Text>
        </Card>
      ) : (
        paged.items.map((user) => (
          <Pressable
            key={user.id}
            accessibilityRole="button"
            accessibilityLabel={`Manage ${user.name}`}
            onPress={() => onSelectUser(user)}
            style={({ pressed }) => [pressed && styles.pressed]}>
            <Card style={styles.userCard}>
              <View style={styles.userTop}>
                <Avatar uri={user.avatarUrl} seed={user.id} size={46} />
                <View style={styles.userCopy}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {user.name}
                  </Text>
                  <Text style={styles.userEmail} numberOfLines={1}>
                    {user.email}
                  </Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
              </View>

              <View style={styles.chips}>
                <StatusChip
                  tone={user.role === 'admin' ? 'info' : 'neutral'}
                  label={user.role === 'admin' ? 'Admin' : 'User'}
                />
                <StatusChip
                  tone={user.emailConfirmed ? 'good' : 'warning'}
                  label={user.emailConfirmed ? 'Confirmed' : 'Unconfirmed'}
                />
                {user.device ? (
                  <StatusChip
                    tone={user.device.online ? 'good' : 'danger'}
                    label={user.device.online ? 'ESP32 online' : 'ESP32 offline'}
                  />
                ) : (
                  <StatusChip tone="neutral" label="No device" />
                )}
              </View>

              <Text style={styles.userStats}>
                {user.zoneCount} zone{user.zoneCount === 1 ? '' : 's'} · {user.wateringCount} watering events · Last sign-in{' '}
                {timeAgo(user.lastSignInAt, now)}
              </Text>
            </Card>
          </Pressable>
        ))
      )}

      <PaginationBar
        currentPage={paged.currentPage}
        totalPages={paged.totalPages}
        startIndex={paged.startIndex}
        endIndex={paged.endIndex}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderColor: '#CFE6D8',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  bannerText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.primary,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  filterChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  filterText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  filterTextActive: {
    color: colors.primary,
  },
  pressed: {
    opacity: 0.78,
  },
  userCard: {
    gap: spacing.sm,
  },
  userTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  userCopy: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 15,
    color: colors.text,
  },
  userEmail: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  userStats: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.textMuted,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
