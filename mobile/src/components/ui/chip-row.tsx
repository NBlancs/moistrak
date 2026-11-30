import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme';

import { Text } from './text';

export type ChipOption<T extends string> = {
  key: T;
  label: string;
  /** Optional status dot color. */
  dot?: string;
  disabled?: boolean;
};

type ChipRowProps<T extends string> = {
  options: ChipOption<T>[];
  selected: T;
  onSelect: (key: T) => void;
  /** Scroll horizontally (default) or wrap onto multiple lines. */
  wrap?: boolean;
  /** `outlined` = Login-style pills: dark outline, solid green when selected. */
  variant?: 'default' | 'outlined';
};

export function ChipRow<T extends string>({ options, selected, onSelect, wrap = false, variant = 'default' }: ChipRowProps<T>) {
  const outlined = variant === 'outlined';

  const chips = options.map((option) => {
    const active = option.key === selected;
    return (
      <Pressable
        key={option.key}
        accessibilityRole="button"
        accessibilityState={{ selected: active, disabled: option.disabled }}
        disabled={option.disabled}
        onPress={() => onSelect(option.key)}
        style={({ pressed }) => [
          styles.chip,
          outlined && styles.chipOutlined,
          active && styles.chipActive,
          option.disabled && styles.chipDisabled,
          pressed && styles.chipPressed,
        ]}>
        {option.dot && (
          <View style={[styles.dot, { backgroundColor: option.dot }, outlined && active && styles.dotOnActive]} />
        )}
        <Text style={[styles.label, outlined && styles.labelOutlined, active && styles.labelActive]}>{option.label}</Text>
      </Pressable>
    );
  });

  if (wrap) return <View style={styles.wrap}>{chips}</View>;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingRight: spacing.screen,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  chipOutlined: {
    height: 42,
    paddingVertical: 0,
    paddingHorizontal: 18,
    gap: spacing.sm,
    borderWidth: 2,
    borderColor: colors.inputBorder,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipDisabled: {
    opacity: 0.4,
  },
  chipPressed: {
    opacity: 0.8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotOnActive: {
    borderWidth: 1.5,
    borderColor: colors.white,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primary,
  },
  labelOutlined: {
    fontFamily: fonts.button,
    fontSize: 14,
    lineHeight: 20,
    color: '#333333',
  },
  labelActive: {
    color: colors.white,
  },
});
