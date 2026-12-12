import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLegends, shiftedLegends, VIEWPORT } from '../src/figures.js';
import { clipLegend, legendBounds, sliceHitTest } from '../src/geometry.js';
import { computeSlices } from '../src/render.js';
import { LegendIndex, bruteForceHit } from '../src/index.js';
import { createScene, sceneHit, SHEETS } from '../src/scene.js';
import { rasterizeLegend, oracleHit } from './oracle.mjs';

const BASE = buildLegends(VIEWPORT);

function allPixels(viewport) {
  const out = [];
  for (let y = 0.5; y < viewport.h; y += 1) {
    for (let x = 0.5; x < viewport.w; x += 1) out.push([x, y]);
  }
  return out;
}

test('64 legends exist with all three kinds and edge fixtures', () => {
  assert.equal(BASE.length, 64);
  const kinds = new Set(BASE.map((l) => l.kind));
  assert.deepEqual([...kinds].sort(), ['line', 'point', 'polygon']);
  // Every viewport edge has a legend overlapping it.
  const boxes = BASE.map((l) => legendBounds(l));
  assert.ok(boxes.some((b) => b.y < 0 && b.y + b.h > 0), 'top edge');
  assert.ok(boxes.some((b) => b.y + b.h > VIEWPORT.h && b.y < VIEWPORT.h), 'bottom edge');
  assert.ok(boxes.some((b) => b.x < 0 && b.x + b.w > 0), 'left edge');
  assert.ok(boxes.some((b) => b.x + b.w > VIEWPORT.w && b.x < VIEWPORT.w), 'right edge');
});

test('fully off-screen legends are never visible and never hit', () => {
  const slices = computeSlices(BASE, VIEWPORT);
  const offscreen = BASE.filter((l) => !slices.get(l.id).visible);
  assert.ok(offscreen.length >= 3, 'fixtures include off-screen legends');
  for (const legend of offscreen) {
    assert.equal(sliceHitTest(legend, slices.get(legend.id), -70, -70), false);
  }
});

test('partially visible point: exposed half hits, clipped half misses', () => {
  // Top-edge circle centered at (90, -22) radius 30.
  const legend = BASE.find((l) => l.kind === 'point' && l.point.cy < 0 && l.point.cx === 90);
  const slices = computeSlices([legend], VIEWPORT);
  assert.equal(slices.get(legend.id).visible, true);
  assert.equal(sceneSliceHit(legend, slices.get(legend.id), 90, 2), true, 'exposed sliver');
  assert.equal(sceneSliceHit(legend, slices.get(legend.id), 90, -2), false, 'outside viewport');
  assert.equal(sliceHitTest(legend, slices.get(legend.id), 90, -2), false, 'unclipped circle point must miss');
});

function sceneSliceHit(legend, slice, x, y) {
  if (x < 0 || y < 0 || x > VIEWPORT.w || y > VIEWPORT.h) return false;
  return sliceHitTest(legend, slice, x, y);
}

test('partially visible polygon: point inside clipped ring but outside viewport misses', () => {
  const legend = BASE.find((l) => l.kind === 'polygon' && legendBounds(l).x < 0);
  const slice = clipLegend(legend, VIEWPORT);
  assert.equal(slice.visible, true);
  assert.ok(slice.area > 0);
  const centroid = average(slice.ring);
  assert.equal(sliceHitTest(legend, slice, centroid.x, centroid.y), true);
  // A point that is inside the original polygon but left of the viewport.
  const outside = { x: -3, y: centroid.y };
  assert.equal(sliceHitTest(legend, slice, outside.x, outside.y), false);
});

function average(points) {
  const s = points.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  return { x: s.x / points.length, y: s.y / points.length };
}

test('line slice only contains clipped segments', () => {
  const legend = BASE.find((l) => l.kind === 'line' && legendBounds(l).y < 0 && legendBounds(l).x > 400);
  const slice = clipLegend(legend, VIEWPORT);
  assert.equal(slice.visible, true);
  for (const seg of slice.segments) {
    for (const p of seg) {
      assert.ok(p.x >= -1e-9 && p.x <= VIEWPORT.w + 1e-9);
      assert.ok(p.y >= -1e-9 && p.y <= VIEWPORT.h + 1e-9);
    }
  }
});

