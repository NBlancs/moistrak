import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts, shadow, spacing } from '@/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Tone = 'good' | 'info' | 'warning' | 'danger' | 'neutral';

const TONES: Record<Tone, { bubble: string; icon: string; dot: string }> = {
  good: { bubble: colors.primarySoft, icon: colors.primary, dot: colors.success },
  info: { bubble: colors.infoSoft, icon: colors.info, dot: colors.info },
  warning: { bubble: colors.warningSoft, icon: '#B7791F', dot: '#E0A526' },
  danger: { bubble: colors.dangerSoft, icon: colors.dangerText, dot: colors.danger },
  neutral: { bubble: '#EEF1EF', icon: colors.textMuted, dot: '#9AA39E' },
};

type StatTileProps = {
  icon: IconName;
  value: string;
  label: string;
  status?: string;
  tone?: Tone;
};

/** White outlined tile for a single reading (temperature, pump, Wi-Fi, history totals). */
export function StatTile({ icon, value, label, status, tone = 'good' }: StatTileProps) {
  const palette = TONES[tone];
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}${status ? `, ${status}` : ''}`}>
      <View style={[styles.bubble, { backgroundColor: palette.bubble }]}>
        <MaterialCommunityIcons name={icon} size={20} color={palette.icon} />
      </View>
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      {!!status && (
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: palette.dot }]} />
          <Text style={styles.status} numberOfLines={1}>
            {status}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 22,
    padding: 14,
    ...shadow.soft,
  },
  bubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  value: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
  },
  label: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: spacing.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  status: {
    flexShrink: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.text,
  },
});
