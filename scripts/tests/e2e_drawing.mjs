import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4176';
const OUT_DIR = path.resolve('artifacts/review/phase2c-drawing-fix');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="plot-area"]');
  const initArea = await page.textContent('[data-testid="plot-area"]');
  console.log('Initial area:', initArea);

  // Switch to 2D and start Draw Plot
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Draw Plot' }).click();
  await page.waitForTimeout(300);

  // Place 4 vertices for a rectangle (around center-right of viewport)
  const rectPts = [
    [620, 280],
    [760, 280],
    [760, 420],
    [620, 420],
  ];
  await page.mouse.click(rectPts[0][0], rectPts[0][1]);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, 'first-vertex.png') });

  await page.mouse.click(rectPts[1][0], rectPts[1][1]);
  await page.waitForTimeout(150);
  await page.mouse.click(rectPts[2][0], rectPts[2][1]);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT_DIR, 'multi-vertices.png') });

  await page.mouse.click(rectPts[3][0], rectPts[3][1]);
  await page.waitForTimeout(150);
  // Click first vertex to close
  await page.mouse.click(rectPts[0][0], rectPts[0][1]);
  await page.waitForTimeout(400);

  const rectArea = await page.textContent('[data-testid="plot-area"]');
  console.log('Drawn rectangle area:', rectArea);
  if (rectArea === initArea || rectArea === '—') {
    throw new Error(`Rectangle drawing failed: area=${rectArea}`);
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'completed-rectangle.png') });

  // Draw 6-vertex concave L-shape
  await page.getByRole('button', { name: 'Draw Plot' }).click();
  await page.waitForTimeout(300);
  const lPts = [
    [580, 250],
    [780, 250],
    [780, 350],
    [680, 350],
    [680, 450],
    [580, 450],
  ];
  for (const [x, y] of lPts) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(120);
  }
  await page.mouse.click(lPts[0][0], lPts[0][1]);
  await page.waitForTimeout(400);

  const lArea = await page.textContent('[data-testid="plot-area"]');
  console.log('Drawn concave L-shape area:', lArea);
  if (lArea === rectArea || lArea === '—') {
    throw new Error(`Concave drawing failed: area=${lArea}`);
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'concave-plot.png') });

  // Edit Plot: drag first vertex
  await page.getByRole('button', { name: 'Edit Plot' }).click();
  await page.waitForTimeout(300);
  await page.mouse.move(lPts[0][0], lPts[0][1]);
  await page.mouse.down();
  await page.mouse.move(lPts[0][0] - 40, lPts[0][1] - 30, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(400);

  const editedArea = await page.textContent('[data-testid="plot-area"]');
  console.log('Edited plot area:', editedArea);
  await page.screenshot({ path: path.join(OUT_DIR, 'edited-plot-before-exit.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, 'edited-plot.png') });

  // Toggle Context Off/On and 2D/3D, verify area unchanged
  await page.getByRole('button', { name: 'Context: On' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Context: Off' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.waitForTimeout(450);
  const afterToggleArea = await page.textContent('[data-testid="plot-area"]');
  if (afterToggleArea !== editedArea) {
    throw new Error(`Area changed across 2D/3D/Context toggles: ${afterToggleArea} !== ${editedArea}`);
  }

  // Cancel unfinished drawing
  await page.getByRole('button', { name: 'Draw Plot' }).click();
  await page.waitForTimeout(200);
  await page.mouse.click(650, 300);
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const afterCancelArea = await page.textContent('[data-testid="plot-area"]');
  if (afterCancelArea !== editedArea) {
    throw new Error(`Cancel corrupted area: ${afterCancelArea} !== ${editedArea}`);
  }

  // Reset Site
  await page.getByRole('button', { name: 'Reset Site' }).click();
  await page.waitForTimeout(300);
  const resetArea = await page.textContent('[data-testid="plot-area"]');
  console.log('Reset site area:', resetArea);
  if (resetArea !== initArea) {
    throw new Error(`Reset Site failed: ${resetArea} !== ${initArea}`);
  }

  if (errors.length > 0) {
    throw new Error(`Console/page errors: ${errors.join('; ')}`);
  }

  await browser.close();
  console.log('E2E_DRAWING_PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
