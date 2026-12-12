// Uniform spatial grid over legend bounding boxes for exact hit tests.
// The grid only narrows candidates; every accepted hit is still decided by
// sliceHitTest against the clipped slice. Candidates are verified precisely,
// so grid approximation can never turn a miss into a hit.

import { legendBounds, sliceHitTest } from './geometry.js';

const CELL = 96;

export class LegendIndex {
  constructor(legends, viewport) {
    this.legends = legends;
    this.viewport = viewport;
    this.cells = new Map();
    this.entries = [];
    for (const legend of legends) {
      const bbox = legendBounds(legend);
      const entry = { legend, bbox };
      this.entries.push(entry);
      const minCol = Math.floor(bbox.x / CELL);
      const maxCol = Math.floor((bbox.x + bbox.w) / CELL);
      const minRow = Math.floor(bbox.y / CELL);
      const maxRow = Math.floor((bbox.y + bbox.h) / CELL);
      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          const key = row * 100003 + col;
          let list = this.cells.get(key);
          if (!list) {
            list = [];
            this.cells.set(key, list);
          }
          list.push(entry);
        }
      }
    }
  }

  // Returns the topmost legend whose visible slice contains (x, y), or null.
  hitTest(x, y, slices) {
    if (
      x < this.viewport.x ||
      y < this.viewport.y ||
      x > this.viewport.x + this.viewport.w ||
      y > this.viewport.y + this.viewport.h
    ) {
      return null;
    }
    const key = Math.floor(y / CELL) * 100003 + Math.floor(x / CELL);
    const list = this.cells.get(key);
    if (!list) return null;
    let found = null;
    for (const entry of list) {
      const slice = slices.get(entry.legend.id);
      if (!slice || !slice.visible) continue;
      if (!sliceHitTest(entry.legend, slice, x, y)) continue;
      if (found === null || entry.legend.id > found.id) found = entry.legend;
    }
    return found;
  }
}

// The speed baseline the index has to beat: rescan every legend, in input order,
// running the same exact test — no early exit, no spatial structure.
export function bruteForceHit(legends, slices, x, y) {
  let found = null;
  for (const legend of legends) {
    const slice = slices.get(legend.id);
    if (!slice || !slice.visible) continue;
    if (sliceHitTest(legend, slice, x, y)) {
      if (found === null || legend.id > found.id) found = legend;
    }
  }
  return found;
}
