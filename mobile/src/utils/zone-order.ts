/**
 * Pure reorder math for drag-and-drop zone cards.
 * Kept framework-free so it can be unit-tested directly with Vitest.
 */

export function reorderList<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (items.length <= 1) return [...items];
  const from = Math.max(0, Math.min(items.length - 1, Math.round(fromIndex)));
  const to = Math.max(0, Math.min(items.length - 1, Math.round(toIndex)));
  if (from === to) return [...items];

  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Computes the hovered slot index while dragging vertically by `translationY`. */
export function computeTargetIndex(
  fromIndex: number,
  translationY: number,
  itemStride: number,
  count: number,
): number {
  if (count <= 1 || itemStride <= 0) return 0;
  const offset = Math.round(translationY / itemStride);
  return Math.max(0, Math.min(count - 1, fromIndex + offset));
}

/**
 * Vertical shift (in px) applied to a non-dragged sibling card at `index`
 * so the list smoothly opens a gap at `targetIndex`.
 */
export function computeSiblingShift(
  index: number,
  fromIndex: number,
  targetIndex: number,
  itemStride: number,
): number {
  if (index === fromIndex || fromIndex === targetIndex || itemStride <= 0) return 0;
  if (fromIndex < targetIndex && index > fromIndex && index <= targetIndex) return -itemStride;
  if (fromIndex > targetIndex && index >= targetIndex && index < fromIndex) return itemStride;
  return 0;
}
