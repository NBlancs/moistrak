import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DataTab } from '@/components/admin/data-tab';
import { MaintenanceTab } from '@/components/admin/maintenance-tab';
import { OverviewTab } from '@/components/admin/overview-tab';
import { UserRecoverySheet } from '@/components/admin/user-recovery-sheet';
import { UsersTab } from '@/components/admin/users-tab';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useNow } from '@/hooks/use-now';
import { api, errorMessage } from '@/services';
import { useAuth } from '@/store/auth-provider';
import { colors, fonts, radius, shadow, spacing } from '@/theme';
import type { AdminOverview, AdminTableName, AdminTablePage, AdminUserSummary } from '@/types/domain';
import { confirmAction } from '@/utils/alert';

type AdminTab = 'overview' | 'users' | 'data' | 'maintenance';

const TABS: { id: AdminTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'data', label: 'Data' },
  { id: 'maintenance', label: 'Maint.' },
];

const TABLE_PAGE_SIZE = 25;

/** Admin console for account recovery, user & table reports, and system maintenance. */
export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const { session, signOut } = useAuth();
  const now = useNow(30_000);
  const isAdmin = session?.user.role === 'admin';

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(isAdmin);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUserSummary | null>(null);

  const [table, setTable] = useState<AdminTableName>('zones');
  const [tablePage, setTablePage] = useState<AdminTablePage | null>(null);
  const [tableLoading, setTableLoading] = useState(false);

  const loadCore = useCallback(async (isRefresh = false) => {
    if (!isAdmin) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [nextOverview, nextUsers] = await Promise.all([api.admin.getOverview(), api.admin.listUsers()]);
      setOverview(nextOverview);
      setUsers(nextUsers);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  const loadTable = useCallback(async (target: AdminTableName, offset = 0) => {
    if (!isAdmin) return;
    setTableLoading(true);
    try {
      const page = await api.admin.getTablePage(target, TABLE_PAGE_SIZE, offset);
      setTablePage(page);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setTableLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    Promise.all([api.admin.getOverview(), api.admin.listUsers()])
      .then(([nextOverview, nextUsers]) => {
        if (cancelled) return;
        setOverview(nextOverview);
        setUsers(nextUsers);
        setError(null);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const selectTab = (nextTab: AdminTab) => {
    setTab(nextTab);
    if (nextTab === 'data' && (!tablePage || tablePage.table !== table)) {
      void loadTable(table, 0);
    }
  };

  const selectTable = (nextTable: AdminTableName) => {
    setTable(nextTable);
    void loadTable(nextTable, 0);
  };

  const handleRefresh = async () => {
    await loadCore(true);
    if (tab === 'data') await loadTable(table, tablePage?.offset ?? 0);
  };

  if (!isAdmin) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.restrictedWrap}>
          <Card style={styles.restrictedCard}>
            <MaterialCommunityIcons name="shield-lock-outline" size={40} color={colors.dangerText} />
            <Text variant="heading">Administrator access required</Text>
            <Text variant="caption" style={styles.restrictedCopy}>
              Only administrator accounts can access recovery tools, user reports, and Supabase maintenance controls.
            </Text>
            <Button
              title="Back to Settings"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
              style={styles.restrictedBtn}
            />
          </Card>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Log out"
          onPress={() => confirmAction('Log out?', 'Sign out of the Admin Dashboard?', 'Log out', signOut)}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="logout" size={21} color={colors.dangerText} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Admin Dashboard
          </Text>
          {!!session?.user.email && (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {session.user.email}
            </Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh admin data"
          onPress={handleRefresh}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="refresh" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <View style={styles.tabBar} accessibilityRole="tablist">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => selectTab(item.id)}
              style={({ pressed }) => [styles.tabPill, active && styles.tabPillActive, pressed && styles.pressed]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1} adjustsFontSizeToFit>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}>
        {!!error && (
          <Card tone="alert" style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title="Retry" variant="secondary" onPress={() => loadCore(false)} />
          </Card>
        )}

        {loading && !overview ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="caption">Loading Supabase admin metrics…</Text>
          </View>
        ) : (
          <>
            {tab === 'overview' && overview && <OverviewTab overview={overview} now={now} />}
            {tab === 'users' && <UsersTab users={users} now={now} onSelectUser={setSelectedUser} />}
            {tab === 'data' && (
              <DataTab
                table={table}
                page={tablePage}
                loading={tableLoading}
                onSelectTable={selectTable}
                onPageChange={(nextOffset) => loadTable(table, nextOffset)}
              />
            )}
            {tab === 'maintenance' && <MaintenanceTab users={users} now={now} onRefresh={() => loadCore(true)} />}
          </>
        )}
      </ScrollView>

      {selectedUser && (
        <UserRecoverySheet
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onUpdated={() => loadCore(true)}
        />
      )}
    </View>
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
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    textAlign: 'center',
    fontFamily: fonts.headingBold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.primary,
  },
  headerSubtitle: {
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.78,
  },
  tabBar: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginHorizontal: spacing.screen,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: '#EEF3EF',
  },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
  },
  tabPillActive: {
    backgroundColor: colors.primary,
    ...shadow.soft,
  },
  tabText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.white,
  },
  content: {
    paddingHorizontal: spacing.screen,
    gap: spacing.md,
  },
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl * 2,
  },
  errorCard: {
    gap: spacing.md,
  },
  errorText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.dangerText,
  },
  restrictedWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
  },
  restrictedCard: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xxl,
  },
  restrictedCopy: {
    textAlign: 'center',
  },
  restrictedBtn: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
});
