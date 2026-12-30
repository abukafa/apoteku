import {
  compareTableValues,
  type ColumnDataType,
  type SortDirection
} from "$lib/components/ui/DataTable.types";

export function applyTableSort<T>(
  items: T[],
  sortKey: string,
  sortDirection: SortDirection,
  getValue: (item: T, key: string) => unknown,
  getDataType?: (key: string) => ColumnDataType
): T[] {
  if (!sortKey || !sortDirection) return items;
  const dtype = getDataType ? getDataType(sortKey) : "string";
  return [...items].sort((a, b) =>
    compareTableValues(getValue(a, sortKey), getValue(b, sortKey), sortDirection, dtype)
  );
}

export function paginateSlice<T>(
  items: T[],
  currentPage: number,
  pageSize: number
): { paged: T[]; totalPages: number; safePage: number } {
  const size = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * size;
  return {
    paged: items.slice(start, start + size),
    totalPages,
    safePage
  };
}
