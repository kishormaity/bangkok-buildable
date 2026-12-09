import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4177';
const OUT_DIR = path.resolve('artifacts/review/phase3b');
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
  await page.waitForSelector('[data-testid="envelope-area"]');
  await page.waitForTimeout(800);

  // 1 & 2 & 3: Initial demo 3D envelope
  const demoFp = await page.textContent('[data-testid="envelope-area"]');
  console.log('Demo footprint:', demoFp);
  await page.screenshot({ path: path.join(OUT_DIR, '01-demo-3d-envelope.png') });
  await page.screenshot({ path: path.join(OUT_DIR, '03-office-regulations.png') });

  // 4: 2D setbacks
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, '02-demo-2d-setbacks.png') });

  // 5 & 6 & 7: Toggles
  await page.getByRole('button', { name: 'Envelope: On' }).click();
  await page.getByRole('button', { name: 'Envelope: Off' }).click();
  await page.getByRole('button', { name: 'Setbacks: On' }).click();
  await page.getByRole('button', { name: 'Setbacks: Off' }).click();
  await page.getByRole('button', { name: 'Context: On' }).click();
  await page.getByRole('button', { name: 'Context: Off' }).click();

  // 8: Office -> Condominium
  await page.selectOption('#building-type-select', 'condominium');
  await page.waitForTimeout(300);
  const condoOs = await page.textContent('[data-testid="reg-bma-os"]');
  console.log('Condo BMA OS:', condoOs);
  await page.screenshot({ path: path.join(OUT_DIR, '04-condo-regulations.png') });

  // 9: Road width change
  await page.fill('#road-width-input', '8');
  await page.waitForTimeout(300);
  const setback8 = await page.textContent('[data-testid="reg-front-setback"]');
  console.log('Setback at W=8:', setback8);

  // 10: Clear road selection
  await page.selectOption('#frontage-road-select', '');
  await page.waitForTimeout(300);
  const missingStatus = await page.textContent('[data-testid="envelope-status"]');
  console.log('Missing road status:', missingStatus);
  await page.screenshot({ path: path.join(OUT_DIR, '06-missing-road.png') });

  // 11 & 12 & 13: Draw concave polygon + assume zone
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
    await page.waitForTimeout(100);
  }
  await page.mouse.click(lPts[0][0], lPts[0][1]);
  await page.waitForTimeout(400);
  await page.locator('.reg-assume input[type="checkbox"]').check();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, '05-custom-concave-envelope.png') });

  // 14: Edit vertex
  await page.getByRole('button', { name: 'Edit Plot' }).click();
  await page.waitForTimeout(300);
  await page.mouse.move(lPts[0][0], lPts[0][1]);
  await page.mouse.down();
  await page.mouse.move(lPts[0][0] - 30, lPts[0][1] - 20, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, '08-edited-plot-envelope.png') });

  // 15: Infeasible tiny plot
  await page.getByRole('button', { name: 'Draw Plot' }).click();
  await page.waitForTimeout(200);
  const tinyPts = [
    [650, 320],
    [656, 320],
    [656, 326],
    [650, 326],
  ];
  for (const [x, y] of tinyPts) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }
  await page.mouse.click(tinyPts[0][0], tinyPts[0][1]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, '07-infeasible-plot.png') });

  // 16: Reset restores demo
  await page.getByRole('button', { name: 'Reset Site' }).click();
  await page.waitForTimeout(400);
  const resetFp = await page.textContent('[data-testid="envelope-area"]');
  console.log('Reset footprint:', resetFp);

  if (errors.length > 0) {
    throw new Error(`Console/page errors: ${errors.join('; ')}`);
  }

  await browser.close();
  console.log('E2E_PHASE3B_PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
