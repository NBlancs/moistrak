import { describe, expect, it } from 'vitest';

import { paginateList } from '@/utils/pagination';

describe('paginateList', () => {
  it('handles empty lists cleanly with 1 page', () => {
    expect(paginateList([], 1, 10)).toEqual({
      items: [],
      currentPage: 1,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      totalItems: 0,
    });
  });

  it('slices pages accurately and clamps out-of-range page numbers', () => {
    const data = Array.from({ length: 23 }, (_, i) => `n-${i + 1}`);

    const page1 = paginateList(data, 1, 10);
    expect(page1.items).toHaveLength(10);
    expect(page1.items[0]).toBe('n-1');
    expect(page1.totalPages).toBe(3);
    expect(page1.startIndex).toBe(0);
    expect(page1.endIndex).toBe(10);

    const page3 = paginateList(data, 3, 10);
    expect(page3.items).toEqual(['n-21', 'n-22', 'n-23']);
    expect(page3.startIndex).toBe(20);
    expect(page3.endIndex).toBe(23);

    // Out-of-bounds clamping
    expect(paginateList(data, 99, 10).currentPage).toBe(3);
    expect(paginateList(data, 0, 10).currentPage).toBe(1);
    expect(paginateList(data, -4, 10).currentPage).toBe(1);
  });
});
