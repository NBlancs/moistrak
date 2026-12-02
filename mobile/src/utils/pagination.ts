export type PageSlice<T> = {
  items: T[];
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  totalItems: number;
};

/** Pure pagination helper that clamps `page` to valid bounds and slices the list. */
export function paginateList<T>(items: readonly T[], page: number, pageSize: number): PageSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.max(1, Math.min(totalPages, Math.floor(page || 1)));
  const startIndex = (currentPage - 1) * safeSize;
  const sliced = items.slice(startIndex, startIndex + safeSize);

  return {
    items: sliced,
    currentPage,
    totalPages,
    startIndex,
    endIndex: startIndex + sliced.length,
    totalItems,
  };
}
