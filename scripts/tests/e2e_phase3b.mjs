import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4177';
const OUT_DIR = path.resolve('artifacts/review/phase3b-final');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  try {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="envelope-area"]');
    await page.waitForTimeout(800);

    // 1. Demo footprint ~501.71 m² & Office BMA OS ~78.77 m²
    const demoFp = await page.textContent('[data-testid="envelope-area"]');
    assert.equal(demoFp, '501.71 m²');
    const officeOs = await page.textContent('[data-testid="reg-bma-os"]');
    assert.equal(officeOs, '78.77 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '01-demo-3d.png') });

    // 2. 2D setbacks
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT_DIR, '02-demo-2d-setbacks.png') });

    // 3. Condo BMA OS ~236.30 m²
    await page.selectOption('#building-type-select', 'condominium');
    await page.waitForTimeout(200);
    const condoOs = await page.textContent('[data-testid="reg-bma-os"]');
    assert.equal(condoOs, '236.30 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '09-condominium-regulations.png') });

    // 4. Road width 12 m -> 1.20 m setback + warning
    await page.fill('#road-width-input', '12');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('[data-testid="reg-front-setback"]'), '1.20 m');
    const fp12 = await page.textContent('[data-testid="envelope-area"]');
    assert.notEqual(fp12, '501.71 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '03-road-width-12m.png') });

    // 5. Invalid road width -> error visible & no valid envelope
    await page.fill('#road-width-input', '-5');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '—');

    // 6. Clear road selection -> input empty, MISSING_FRONTAGE
    await page.selectOption('#frontage-road-select', '');
    await page.waitForTimeout(200);
    assert.equal(await page.inputValue('#road-width-input'), '');
    assert.equal(await page.getByTestId('envelope-status').getAttribute('data-status'), 'MISSING_FRONTAGE');
    await page.screenshot({ path: path.join(OUT_DIR, '07-cleared-road.png') });

    // 7. Custom concave polygon + select frontage + width + assume zone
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
    const firstRoadVal = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    if (firstRoadVal) {
      await page.selectOption('#frontage-road-select', firstRoadVal);
    }
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(300);
    const customFp = await page.textContent('[data-testid="envelope-area"]');
    assert.notEqual(customFp, '—');
    await page.screenshot({ path: path.join(OUT_DIR, '04-custom-concave-with-envelope.png') });

    // 8. Vertex edit
    await page.getByRole('button', { name: 'Edit Plot' }).click();
    await page.waitForTimeout(300);
    await page.mouse.move(lPts[0][0], lPts[0][1]);
    await page.mouse.down();
    await page.mouse.move(lPts[0][0] - 30, lPts[0][1] - 20, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '05-edited-concave-with-envelope.png') });

    // 9. Infeasible tiny plot with road & width -> INFEASIBLE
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
    const tinyRoadVal = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    if (tinyRoadVal) {
      await page.selectOption('#frontage-road-select', tinyRoadVal);
    }
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('envelope-status').getAttribute('data-status'), 'INFEASIBLE');
    await page.screenshot({ path: path.join(OUT_DIR, '06-infeasible-confirmed.png') });

    // 10. Reset Site & 11. Assumed-not-adjoining -> UNSUPPORTED
    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(400);
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');
    await page.selectOption('#adjacency-select', 'assumed-not-adjoining');
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId('envelope-status').getAttribute('data-status'), 'UNSUPPORTED');
    await page.screenshot({ path: path.join(OUT_DIR, '08-non-adjoining-blocked.png') });

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE3B_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
