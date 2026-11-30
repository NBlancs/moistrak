import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';
import type { Zone } from '@/types/domain';
import { formatDuration, formatLiters, timeAgo } from '@/utils/format';

type IrrigationCardProps = {
  zone: Zone;
  dynamicThreshold: boolean;
  now: number;
  onOpenPlant: () => void;
};

/** How the automatic, threshold-controlled irrigation is behaving for this zone. */
export function IrrigationCard({ zone, dynamicThreshold, now, onOpenPlant }: IrrigationCardProps) {
  const running = zone.pump.state === 'running';
  const heatAdjustment = zone.effectiveThreshold - zone.baseThreshold;

  const rows: [string, string][] = [
    [
      running ? 'Watering for' : 'Last watered',
      running && zone.pump.since ? formatDuration((now - Date.parse(zone.pump.since)) / 1000) : timeAgo(zone.lastWateredAt, now),
    ],
    ['Water used today', formatLiters(zone.waterUsedTodayL)],
    ['Your threshold', `${zone.baseThreshold}%`],
    ['Dynamic threshold', dynamicThreshold ? (heatAdjustment > 0 ? `On · +${heatAdjustment}% now` : 'On') : 'Off'],
  ];

  return (
    <Card>
      <View style={styles.header}>
        <View style={[styles.bubble, running && styles.bubbleRunning]}>
          <MaterialCommunityIcons name={running ? 'water-pump' : 'sprout'} size={22} color={running ? colors.info : colors.primary} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Automatic irrigation</Text>
          <Text style={styles.subtitle}>
            {running
              ? 'Moisture fell below the threshold, so the pump is watering now.'
              : `The pump starts on its own when moisture drops below ${zone.effectiveThreshold}%.`}
          </Text>
        </View>
        <View style={[styles.state, running && styles.stateRunning]}>
          <Text style={[styles.stateText, running && styles.stateTextRunning]}>{running ? 'WATERING' : 'ON'}</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.rows}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
      </View>

      <Button
        title={`View ${zone.plant}`}
        emphasized
        onPress={onOpenPlant}
        accessibilityHint="Opens plant details and the threshold setting"
        style={styles.cta}
        labelStyle={styles.ctaLabel}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  bubble: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  bubbleRunning: {
    backgroundColor: colors.infoSoft,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  state: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  stateRunning: {
    backgroundColor: colors.infoSoft,
  },
  stateText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.8,
    color: colors.primary,
  },
  stateTextRunning: {
    color: colors.info,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.lg,
  },
  rows: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rowLabel: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  rowValue: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  cta: {
    marginTop: spacing.xl,
  },
  ctaLabel: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 2,
  },
});
