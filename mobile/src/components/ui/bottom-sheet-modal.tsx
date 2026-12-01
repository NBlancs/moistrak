import type { PropsWithChildren } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { computeSheetMetrics, useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { colors, radius, spacing } from '@/theme';

type BottomSheetModalProps = PropsWithChildren<{
  visible?: boolean;
  onClose: () => void;
}>;

/**
 * Standard MOISTRAK bottom sheet modal with Android & iOS keyboard avoidance.
 * Lifts above the soft keyboard and constrains height so text inputs and action
 * buttons always remain visible and scrollable.
 */
export function BottomSheetModal({ visible = true, onClose, children }: BottomSheetModalProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const metrics = computeSheetMetrics({
    windowHeight,
    keyboardHeight,
    topInset: insets.top,
    bottomInset: insets.bottom,
  });

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingBottom: metrics.backdropPaddingBottom }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { maxHeight: metrics.maxSheetHeight, paddingBottom: metrics.sheetPaddingBottom }]}>
          <View style={styles.handle} />
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            automaticallyAdjustKeyboardInsets>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D0D0D0',
  },
  content: {
    padding: spacing.xl,
    gap: spacing.md,
  },
});
