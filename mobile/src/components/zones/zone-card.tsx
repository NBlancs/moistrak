import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { resolvePlantImage } from '@/constants/plant-images';
import { colors, fonts, shadow, spacing } from '@/theme';
import type { Zone } from '@/types/domain';
import { formatPercent, formatPh, formatTemperature, timeAgo } from '@/utils/format';
import { CONDITION_COLORS, getZoneCondition } from '@/utils/moisture';

type ZoneCardProps = {
  zone: Zone;
  now: number;
  liveChannel?: boolean;
  onPress: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
};

/** One zone in the Plants list: photo, name, status and moisture. Soft red when below threshold. */
export function ZoneCard({ zone, now, liveChannel = false, onPress, onEdit, onDelete }: ZoneCardProps) {
  const condition = getZoneCondition(zone);
  const alert = condition === 'below_threshold';

  const status =
    condition === 'below_threshold'
      ? zone.pump.state === 'running'
        ? 'Below threshold · watering'
        : 'Below threshold'
      : condition === 'watering'
        ? 'Watering now'
        : `Last watered ${timeAgo(zone.lastWateredAt, now)}`;
  const statusColor = alert ? colors.dangerText : condition === 'watering' ? '#1F5FBF' : colors.textMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${zone.label}, ${zone.name}. Moisture ${formatPercent(zone.moisture)}, temperature ${formatTemperature(zone.temperature)}, pH ${formatPh(zone.ph)}. ${status}`}
      accessibilityHint="Opens plant details"
      onPress={onPress}
      style={({ pressed }) => [styles.card, alert && styles.cardAlert, pressed && styles.pressed]}>
      <Image source={resolvePlantImage(zone.image)} style={styles.photo} contentFit="cover" />
      <View style={styles.body}>
        <Text style={styles.overline}>
          {zone.label} · CH {zone.sensorChannel}
          {liveChannel ? ' · ESP32 LIVE' : ''}
        </Text>
        <Text style={styles.name} numberOfLines={1}>
          {zone.name}
        </Text>
        <View style={styles.statusRow}>
          {alert ? (
            <MaterialCommunityIcons name="alert-circle-outline" size={14} color={statusColor} />
          ) : (
            <View style={[styles.dot, { backgroundColor: CONDITION_COLORS[condition] }]} />
          )}
          <Text style={[styles.status, { color: statusColor }]} numberOfLines={1}>
            {status}
          </Text>
        </View>
        <Text style={styles.metrics} numberOfLines={1}>
          {formatTemperature(zone.temperature)} · pH {formatPh(zone.ph)} · NPK {Math.round(zone.nitrogen)}-{Math.round(zone.phosphorus)}-{Math.round(zone.potassium)}
        </Text>
      </View>
      <View style={styles.meter}>
        <Text style={[styles.percent, alert && styles.percentAlert]}>{formatPercent(zone.moisture)}</Text>
        <ProgressBar value={zone.moisture} color={alert ? colors.danger : colors.primary} height={5} style={styles.bar} />
      </View>
      {(onEdit || onDelete) && (
        <View style={styles.actions}>
          {onEdit && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${zone.name}`}
              hitSlop={6}
              onPress={(event) => {
                event.stopPropagation();
                onEdit();
              }}
              style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
              <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.primary} />
            </Pressable>
          )}
          {onDelete && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${zone.name}`}
              hitSlop={6}
              onPress={(event) => {
                event.stopPropagation();
                onDelete();
              }}
              style={({ pressed }) => [styles.actionButton, styles.deleteButton, pressed && styles.pressed]}>
              <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.dangerText} />
            </Pressable>
          )}
        </View>
      )}
      {!onEdit && !onDelete && <MaterialCommunityIcons name="chevron-right" size={22} color="#9AA39E" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...shadow.soft,
  },
  cardAlert: {
    backgroundColor: '#FFF7F5',
    borderColor: '#F4CFC6',
  },
  pressed: {
    opacity: 0.85,
  },
  photo: {
    width: 58,
    height: 58,
    borderRadius: 18,
  },
  body: {
    flex: 1,
  },
  overline: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.6,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  name: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  status: {
    flexShrink: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
  metrics: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
    marginTop: 2,
  },
  meter: {
    alignItems: 'flex-end',
    gap: 6,
    width: 54,
  },
  percent: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
  },
  percentAlert: {
    color: colors.dangerText,
  },
  bar: {
    width: 50,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  deleteButton: {
    backgroundColor: colors.dangerSoft,
  },
});
