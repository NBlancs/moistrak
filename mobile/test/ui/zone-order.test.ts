import { describe, expect, it } from 'vitest';

import { createMockApi } from '@/services/mock/mock-api';
import { computeSiblingShift, computeTargetIndex, reorderList } from '@/utils/zone-order';

describe('zone-order helpers', () => {
  it('reorders items cleanly without mutating the source array', () => {
    const items = ['z1', 'z2', 'z3', 'z4'];
    expect(reorderList(items, 3, 0)).toEqual(['z4', 'z1', 'z2', 'z3']);
    expect(reorderList(items, 0, 2)).toEqual(['z2', 'z3', 'z1', 'z4']);
    expect(reorderList(items, 1, 1)).toEqual(['z1', 'z2', 'z3', 'z4']);
    expect(items).toEqual(['z1', 'z2', 'z3', 'z4']);
  });

  it('computes clamped target slot index from vertical drag translation', () => {
    expect(computeTargetIndex(0, 0, 120, 4)).toBe(0);
    expect(computeTargetIndex(0, 130, 120, 4)).toBe(1);
    expect(computeTargetIndex(0, 600, 120, 4)).toBe(3);
    expect(computeTargetIndex(3, -250, 120, 4)).toBe(1);
    expect(computeTargetIndex(1, -500, 120, 4)).toBe(0);
  });

  it('shifts only sibling cards between the origin and target slots', () => {
    // Dragging index 0 down to index 2 -> indices 1 and 2 shift up by -120
    expect(computeSiblingShift(0, 0, 2, 120)).toBe(0);
    expect(computeSiblingShift(1, 0, 2, 120)).toBe(-120);
    expect(computeSiblingShift(2, 0, 2, 120)).toBe(-120);
    expect(computeSiblingShift(3, 0, 2, 120)).toBe(0);

    // Dragging index 3 up to index 1 -> indices 1 and 2 shift down by +120
    expect(computeSiblingShift(0, 3, 1, 120)).toBe(0);
    expect(computeSiblingShift(1, 3, 1, 120)).toBe(120);
    expect(computeSiblingShift(2, 3, 1, 120)).toBe(120);
    expect(computeSiblingShift(3, 3, 1, 120)).toBe(0);
  });

  it('reorders zones and renumbers labels on mockApi', async () => {
    const mock = createMockApi();
    const initial = await mock.getSnapshot();
    const reversedIds = [...initial.zones].reverse().map((z) => z.id);
    const updated = await mock.reorderZones(reversedIds);

    expect(updated.map((z) => z.id)).toEqual(reversedIds);
    expect(updated.map((z) => z.label)).toEqual(reversedIds.map((_, i) => `Zone ${i + 1}`));
  });
});
