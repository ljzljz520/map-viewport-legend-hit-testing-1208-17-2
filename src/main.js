import { drawScene } from './render.js';
import { createScene, sceneHit, SHEETS } from './scene.js';
import { clipLegend } from './geometry.js';
import { recordTour, replayTour } from './tour.js';

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);

let state = { panX: 0, panY: 0, upperOpen: true };
let scene = createScene(state.panX, state.panY, state.upperOpen);
let lastHit = new Map(); // sheet key -> legend id
let rafPending = false;

function resize() {
  const viewport = scene.viewport;
  canvas.width = Math.round(viewport.w * DPR);
  canvas.height = Math.round(viewport.h * DPR);
  canvas.style.aspectRatio = `${viewport.w} / ${viewport.h}`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  draw();
}

function draw() {
  const highlighted = new Set();
  for (const entry of lastHit.values()) if (entry.id != null) highlighted.add(entry.id);
  const layers = scene.sheets.filter((s) => s.open).map((s) => ({ legends: s.legends, slices: s.slices }));
  drawScene(ctx, layers, scene.viewport, { highlightedIds: highlighted });
  updatePanReadout();
  const visible = scene.sheets.reduce(
    (n, s) => n + (s.open ? [...s.slices.values()].filter((slice) => slice.visible).length : 0),
    0,
  );
  document.getElementById('r-frames').textContent = `${visible} 个可见裁片`;
}

function requestDraw() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    draw();
  });
}

function updatePanReadout() {
  document.getElementById('r-pan').textContent = `${Math.round(state.panX)}, ${Math.round(state.panY)}`;
}

function toCanvasXY(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * scene.viewport.w,
    y: ((evt.clientY - rect.top) / rect.height) * scene.viewport.h,
  };
}

let drag = null;

canvas.addEventListener('pointerdown', (evt) => {
  const p = toCanvasXY(evt);
  const t0 = performance.now();
  const result = sceneHit(scene, p.x, p.y);
  const ms = performance.now() - t0;
  document.getElementById('r-ms').textContent = `${ms.toFixed(3)} ms`;

  lastHit.clear();
  if (result.legend) {
    lastHit.set(result.sheet, { sheet: result.sheet, id: result.legend.id });
    document.getElementById('r-hit').textContent = `#${result.legend.id} ${result.legend.name}`;
    document.getElementById('r-sheet').textContent = result.sheet;
    const slice = scene.sheets.find((s) => s.key === result.sheet).slices.get(result.legend.id);
    document.getElementById('r-slice').textContent = describeSlice(result.legend, slice);
  } else {
    document.getElementById('r-hit').textContent = '无';
    document.getElementById('r-sheet').textContent = '—';
    document.getElementById('r-slice').textContent = '—';
  }
  requestDraw();

  drag = { x: evt.clientX, y: evt.clientY, panX: state.panX, panY: state.panY, moved: false };
  canvas.setPointerCapture(evt.pointerId);
});

canvas.addEventListener('pointermove', (evt) => {
  const p = toCanvasXY(evt);
  document.getElementById('r-xy').textContent = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}`;
  if (!drag) return;
  const dx = evt.clientX - drag.x;
  const dy = evt.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
  const rect = canvas.getBoundingClientRect();
  state.panX = drag.panX + (dx / rect.width) * scene.viewport.w;
  state.panY = drag.panY + (dy / rect.height) * scene.viewport.h;
  rebuild();
});

canvas.addEventListener('pointerup', (evt) => {
  if (drag) {
    drag = null;
    canvas.releasePointerCapture(evt.pointerId);
  }
});

canvas.addEventListener('pointerleave', () => {
  document.getElementById('r-xy').textContent = '—';
});

function rebuild() {
  scene = createScene(state.panX, state.panY, state.upperOpen);
  requestDraw();
}

// Repositioning the viewport recomputes every visible slice from scratch, then
// redraws from those slices. Clicks between frames use the same slice cache.
export function moveViewport(dx, dy) {
  state.panX += dx;
  state.panY += dy;
  rebuild();
}

function describeSlice(legend, slice) {
  if (!slice || !slice.visible) return '不可见';
  if (legend.kind === 'point') return `圆 r=${slice.r.toFixed(1)} @ ${slice.cx.toFixed(0)},${slice.cy.toFixed(0)}`;
  if (legend.kind === 'line') return `${slice.segments.length} 段折线`;
  return `裁片面积 ${slice.area.toFixed(0)} px²`;
}

document.getElementById('upper').addEventListener('change', (evt) => {
  state.upperOpen = evt.target.checked;
  rebuild();
});
document.getElementById('reset').addEventListener('click', () => {
  state.panX = 0;
  state.panY = 0;
  state.upperOpen = true;
  document.getElementById('upper').checked = true;
  rebuild();
});
document.getElementById('pan-left').addEventListener('click', () => moveViewport(-160, 0));
document.getElementById('pan-right').addEventListener('click', () => moveViewport(160, 0));

// Tour panel: record the current view, replay the recording through the same
// cold-start construction path the map page uses.
const tour = recordTour([{ panX: 0, panY: 0, upperOpen: true, viewport: scene.viewport }]);
let tourCursor = 0;

function recordStep() {
  tour.steps.push({ panX: state.panX, panY: state.panY, upperOpen: state.upperOpen });
  tourCursor = tour.steps.length - 1;
  renderTourStatus();
}

function replayStep(index) {
  const step = tour.steps[index];
  if (!step) return;
  const [replayed] = replayTour({ steps: [step] }, createScene);
  scene = replayed;
  state.panX = step.panX;
  state.panY = step.panY;
  state.upperOpen = step.upperOpen;
  document.getElementById('upper').checked = step.upperOpen;
  tourCursor = index;
  draw();
  renderTourStatus();
}

function renderTourStatus() {
  const el = document.getElementById('r-tour');
  if (el) el.textContent = `第 ${tourCursor + 1} / ${tour.steps.length} 步`;
}

document.getElementById('record').addEventListener('click', recordStep);
document.getElementById('replay').addEventListener('click', () => replayStep(0));
document.getElementById('step-fwd').addEventListener('click', () => {
  replayStep(Math.min(tour.steps.length - 1, tourCursor + 1));
});
renderTourStatus();

window.addEventListener('resize', resize);
resize();

// Test hook: drive the exact same path Playwright clicks go through.
window.__viewer = {
  get scene() {
    return scene;
  },
  get tour() {
    return tour;
  },
  hitAt(x, y) {
    return sceneHit(scene, x, y);
  },
  setView({ panX, panY, upperOpen }) {
    if (panX != null) state.panX = panX;
    if (panY != null) state.panY = panY;
    if (upperOpen != null) {
      state.upperOpen = upperOpen;
      document.getElementById('upper').checked = upperOpen;
    }
    rebuild();
  },
  recordStep,
  replayStep,
  clipLegend,
  recordTour,
  replayTour,
};
