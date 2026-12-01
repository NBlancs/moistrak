import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

import { spacing } from '@/theme';

export type SheetMetricsInput = {
  windowHeight: number;
  keyboardHeight: number;
  topInset: number;
  bottomInset: number;
};

export type SheetMetrics = {
  /** Applied to the backdrop so the sheet lifts cleanly above the soft keyboard. */
  backdropPaddingBottom: number;
  /** Applied inside the sheet; avoids double-padding safe area when keyboard is visible. */
  sheetPaddingBottom: number;
  /** Constrains sheet height so all fields stay below the status bar and above the keyboard. */
  maxSheetHeight: number;
};

/** Pure layout calculation for keyboard-safe bottom sheets on Android & iOS. */
export function computeSheetMetrics({
  windowHeight,
  keyboardHeight,
  topInset,
  bottomInset,
}: SheetMetricsInput): SheetMetrics {
  const kb = Math.max(0, Math.round(keyboardHeight));
  const top = Math.max(0, Math.round(topInset));
  const bottom = Math.max(0, Math.round(bottomInset));
  const available = Math.max(220, Math.round(windowHeight - kb - top - 16));
  const closedCap = Math.round(windowHeight * 0.9);

  return {
    backdropPaddingBottom: kb,
    sheetPaddingBottom: kb > 0 ? spacing.md : Math.max(spacing.xl, bottom + spacing.md),
    maxSheetHeight: kb > 0 ? available : Math.min(available, closedCap),
  };
}

/**
 * Tracks the active soft keyboard height reliably inside both normal screens and
 * transparent Android `Modal` dialogs (where `adjustResize` and `KeyboardAvoidingView`
 * with `undefined` behavior do not shrink or lift modal content).
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}
