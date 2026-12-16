import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PaginationBar } from '@/components/admin/pagination-bar';
import { SettingRow, ToggleRow } from '@/components/settings/setting-row';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionTitle } from '@/components/ui/section-title';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/services';
import { colors, fonts, spacing } from '@/theme';
import type { AdminCleanupResult, AdminUserSummary } from '@/types/domain';
import { confirmAction, showAlert } from '@/utils/alert';
import { timeAgo } from '@/utils/format';
import { paginateList } from '@/utils/pagination';

const PAGE_SIZE = 5;

type MaintenanceTabProps = {
  users: AdminUserSummary[];
  now: number;
  onRefresh: () => Promise<void> | void;
};

/** System maintenance tools: retention cleanup, notification pruning, and fleet controls. */
export function MaintenanceTab({ users, now, onRefresh }: MaintenanceTabProps) {
  const [busy, setBusy] = useState<'cleanup' | 'clear-read' | 'clear-all' | string | null>(null);
  const [lastCleanup, setLastCleanup] = useState<AdminCleanupResult | null>(null);
  const [devicePage, setDevicePage] = useState(1);

  const devices = users.flatMap((user) => (user.device ? [{ owner: user.email, device: user.device }] : []));
  const pagedDevices = paginateList(devices, devicePage, PAGE_SIZE);

  const triggerCleanup = () => {
    confirmAction(
      'Run retention cleanup?',
      'Deletes sensor readings older than 14 days, notifications older than 30 days, and watering history older than 90 days.',
      'Run cleanup',
      async () => {
        setBusy('cleanup');
        try {
          const result = await api.admin.runCleanup({ readingsDays: 14, notificationsDays: 30, wateringDays: 90 });
          setLastCleanup(result);
          showAlert(
            'Cleanup completed',
            `Removed ${result.deletedReadings} readings, ${result.deletedNotifications} notifications, and ${result.deletedWateringEvents} watering events.`,
          );
          await onRefresh();
        } catch (caught) {
          showAlert('Cleanup failed', errorMessage(caught));
        } finally {
          setBusy(null);
        }
      },
    );
  };

  const triggerClearNotifications = (readOnly: boolean) => {
    confirmAction(
      readOnly ? 'Clear read notifications?' : 'Clear ALL notifications?',
      readOnly
        ? 'Removes notifications that users have already marked as read.'
        : 'Removes every notification across all users in Supabase.',
      readOnly ? 'Clear read' : 'Clear all',
      async () => {
        setBusy(readOnly ? 'clear-read' : 'clear-all');
        try {
          const { deletedCount } = await api.admin.clearNotifications(readOnly);
          showAlert('Notifications cleared', `Deleted ${deletedCount} notification${deletedCount === 1 ? '' : 's'}.`);
          await onRefresh();
        } catch (caught) {
          showAlert('Action failed', errorMessage(caught));
        } finally {
          setBusy(null);
        }
      },
    );
  };

  const patchDevice = async (deviceId: string, patch: { simulated?: boolean; demoOffline?: boolean }) => {
    setBusy(deviceId);
    try {
      await api.admin.updateDevice(deviceId, patch);
      await onRefresh();
    } catch (caught) {
      showAlert('Could not update device', errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.root}>
      <SectionTitle title="Database Retention Cleanup" />
      <Card style={styles.card}>
        <SettingRow
          icon="broom"
          label="Prune expired records"
          description="14d sensor readings · 30d notifications · 90d watering events"
        />
        {lastCleanup && (
          <Text style={styles.cleanupNote}>
            Last run {timeAgo(lastCleanup.ranAt, now)}: -{lastCleanup.deletedReadings} readings, -
            {lastCleanup.deletedNotifications} alerts, -{lastCleanup.deletedWateringEvents} events.
          </Text>
        )}
        <Button
          title="Run retention cleanup"
          loading={busy === 'cleanup'}
          disabled={busy !== null}
          onPress={triggerCleanup}
        />
      </Card>

      <SectionTitle title="Notification Maintenance" />
      <Card style={styles.card}>
        <SettingRow
          icon="bell-remove-outline"
          label="Prune notification backlog"
          description="Clear read notifications safely, or reset all alerts across accounts."
        />
        <View style={styles.rowActions}>
          <Button
            title="Clear read"
            variant="secondary"
            loading={busy === 'clear-read'}
            disabled={busy !== null}
            onPress={() => triggerClearNotifications(true)}
            style={styles.action}
          />
          <Button
            title="Clear all"
            variant="danger"
            loading={busy === 'clear-all'}
            disabled={busy !== null}
            onPress={() => triggerClearNotifications(false)}
            style={styles.action}
          />
        </View>
      </Card>

      <SectionTitle
        title="Device Fleet Controls"
        meta={
          pagedDevices.totalPages > 1
            ? `Page ${pagedDevices.currentPage}/${pagedDevices.totalPages}`
            : `${devices.length} device${devices.length === 1 ? '' : 's'}`
        }
      />
      {pagedDevices.items.length === 0 ? (
        <Card>
          <Text variant="caption" style={styles.empty}>
            No ESP32 controllers registered yet.
          </Text>
        </Card>
      ) : (
        pagedDevices.items.map(({ owner, device }) => (
          <Card key={device.id} style={styles.deviceCard}>
            <SettingRow
              icon="chip"
              label={device.name}
              description={`${owner} · ${device.firmwareVersion} · Seen ${timeAgo(device.lastSeenAt, now)}`}
              danger={!device.online}
            />
            <ToggleRow
              divider
              icon="flask-outline"
              label="Simulated telemetry"
              description="Virtual ESP32 pg_cron simulator vs physical hardware"
              enabled={device.simulated}
              onChange={(simulated) => patchDevice(device.id, { simulated })}
            />
            <ToggleRow
              divider
              icon="access-point-network-off"
              label="Demo offline override"
              description="Force device offline for connectivity alerts testing"
              enabled={device.demoOffline}
              onChange={(demoOffline) => patchDevice(device.id, { demoOffline })}
            />
          </Card>
        ))
      )}
      <PaginationBar
        currentPage={pagedDevices.currentPage}
        totalPages={pagedDevices.totalPages}
        startIndex={pagedDevices.startIndex}
        endIndex={pagedDevices.endIndex}
        totalItems={pagedDevices.totalItems}
        onPageChange={setDevicePage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.xs,
  },
  card: {
    gap: spacing.md,
  },
  cleanupNote: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.primary,
  },
  rowActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  action: {
    flex: 1,
    paddingHorizontal: 14,
  },
  deviceCard: {
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
