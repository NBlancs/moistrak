import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';
import type { WateringEvent } from '@/types/domain';
import { formatDate, formatDuration, formatLiters, formatTime } from '@/utils/format';

/** One irrigation record (Figma 6), in the Home screen's card style. */
export function RecordCard({ event }: { event: WateringEvent }) {
  const metrics: [string, string][] = [
    ['Start', formatTime(event.startedAt)],
    ['End', formatTime(event.endedAt)],
    ['Duration', formatDuration(event.durationSec)],
    ['Water', formatLiters(event.waterUsedL)],
  ];

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.bubble}>
          <MaterialCommunityIcons name="water-check-outline" size={20} color={colors.primary} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.name} numberOfLines={1}>
            {event.zoneName}
          </Text>
          <Text style={styles.date}>{formatDate(event.startedAt)} · Automatic</Text>
        </View>
        <View style={styles.id}>
          <Text style={styles.idText}>ID:{event.recordNo}</Text>
        </View>
      </View>

      <View style={styles.metrics}>
        {metrics.map(([label, value]) => (
          <View key={label} style={styles.metric}>
            <Text style={styles.metricLabel}>{label.toUpperCase()}</Text>
            <Text style={styles.metricValue} numberOfLines={1}>
              {value}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.moisture}>
        <Text style={styles.moistureLabel}>Soil moisture</Text>
        <View style={styles.moistureValues}>
          <Text style={styles.before}>{event.moistureBefore}%</Text>
          <MaterialCommunityIcons name="arrow-right" size={16} color={colors.textMuted} />
          <Text style={styles.after}>{event.moistureAfter}%</Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  headerCopy: {
    flex: 1,
  },
  name: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  date: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.3,
    color: colors.textMuted,
  },
  id: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#EEF1EF',
  },
  idText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
  metrics: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.8,
    color: colors.textMuted,
  },
  metricValue: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  moisture: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  moistureLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  moistureValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  before: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    color: '#B7791F',
  },
  after: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.primary,
  },
});
