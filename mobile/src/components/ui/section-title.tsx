import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme';

import { Text } from './text';

type SectionTitleProps = {
  title: string;
  /** Muted text on the right ("Last 6 hours"). */
  meta?: string;
  /** Custom element on the right (e.g. an "Add zone" button); replaces `meta`. */
  action?: ReactNode;
  first?: boolean;
};

/** Green Poppins section heading used across the main screens. */
export function SectionTitle({ title, meta, action, first = false }: SectionTitleProps) {
  return (
    <View style={[styles.row, first && styles.first]}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {action ?? (!!meta && <Text style={styles.meta}>{meta}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: 30,
    marginBottom: spacing.md,
  },
  first: {
    marginTop: spacing.xxl,
  },
  title: {
    fontFamily: fonts.headingBold,
    fontSize: 19,
    lineHeight: 26,
    color: colors.primary,
  },
  meta: {
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
});
