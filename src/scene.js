import { buildLegends, shiftedLegends, VIEWPORT } from './figures.js';
import { computeSlices } from './render.js';
import { LegendIndex } from './index.js';

// Two adjacent map sheets carrying identical legend names. The lower sheet sits
// one sheet-width to the right, so while the upper sheet is open its right-edge
// fixtures overlap the lower sheet's left-edge fixtures. Closing the upper sheet
// hands those overlapping spots to the lower sheet, which then shows only a
// narrow strip along the right edge.
export const SHEETS = [
  { key: 'upper', dx: 0, dy: 0 },
  { key: 'lower', dx: 1080, dy: 0 },
];

const BASE = buildLegends(VIEWPORT);

export function createScene(panX, panY, upperOpen) {
  const sheets = SHEETS.map((sheet) => {
    const dx = panX + sheet.dx;
    const dy = panY + sheet.dy;
    const legends = shiftedLegends(BASE, dx, dy);
    const slices = computeSlices(legends, VIEWPORT);
    return {
      key: sheet.key,
      legends,
      slices,
      index: new LegendIndex(legends, VIEWPORT),
      open: sheet.key === 'lower' ? true : upperOpen,
    };
  });
  return { panX, panY, viewport: VIEWPORT, sheets };
}

export function sceneHit(scene, x, y) {
  // Topmost open sheet wins; same-name legends resolve by visible slice only.
  for (const sheet of scene.sheets) {
    if (!sheet.open) continue;
    const hit = sheet.index.hitTest(x, y, sheet.slices);
    if (hit) return { sheet: sheet.key, legend: hit };
  }
  return { sheet: null, legend: null };
}
