/**
 * Helpers for multi-page table selection.
 *
 * Select-all on the checkbox means the current page only. Callers may also
 * select every matching row across pages by fetching all IDs.
 */

export function mergeSelectionCache<T extends { id: number }>(
  cache: Record<number, T>,
  items: T[]
): Record<number, T> {
  if (items.length === 0) {
    return cache;
  }
  let changed = false;
  const next = { ...cache };
  for (const item of items) {
    if (next[item.id] !== item) {
      next[item.id] = item;
      changed = true;
    }
  }
  return changed ? next : cache;
}

export function resolveSelectedItems<T extends { id: number }>(
  selectedIds: number[],
  cache: Record<number, T>
): T[] {
  const resolved: T[] = [];
  for (const id of selectedIds) {
    const item = cache[id];
    if (item) {
      resolved.push(item);
    }
  }
  return resolved;
}

export function toggleIdInSelection(
  selectedIds: number[],
  id: number
): number[] {
  return selectedIds.includes(id)
    ? selectedIds.filter((value) => value !== id)
    : [...selectedIds, id];
}

export function selectPageIds(
  selectedIds: number[],
  pageIds: number[],
  selectAllOnPage: boolean
): number[] {
  if (selectAllOnPage) {
    const merged = new Set(selectedIds);
    for (const id of pageIds) {
      merged.add(id);
    }
    return Array.from(merged);
  }
  const remove = new Set(pageIds);
  return selectedIds.filter((id) => !remove.has(id));
}
