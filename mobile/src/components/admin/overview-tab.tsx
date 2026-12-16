import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PaginationBar } from '@/components/admin/pagination-bar';
import { Card } from '@/components/ui/card';
import { SectionTitle } from '@/components/ui/section-title';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';
import type { AdminOverview } from '@/types/domain';
import { formatDuration, formatLiters, timeAgo } from '@/utils/format';
import { paginateList } from '@/utils/pagination';

const PAGE_SIZE = 5;

type OverviewTabProps = {
  overview: AdminOverview;
  now: number;
};

/** System KPIs, health check, recent watering reports, and recent alerts across all users. */
export function OverviewTab({ overview, now }: OverviewTabProps) {
  const { counts, health, totalWaterUsedL, recentWatering, recentAlerts } = overview;
  const [wateringPage, setWateringPage] = useState(1);
  const [alertsPage, setAlertsPage] = useState(1);

  const pagedWatering = paginateList(recentWatering, wateringPage, PAGE_SIZE);
  const pagedAlerts = paginateList(recentAlerts, alertsPage, PAGE_SIZE);

  const metrics = [
    {
      label: 'Users',
      value: String(counts.users),
      meta: counts.unconfirmedUsers > 0 ? `${counts.unconfirmedUsers} unconfirmed` : 'All verified',
      icon: 'account-group-outline' as const,
      tone: colors.primarySoft,
      iconColor: colors.primary,
    },
    {
      label: 'Devices Online',
      value: `${counts.devicesOnline}/${counts.devices}`,
      meta: `${counts.devicesSimulated} simulated`,
      icon: 'chip' as const,
      tone: counts.devicesOnline > 0 ? colors.primarySoft : colors.dangerSoft,
      iconColor: counts.devicesOnline > 0 ? colors.primary : colors.dangerText,
    },
    {
      label: 'Zones & Pumps',
      value: String(counts.zones),
      meta: `${counts.pumpsRunning} pump${counts.pumpsRunning === 1 ? '' : 's'} running`,
      icon: 'sprout-outline' as const,
      tone: colors.primarySoft,
      iconColor: colors.primary,
    },
    {
      label: 'Watering Events',
      value: String(counts.wateringEvents),
      meta: `${formatLiters(totalWaterUsedL)} total`,
      icon: 'water-outline' as const,
      tone: colors.infoSoft,
      iconColor: colors.info,
    },
    {
      label: 'Sensor Readings',
      value: String(counts.sensorReadings),
      meta: 'Logged telemetry rows',
      icon: 'chart-line' as const,
      tone: colors.primarySoft,
      iconColor: colors.primary,
    },
    {
      label: 'Unread Alerts',
      value: String(counts.unreadNotifications),
      meta: `${counts.notifications} total notifications`,
      icon: 'bell-outline' as const,
      tone: counts.unreadNotifications > 0 ? colors.warningSoft : colors.primarySoft,
      iconColor: counts.unreadNotifications > 0 ? '#8A5A00' : colors.primary,
    },
  ];

  return (
    <View style={styles.root}>
      <SectionTitle title="Supabase & System Health" meta={`Checked ${timeAgo(health.checkedAt, now)}`} />
      <Card style={styles.healthCard}>
        <View style={styles.healthRow}>
          <Text style={styles.healthLabel}>Database & Auth</Text>
          <StatusChip
            tone={health.supabase === 'ok' ? 'good' : 'danger'}
            label={health.supabase === 'ok' ? 'Supabase OK' : 'Unreachable'}
          />
        </View>
        <View style={[styles.healthRow, styles.divider]}>
          <Text style={styles.healthLabel}>API Runtime</Text>
          <Text style={styles.healthValue}>
            {health.runtime === 'supabase-edge' ? 'Supabase Edge' : 'Local Server'} · v{health.version}
          </Text>
        </View>
      </Card>

      <SectionTitle title="System Metrics" />
      <View style={styles.grid}>
        {metrics.map((item) => (
          <Card key={item.label} style={styles.metricCard}>
            <View style={[styles.metricBubble, { backgroundColor: item.tone }]}>
              <MaterialCommunityIcons name={item.icon} size={20} color={item.iconColor} />
            </View>
            <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
              {item.value}
            </Text>
            <Text style={styles.metricLabel}>{item.label}</Text>
            <Text style={styles.metricMeta} numberOfLines={1}>
              {item.meta}
            </Text>
          </Card>
        ))}
      </View>

      <SectionTitle
        title="Recent Watering Reports"
        meta={
          pagedWatering.totalPages > 1
            ? `Page ${pagedWatering.currentPage}/${pagedWatering.totalPages}`
            : `${recentWatering.length} latest`
        }
      />
      <Card style={styles.listCard}>
        {pagedWatering.items.length === 0 ? (
          <Text variant="caption" style={styles.empty}>
            No watering events recorded yet.
          </Text>
        ) : (
          pagedWatering.items.map((event, index) => (
            <View key={event.id} style={[styles.reportRow, index > 0 && styles.divider]}>
              <View style={styles.reportCopy}>
                <Text style={styles.reportTitle}>
                  ID:{event.recordNo} · {event.zoneName}
                </Text>
                <Text style={styles.reportMeta}>
                  {formatDuration(event.durationSec)} · {formatLiters(event.waterUsedL)} · {event.moistureBefore}% →{' '}
                  {event.moistureAfter}%
                </Text>
              </View>
              <Text style={styles.reportTime}>{timeAgo(event.endedAt, now)}</Text>
            </View>
          ))
        )}
      </Card>
      <PaginationBar
        currentPage={pagedWatering.currentPage}
        totalPages={pagedWatering.totalPages}
        startIndex={pagedWatering.startIndex}
        endIndex={pagedWatering.endIndex}
        totalItems={pagedWatering.totalItems}
        onPageChange={setWateringPage}
      />

      <SectionTitle
        title="Recent System Alerts"
        meta={
          pagedAlerts.totalPages > 1
            ? `Page ${pagedAlerts.currentPage}/${pagedAlerts.totalPages}`
            : `${recentAlerts.length} latest`
        }
      />
      <Card style={styles.listCard}>
        {pagedAlerts.items.length === 0 ? (
          <Text variant="caption" style={styles.empty}>
            No alerts recorded yet.
          </Text>
        ) : (
          pagedAlerts.items.map((alert, index) => (
            <View key={alert.id} style={[styles.reportRow, index > 0 && styles.divider]}>
              <View style={styles.reportCopy}>
                <Text style={styles.reportTitle}>{alert.title}</Text>
                <Text style={styles.reportMeta} numberOfLines={2}>
                  {alert.message}
                </Text>
              </View>
              <View style={styles.alertRight}>
                <StatusChip tone={alert.read ? 'neutral' : 'info'} label={alert.read ? 'Read' : 'Unread'} />
                <Text style={styles.reportTime}>{timeAgo(alert.createdAt, now)}</Text>
              </View>
            </View>
          ))
        )}
      </Card>
      <PaginationBar
        currentPage={pagedAlerts.currentPage}
        totalPages={pagedAlerts.totalPages}
        startIndex={pagedAlerts.startIndex}
        endIndex={pagedAlerts.endIndex}
        totalItems={pagedAlerts.totalItems}
        onPageChange={setAlertsPage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.xs,
  },
  healthCard: {
    paddingVertical: spacing.sm,
  },
  healthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  healthLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    color: colors.text,
  },
  healthValue: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textMuted,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  metricCard: {
    width: '48%',
    flexGrow: 1,
    padding: spacing.lg,
    gap: 4,
  },
  metricBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  metricValue: {
    fontFamily: fonts.headingBold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.text,
  },
  metricLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.text,
  },
  metricMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.textMuted,
  },
  listCard: {
    paddingVertical: spacing.xs,
  },
  reportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  reportCopy: {
    flex: 1,
    gap: 2,
  },
  reportTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    color: colors.text,
  },
  reportMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  alertRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  reportTime: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.textMuted,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
