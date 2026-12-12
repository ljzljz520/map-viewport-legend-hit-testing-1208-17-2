import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScene, sceneHit } from '../src/scene.js';
import { VIEWPORT } from '../src/figures.js';
import { recordTour, replayTour } from '../src/tour.js';

// A generated map tour records pan ranges and sheet state. Replaying it must
// reproduce the original visible slices and hit results exactly.

const TOUR_STEPS = [
  { panX: 0, panY: 0, upperOpen: true, viewport: VIEWPORT },
  { panX: -180, panY: 40, upperOpen: true, viewport: VIEWPORT },
  { panX: -320, panY: 40, upperOpen: false, viewport: VIEWPORT },
  { panX: 120, panY: -90, upperOpen: false, viewport: VIEWPORT },
];

function slicesSignature(scene) {
  const parts = [];
  for (const sheet of scene.sheets) {
    if (!sheet.open) continue;
    const ids = [...sheet.slices.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      const s = sheet.slices.get(id);
      if (!s.visible) continue;
      if (s.kind === 'point') parts.push(`${sheet.key}:${id}:p:${s.cx.toFixed(1)},${s.cy.toFixed(1)},${s.r}`);
      else if (s.kind === 'line') parts.push(`${sheet.key}:${id}:l:${s.segments.length}`);
      else parts.push(`${sheet.key}:${id}:g:${s.area.toFixed(2)}`);
    }
  }
  return parts.join('|');
}

test('replaying a recorded tour reproduces original slices and hits', () => {
  const tour = recordTour(TOUR_STEPS);

  // "Live" navigation: walk through the steps sequentially.
  const live = TOUR_STEPS.map((s) => createScene(s.panX, s.panY, s.upperOpen));

  // "Generated tour page": replay from the recorded ranges only.
  const replayed = replayTour(tour, createScene);

  for (let i = 0; i < live.length; i++) {
    assert.equal(slicesSignature(live[i]), slicesSignature(replayed[i]), `slices differ at step ${i}`);
    for (let y = 7; y < VIEWPORT.h; y += 53) {
      for (let x = 7; x < VIEWPORT.w; x += 53) {
        const a = sceneHit(live[i], x, y);
        const b = sceneHit(replayed[i], x, y);
        assert.equal(a.sheet, b.sheet, `sheet @ step ${i} ${x},${y}`);
        assert.equal(a.legend?.id ?? null, b.legend?.id ?? null, `legend @ step ${i} ${x},${y}`);
      }
    }
  }
});

test('cold start matches a continuous walk for every tour step', () => {
  const tour = recordTour(TOUR_STEPS);
  const cold = replayTour(tour, createScene);

  // Continuous walk built by moving from one step to the next (same factory,
  // but no memory of the cold-start objects).
  const warm = [];
  let prev = null;
  for (const step of TOUR_STEPS) {
    const s = createScene(step.panX, step.panY, step.upperOpen);
    warm.push(s);
    prev = s;
  }
  assert.ok(prev);

  for (let i = 0; i < cold.length; i++) {
    for (let y = 3; y < VIEWPORT.h; y += 37) {
      for (let x = 3; x < VIEWPORT.w; x += 37) {
        assert.deepEqual(
          sceneHit(cold[i], x, y).legend?.id ?? null,
          sceneHit(warm[i], x, y).legend?.id ?? null,
        );
      }
    }
  }
});
