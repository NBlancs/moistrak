import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts } from '@/theme';
import type { ComponentStatus } from '@/types/domain';

import { Text } from './text';

export type ChipTone = 'good' | 'info' | 'warning' | 'danger' | 'neutral';

const TONES: Record<ChipTone, { background: string; text: string; dot: string }> = {
  good: { background: colors.primarySoft, text: colors.primary, dot: colors.success },
  info: { background: colors.infoSoft, text: '#1F5FBF', dot: colors.info },
  warning: { background: colors.warningSoft, text: '#8A5A00', dot: '#E0A526' },
  danger: { background: colors.dangerSoft, text: colors.dangerText, dot: colors.danger },
  neutral: { background: '#EEF1EF', text: colors.textMuted, dot: '#9AA39E' },
};

type StatusChipProps = {
  label: string;
  tone?: ChipTone;
  style?: StyleProp<ViewStyle>;
};

/** Soft tinted pill with a status dot ("Live", "Connected", "Below threshold"…). */
export function StatusChip({ label, tone = 'good', style }: StatusChipProps) {
  const palette = TONES[tone];
  return (
    <View style={[styles.chip, { backgroundColor: palette.background }, style]}>
      <View style={[styles.dot, { backgroundColor: palette.dot }]} />
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const COMPONENT_STATUS: Record<ComponentStatus, { label: string; tone: ChipTone }> = {
  active: { label: 'Active', tone: 'good' },
  connected: { label: 'Connected', tone: 'good' },
  standby: { label: 'Standby', tone: 'warning' },
  offline: { label: 'Offline', tone: 'danger' },
};

/** Chip for an ESP32 / relay / logging status. */
export function ComponentStatusChip({ status }: { status: ComponentStatus }) {
  return <StatusChip {...COMPONENT_STATUS[status]} />;
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
});
