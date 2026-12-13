import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mergeSelectionCache,
  resolveSelectedItems,
  selectPageIds,
  toggleIdInSelection,
} from "./selection";

type Item = { id: number; name: string };

describe("selection helpers", () => {
  it("resolves selected items from cache across pages", () => {
    const cache: Record<number, Item> = {
      1: { id: 1, name: "a" },
      2: { id: 2, name: "b" },
      11: { id: 11, name: "k" },
      12: { id: 12, name: "l" },
    };
    const selected = resolveSelectedItems([1, 2, 11, 12], cache);
    assert.equal(selected.length, 4);
    assert.deepEqual(
      selected.map((item) => item.id),
      [1, 2, 11, 12]
    );
  });

  it("keeps off-page ids when selecting the current page", () => {
    const next = selectPageIds([11, 12], [1, 2, 3], true);
    assert.deepEqual(next.sort((a, b) => a - b), [1, 2, 3, 11, 12]);
  });

  it("removes only current-page ids when deselecting the page", () => {
    const next = selectPageIds([1, 2, 11, 12], [1, 2], false);
    assert.deepEqual(next.sort((a, b) => a - b), [11, 12]);
  });

  it("toggles and merges cache", () => {
    assert.deepEqual(toggleIdInSelection([1], 2), [1, 2]);
    assert.deepEqual(toggleIdInSelection([1, 2], 1), [2]);
    const merged = mergeSelectionCache(
      { 1: { id: 1, name: "a" } },
      [{ id: 2, name: "b" }]
    );
    assert.equal(merged[1].name, "a");
    assert.equal(merged[2].name, "b");
  });

  it("preserves page-1 selection when selecting two more on page 2", () => {
    const page1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const page2 = [11, 12];
    let selected = selectPageIds([], page1, true);
    assert.equal(selected.length, 10);
    selected = selectPageIds(selected, page2, true);
    assert.deepEqual(
      selected.sort((a, b) => a - b),
      [...page1, ...page2]
    );

    const cache = mergeSelectionCache(
      {},
      [
        ...page1.map((id) => ({ id, name: `p1-${id}` })),
        ...page2.map((id) => ({ id, name: `p2-${id}` })),
      ]
    );
    const resolved = resolveSelectedItems(selected, cache);
    assert.equal(resolved.length, 12);
  });

  it("clears only filtered-page ids when deselecting after page change", () => {
    const selected = selectPageIds([1, 2, 11, 12], [11, 12], false);
    assert.deepEqual(selected.sort((a, b) => a - b), [1, 2]);
  });
});