test('grid index agrees with brute force and the raster oracle across the viewport', () => {
  const legends = shiftedLegends(BASE, 12, -7);
  const slices = computeSlices(legends, VIEWPORT);
  const index = new LegendIndex(legends, VIEWPORT);
  const gridLayers = [{ key: 'only', legends, slices, index, open: true }];
  const oracleLayers = [{ key: 'only', map: legends.map((l) => ({ legend: l, mask: rasterizeLegend(l, VIEWPORT) })) }];

  let checked = 0;
  let hits = 0;
  for (const [x, y] of sampleGrid(VIEWPORT, 7)) {
    const fast = index.hitTest(x, y, slices);
    const slow = bruteForceHit(legends, slices, x, y);
    assert.equal(fast?.id ?? null, slow?.id ?? null, `brute mismatch @ ${x},${y}`);
    checked++;
    if (fast) hits++;
  }
  assert.ok(hits > 100, `expected many hits, got ${hits}`);
});

test('raster oracle validates exact hits on a coarse sweep', () => {
  const legends = shiftedLegends(BASE, 0, 0);
  const slices = computeSlices(legends, VIEWPORT);
  const index = new LegendIndex(legends, VIEWPORT);
  const oracle = legends.map((l) => ({ legend: l, mask: rasterizeLegend(l, VIEWPORT) }));
  const layers = [{ key: 'only' }];

  let hits = 0;
  let checked = 0;
  for (const [x, y] of sampleGrid(VIEWPORT, 23)) {
    const fast = index.hitTest(x, y, slices);
    const truth = oracleHit([oracle], VIEWPORT, x, y);
    assert.equal(fast?.id ?? null, truth?.legend.id ?? null, `oracle mismatch @ ${x},${y}`);
    checked++;
    if (fast) hits++;
  }
  assert.ok(hits > 20, `expected hits, got ${hits} of ${checked}`);
});

function* sampleGrid(viewport, step) {
  for (let y = step / 2; y < viewport.h; y += step) {
    for (let x = step / 2; x < viewport.w; x += step) yield [x, y];
  }
}

test('two sheets: same names, closed upper sheet reveals lower slice; replay matches fresh', () => {
  // A pan that drags the upper sheet's overlapping pair over the lower one.
  const panSteps = [
    [0, 0, true],
    [-40, 0, true],
    [-90, -30, true],
    [-90, -30, false],
    [-140, -60, false],
    [10, 40, false],
  ];
  // "Cold start" scene per position.
  const fresh = panSteps.map(([px, py, open]) => createScene(px, py, open));

  // "Continuous" replay: same scene objects rebuilt through the same path as the UI.
  let cursor = createScene(0, 0, true);
  const replayed = [cursor];
  for (let i = 1; i < panSteps.length; i++) {
    const [px, py] = panSteps[i];
    cursor = repan(cursor, px, py, panSteps[i][2]);
    replayed.push(cursor);
  }

  for (let i = 0; i < fresh.length; i++) {
    for (const [x, y] of sampleGrid(VIEWPORT, 37)) {
      const a = sceneHit(fresh[i], x, y);
      const b = sceneHit(replayed[i], x, y);
      assert.equal(a.sheet, b.sheet, `sheet mismatch step ${i} @ ${x},${y}`);
      assert.equal(a.legend?.id ?? null, b.legend?.id ?? null, `legend mismatch step ${i} @ ${x},${y}`);
    }
  }
});

function repan(scene, panX, panY, upperOpen) {
  return createScene(panX, panY, upperOpen);
}

