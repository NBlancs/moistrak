import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

// react-native-web colors the "on" thumb with its own prop (not in the RN types).
const WEB_THUMB = Platform.OS === 'web' ? ({ activeThumbColor: colors.white } as object) : {};

type SettingRowProps = {
  icon: IconName;
  label: string;
  description?: string;
  value?: string;
  right?: ReactNode;
  /** Draws a divider above the row. */
  divider?: boolean;
  /** Red icon bubble, e.g. for an offline device. */
  danger?: boolean;
};

/** A settings line: soft icon bubble, label, and a value / control on the right. */
export function SettingRow({ icon, label, description, value, right, divider = false, danger = false }: SettingRowProps) {
  return (
    <View style={[styles.row, divider && styles.divider]}>
      <View style={[styles.bubble, danger && styles.bubbleDanger]}>
        <MaterialCommunityIcons name={icon} size={19} color={danger ? colors.dangerText : colors.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.label}>{label}</Text>
        {!!description && <Text style={styles.description}>{description}</Text>}
      </View>
      {!!value && (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      )}
      {right}
    </View>
  );
}

type ToggleRowProps = Omit<SettingRowProps, 'right' | 'value'> & {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
};

export function ToggleRow({ enabled, onChange, ...row }: ToggleRowProps) {
  return (
    <SettingRow
      {...row}
      right={
        <Switch
          accessibilityLabel={row.label}
          value={enabled}
          onValueChange={onChange}
          trackColor={{ false: '#D5DDD8', true: colors.primary }}
          thumbColor={colors.white}
          ios_backgroundColor="#D5DDD8"
          {...WEB_THUMB}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bubble: {
    alignSelf: 'flex-start',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  bubbleDanger: {
    backgroundColor: colors.dangerSoft,
  },
  copy: {
    flex: 1,
    gap: 2,
    minHeight: 36,
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  description: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  value: {
    maxWidth: '48%',
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
