import { test, expect } from '@playwright/test';

const URL = '/index.html';

test.beforeEach(async ({ page }) => {
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__viewer);
});

function viewport(page) {
  return page.evaluate(() => window.__viewer.scene.viewport);
}

async function clickViewport(page, vx, vy) {
  const box = await page.locator('canvas').boundingBox();
  const vp = await viewport(page);
  await page.mouse.click(box.x + vx * (box.width / vp.w), box.y + vy * (box.height / vp.h));
}

test('exposed half of an edge legend is hittable; its off-screen half is not', async ({ page }) => {
  const exposed = await page.evaluate(() => window.__viewer.hitAt(90, 3));
  const clipped = await page.evaluate(() => window.__viewer.hitAt(90, -2));
  expect(exposed.legend).not.toBeNull();
  expect(clipped.legend).toBeNull();
});

test('a real mouse click on the exposed sliver selects that legend', async ({ page }) => {
  const expected = await page.evaluate(() => window.__viewer.hitAt(90, 3)?.legend?.id);
  await clickViewport(page, 90, 3);
  const text = await page.locator('#r-hit').textContent();
  expect(text).toContain(`#${expected}`);
});

test('a real mouse click on empty canvas reports no hit', async ({ page }) => {
  await clickViewport(page, 60, 40);
  await expect(page.locator('#r-hit')).toHaveText('无');
});

test('holding an edge legend partially clipped: click just off the viewport misses', async ({ page }) => {
  const box = await page.locator('canvas').boundingBox();
  const vp = await viewport(page);
  // 2px beyond the top edge — inside the original circle, outside the window.
  const px = box.x + 90 * (box.width / vp.w);
  const py = box.y - 2;
  await page.mouse.click(px, py);
  await expect(page.locator('#r-hit')).toHaveText('—');
});

test('dragging pans the window and clicks track the freshly clipped slices', async ({ page }) => {
  const box = await page.locator('canvas').boundingBox();
  const vp = await viewport(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(cx - i * 8, cy - i * 3);
  }
  await page.mouse.up();

  const pan = await page.evaluate(() => ({ x: window.__viewer.scene.panX, y: window.__viewer.scene.panY }));
  expect(Math.abs(pan.x)).toBeGreaterThan(50);
  expect(Math.abs(pan.y)).toBeGreaterThan(20);

  // Every reported hit must agree with the current scene's own slice test.
  const consistent = await page.evaluate(() => {
    const v = window.__viewer;
    for (let y = 9; y < 760; y += 41) {
      for (let x = 9; x < 1200; x += 41) {
        const r = v.hitAt(x, y);
        if (!r.legend) continue;
        const sheet = v.scene.sheets.find((s) => s.key === r.sheet);
        const slice = sheet.slices.get(r.legend.id);
        if (!slice?.visible) return `invisible slice at ${x},${y}`;
      }
    }
    return 'ok';
  });
  expect(consistent).toBe('ok');
});

test('closing the upper sheet hands seam hits to the lower sheet strip', async ({ page }) => {
  const both = await page.evaluate(() => {
    const v = window.__viewer;
    v.setView({ panX: 0, panY: 0, upperOpen: true });
    let seam = 0;
    for (let y = 1; y < 760; y += 5) for (let x = 1000; x < 1200; x += 3) {
      if (v.hitAt(x, y).sheet === 'upper') seam++;
    }
    return seam;
  });
  const lower = await page.evaluate(() => {
    const v = window.__viewer;
    v.setView({ panX: 0, panY: 0, upperOpen: false });
    let seam = 0;
    for (let y = 1; y < 760; y += 5) for (let x = 1000; x < 1200; x += 3) {
      if (v.hitAt(x, y).sheet === 'lower') seam++;
    }
    return seam;
  });
  expect(both).toBeGreaterThan(0);
  expect(lower).toBeGreaterThan(0);
});

test('browser-side perf: 120k hits/s and p95 pan rebuild under 28ms', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { buildLegends, shiftedLegends, VIEWPORT } = await import('./src/figures.js');
    const { computeSlices } = await import('./src/render.js');
    const { LegendIndex } = await import('./src/index.js');
    const { createScene } = await import('./src/scene.js');

    const legends = shiftedLegends(buildLegends(VIEWPORT), 17, -11);
    const slices = computeSlices(legends, VIEWPORT);
    const index = new LegendIndex(legends, VIEWPORT);

    let seed = 12345;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const pts = new Float64Array(120000 * 2);
    for (let i = 0; i < 120000; i++) {
      pts[i * 2] = -40 + rand() * (VIEWPORT.w + 80);
      pts[i * 2 + 1] = -40 + rand() * (VIEWPORT.h + 80);
    }
    for (let i = 0; i < 5000; i++) index.hitTest(pts[i * 2], pts[i * 2 + 1], slices);

    let sink = 0;
    const t0 = performance.now();
    for (let i = 0; i < 120000; i++) {
      const h = index.hitTest(pts[i * 2], pts[i * 2 + 1], slices);
      sink += h ? h.id : 0;
    }
    const elapsedMs = performance.now() - t0;

    const rebuild = [];
    for (let i = 0; i < 120; i++) {
      const s = performance.now();
      createScene(Math.sin(i) * 300, Math.cos(i * 0.7) * 180, i % 2 === 0);
      rebuild.push(performance.now() - s);
    }
    rebuild.sort((a, b) => a - b);
    const p95 = rebuild[Math.floor(rebuild.length * 0.95)];
    return { qps: 120000 / (elapsedMs / 1000), p95, sink };
  });

  expect(result.qps).toBeGreaterThanOrEqual(120000);
  expect(result.p95).toBeLessThanOrEqual(28);
});
