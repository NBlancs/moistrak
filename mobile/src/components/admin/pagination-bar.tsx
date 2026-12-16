import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts, radius, spacing } from '@/theme';

type PaginationBarProps = {
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  totalItems: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
};

/** Shared Prev / Page X of Y / Next pill bar matching MOISTRAK's notification pagination. */
export function PaginationBar({
  currentPage,
  totalPages,
  startIndex,
  endIndex,
  totalItems,
  disabled = false,
  onPageChange,
}: PaginationBarProps) {
  if (totalPages <= 1) return null;

  const hasPrev = currentPage > 1 && !disabled;
  const hasNext = currentPage < totalPages && !disabled;

  return (
    <View style={styles.pagination}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous page"
        disabled={!hasPrev}
        onPress={() => onPageChange(Math.max(1, currentPage - 1))}
        style={({ pressed }) => [styles.pageButton, !hasPrev && styles.pageButtonDisabled, pressed && hasPrev && styles.pressed]}>
        <MaterialCommunityIcons name="chevron-left" size={18} color={hasPrev ? colors.primary : colors.textMuted} />
        <Text style={[styles.pageButtonText, !hasPrev && styles.pageButtonTextDisabled]}>Prev</Text>
      </Pressable>

      <View style={styles.pageInfo}>
        <Text style={styles.pageTitle}>
          Page {currentPage} of {totalPages}
        </Text>
        <Text style={styles.pageRange}>
          {startIndex + 1}–{endIndex} of {totalItems}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next page"
        disabled={!hasNext}
        onPress={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        style={({ pressed }) => [styles.pageButton, !hasNext && styles.pageButtonDisabled, pressed && hasNext && styles.pressed]}>
        <Text style={[styles.pageButtonText, !hasNext && styles.pageButtonTextDisabled]}>Next</Text>
        <MaterialCommunityIcons name="chevron-right" size={18} color={hasNext ? colors.primary : colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  pageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  pageButtonDisabled: {
    borderColor: colors.border,
    backgroundColor: '#F5F7F6',
  },
  pageButtonText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.primary,
  },
  pageButtonTextDisabled: {
    color: colors.textMuted,
  },
  pageInfo: {
    alignItems: 'center',
  },
  pageTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.text,
  },
  pageRange: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.78,
  },
});
