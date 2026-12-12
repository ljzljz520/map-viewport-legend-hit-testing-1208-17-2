import { test, expect } from '@playwright/test';
test('tour record/replay through UI reproduces hits', async ({ page }) => {
  await page.goto('/index.html');
  await page.waitForFunction(() => !!window.__viewer);
  await page.evaluate(() => window.__viewer.setView({ panX: 0, panY: 0, upperOpen: true }));
  const sig = () => page.evaluate(() => {
    const v = window.__viewer;
    const out = [];
    for (let y = 7; y < 760; y += 60) for (let x = 7; x < 1200; x += 60) {
      const r = v.hitAt(x, y);
      out.push(r.legend ? `${r.sheet}:${r.legend.id}` : '.');
    }
    return out.join(',');
  });
  await page.evaluate(() => window.__viewer.setView({ panX: -160, panY: 30, upperOpen: false }));
  const before = await sig();
  await page.evaluate(() => window.__viewer.recordStep());
  await page.evaluate(() => window.__viewer.setView({ panX: 200, panY: -50, upperOpen: true }));
  await page.evaluate(() => window.__viewer.replayStep(1));
  const after = await sig();
  expect(after).toBe(before);
  await expect(page.locator('#r-tour')).toContainText('2');
});
