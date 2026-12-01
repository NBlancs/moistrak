import { describe, expect, it } from 'vitest';

import { computeSheetMetrics } from '@/hooks/use-keyboard-height';
import { spacing } from '@/theme';

describe('computeSheetMetrics', () => {
  it('uses 90% height cap and safe-area bottom padding when keyboard is closed', () => {
    const metrics = computeSheetMetrics({
      windowHeight: 800,
      keyboardHeight: 0,
      topInset: 32,
      bottomInset: 24,
    });

    expect(metrics.backdropPaddingBottom).toBe(0);
    expect(metrics.sheetPaddingBottom).toBe(24 + spacing.md);
    expect(metrics.maxSheetHeight).toBe(720);
  });

  it('lifts the sheet above the Android keyboard and constrains height below the status bar', () => {
    const metrics = computeSheetMetrics({
      windowHeight: 800,
      keyboardHeight: 320,
      topInset: 32,
      bottomInset: 24,
    });

    expect(metrics.backdropPaddingBottom).toBe(320);
    expect(metrics.sheetPaddingBottom).toBe(spacing.md);
    expect(metrics.maxSheetHeight).toBe(800 - 320 - 32 - 16);
    expect(metrics.maxSheetHeight + metrics.backdropPaddingBottom + 32).toBeLessThanOrEqual(800);
  });

  it('enforces a minimum usable sheet height on very short viewports', () => {
    const metrics = computeSheetMetrics({
      windowHeight: 500,
      keyboardHeight: 340,
      topInset: 40,
      bottomInset: 0,
    });

    expect(metrics.backdropPaddingBottom).toBe(340);
    expect(metrics.maxSheetHeight).toBe(220);
  });
});