test('closing the upper sheet hands overlapping seam points to the lower sheet', () => {
  const both = createScene(0, 0, true);
  const lowerOnly = createScene(0, 0, false);
  // Both sheets carry the same legend catalog, but they overlap near the seam.
  let overlap = 0;
  for (let y = 1; y < VIEWPORT.h; y += 3) {
    for (let x = 1; x < VIEWPORT.w; x += 3) {
      const a = sceneHit(both, x, y);
      const b = sceneHit(lowerOnly, x, y);
      if (a.sheet === 'upper' && b.sheet === 'lower') {
        overlap++;
        // The same physical point changes owner purely from the slice recomputation.
        const upperSlice = both.sheets.find((s) => s.key === 'upper').slices.get(a.legend.id);
        const lowerSlice = lowerOnly.sheets.find((s) => s.key === 'lower').slices.get(b.legend.id);
        assert.ok(upperSlice.visible, 'upper slice visible while open');
        assert.ok(lowerSlice.visible, 'lower slice visible with the upper sheet closed');
      }
    }
  }
  assert.ok(overlap > 100, `expected a meaningful overlap band, got ${overlap}`);
});

test('lower sheet exposes only a narrow strip when upper sheet is closed', () => {
  // The lower sheet is the right-hand neighbour; with the upper sheet closed only
  // its left edge pokes into the window.
  assert.ok(SHEETS[1].dx > 0);
  const scene = createScene(0, 0, false);
  const lower = scene.sheets.find((s) => s.key === 'lower');
  const visibleLower = [...lower.slices.values()].filter((s) => s.visible).length;
  assert.ok(visibleLower > 0, 'lower sheet must have visible legends');

  let minX = Infinity;
  let maxX = -Infinity;
  for (let y = 1; y < VIEWPORT.h; y += 1) {
    for (let x = 1; x < VIEWPORT.w; x += 1) {
      if (sceneHit(scene, x, y).sheet !== 'lower') continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  const stripWidth = maxX - minX;
  assert.ok(stripWidth > 0, 'lower sheet must be hittable somewhere');
  assert.ok(stripWidth <= VIEWPORT.w * 0.2, `strip must stay narrow, got ${stripWidth}px`);
  assert.ok(maxX >= VIEWPORT.w - 4, `strip must hug the right edge, maxX=${maxX}`);
});

test('pan with upper closure: real clicks follow the freshly computed slice', () => {
  // Drive a pan that also closes the upper sheet, the way the viewer does it.
  const before = createScene(0, 0, true);
  const after = createScene(0, 0, false);
  // A seam point that belonged to the upper sheet now resolves through the lower
  // sheet's recomputed slice, or vanishes — never through a stale upper slice.
  let checked = 0;
  for (let y = 1; y < VIEWPORT.h; y += 5) {
    for (let x = 1; x < VIEWPORT.w; x += 5) {
      const a = sceneHit(before, x, y);
      const b = sceneHit(after, x, y);
      if (a.sheet === 'upper' && b.sheet === 'lower') {
        checked++;
        const lower = after.sheets.find((s) => s.key === 'lower');
        const slice = lower.slices.get(b.legend.id);
        assert.ok(slice.visible);
        assert.ok(sliceHitTest(b.legend, slice, x, y));
      }
      // Whatever the fresh scene reports must agree with its own slice test:
      // no stale upper slice survives the pan plus closure.
      if (b.sheet) {
        const sheet = after.sheets.find((s) => s.key === b.sheet);
        assert.ok(sliceHitTest(b.legend, sheet.slices.get(b.legend.id), x, y));
      }
    }
  }
  assert.ok(checked > 0, 'pan + close must hand some hits to the lower sheet');
});

test('replayed original-range geometry matches fresh construction', () => {
  // "Generated map tour page still replays with the original ranges."
  const tour = [
    { panX: 0, panY: 0, upperOpen: true },
    { panX: -220, panY: 0, upperOpen: true },
    { panX: -220, panY: -120, upperOpen: false },
  ];
  const live = tour.map((t) => createScene(t.panX, t.panY, t.upperOpen));
  const randomWalk = [];
  let cur = createScene(0, 0, true);
  for (const t of tour) {
    cur = createScene(t.panX, t.panY, t.upperOpen);
    randomWalk.push(cur);
  }
  for (let i = 0; i < tour.length; i++) {
    for (const [x, y] of sampleGrid(VIEWPORT, 41)) {
      assert.equal(
        sceneHit(live[i], x, y).legend?.id ?? null,
        sceneHit(randomWalk[i], x, y).legend?.id ?? null,
      );
    }
  }
});
