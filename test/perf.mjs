import { buildLegends, shiftedLegends, VIEWPORT } from '../src/figures.js';
import { computeSlices } from '../src/render.js';
import { LegendIndex, bruteForceHit } from '../src/index.js';
import { sceneHit, createScene } from '../src/scene.js';

const QUERIES = 200_000;
const RATE_QUERIES = 120_000;
const P95_FRAMES = 240;

const legends = shiftedLegends(buildLegends(VIEWPORT), 17, -11);
const slices = computeSlices(legends, VIEWPORT);
const index = new LegendIndex(legends, VIEWPORT);

// Deterministic pseudo-random query points across and slightly beyond the viewport.
let seed = 0x9e3779b9;
function rand() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 0xffffffff;
}
const points = new Float64Array(QUERIES * 2);
for (let i = 0; i < QUERIES; i++) {
  points[i * 2] = -40 + rand() * (VIEWPORT.w + 80);
  points[i * 2 + 1] = -40 + rand() * (VIEWPORT.h + 80);
}

function time(fn) {
  const t0 = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t0) / 1e6;
}

// Warm up both paths so JIT state is comparable.
for (let i = 0; i < 2000; i++) {
  bruteForceHit(legends, slices, points[i * 2], points[i * 2 + 1]);
  index.hitTest(points[i * 2], points[i * 2 + 1], slices);
}

let sink = 0;
const bruteMs = time(() => {
  for (let i = 0; i < QUERIES; i++) {
    const hit = bruteForceHit(legends, slices, points[i * 2], points[i * 2 + 1]);
    sink += hit ? hit.id : 0;
  }
});
const indexMs = time(() => {
  for (let i = 0; i < QUERIES; i++) {
    const hit = index.hitTest(points[i * 2], points[i * 2 + 1], slices);
    sink += hit ? hit.id : 0;
  }
});

const speedup = bruteMs / indexMs;
console.log(`\n[hit test, ${QUERIES.toLocaleString()} queries]`);
console.log(`  sequential full scan : ${bruteMs.toFixed(1)} ms`);
console.log(`  grid index           : ${indexMs.toFixed(1)} ms`);
console.log(`  speedup              : ${speedup.toFixed(1)}x  (need >= 6x)`);

// Throughput over a fixed 120k window, as queries/second.
const rateStart = process.hrtime.bigint();
for (let i = 0; i < RATE_QUERIES; i++) {
  const hit = index.hitTest(points[i * 2], points[i * 2 + 1], slices);
  sink += hit ? hit.id : 0;
}
const rateSec = Number(process.hrtime.bigint() - rateStart) / 1e9;
const qps = RATE_QUERIES / rateSec;
console.log(`\n[throughput]`);
console.log(`  ${qps.toFixed(0)} hit tests/s  (need >= 120,000/s)`);

// P95 latency for rebuilding a frame's slices after a pan.
const rebuilds = [];
const scene = createScene(0, 0, true);
for (let i = 0; i < P95_FRAMES; i++) {
  const px = Math.sin(i * 0.31) * 300;
  const py = Math.cos(i * 0.17) * 180;
  const t0 = process.hrtime.bigint();
  createScene(px, py, i % 3 !== 0);
  rebuilds.push(Number(process.hrtime.bigint() - t0) / 1e6);
}
rebuilds.sort((a, b) => a - b);
const p95 = rebuilds[Math.floor(rebuilds.length * 0.95)];
const p50 = rebuilds[Math.floor(rebuilds.length * 0.5)];
console.log(`\n[pan rebuild latency, ${P95_FRAMES} frames]`);
console.log(`  p50 : ${p50.toFixed(2)} ms`);
console.log(`  p95 : ${p95.toFixed(2)} ms  (need <= 28 ms)`);

const ok = speedup >= 6 && qps >= 120_000 && p95 <= 28;
console.log(`\n${ok ? 'PASS' : 'FAIL'}  (sink ${sink})`);
process.exit(ok ? 0 : 1);
