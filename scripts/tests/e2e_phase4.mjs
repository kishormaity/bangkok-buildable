import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4178';
const OUT_DIR = path.resolve('artifacts/review/phase4');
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

    // 1. Demo envelope
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '01-demo-envelope.png') });

    await page.getByRole('tab', { name: /Designs/ }).click();

    // 2 & 3 & 5 & 6: Design A & Design B
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(300);
    const gfaA = await page.textContent('[data-testid="design-gfa"]');
    const fpA = await page.textContent('[data-testid="design-footprint"]');
    assert.ok(gfaA && parseFloat(gfaA) > 0 && parseFloat(gfaA) <= 1000);
    await page.screenshot({ path: path.join(OUT_DIR, '02-design-a-3d.png') });
    await page.screenshot({ path: path.join(OUT_DIR, '05-design-a-checklist.png') });

    await page.getByRole('button', { name: 'Design B' }).click();
    await page.waitForTimeout(300);
    const gfaB = await page.textContent('[data-testid="design-gfa"]');
    const fpB = await page.textContent('[data-testid="design-footprint"]');
    assert.ok(gfaB && parseFloat(gfaB) > 0 && parseFloat(gfaB) <= 1000);
    assert.notEqual(fpA, fpB);
    await page.screenshot({ path: path.join(OUT_DIR, '03-design-b-3d.png') });
    await page.screenshot({ path: path.join(OUT_DIR, '04-design-comparison.png') });
    await page.screenshot({ path: path.join(OUT_DIR, '06-design-b-checklist.png') });

    // 9. Fit to Plot
    await page.getByRole('button', { name: 'Fit to Plot' }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT_DIR, '10-fit-to-plot.png') });

    await page.getByRole('tab', { name: 'Site' }).click();

    // 10. Condominium
    await page.selectOption('#building-type-select', 'condominium');
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('[data-testid="reg-bma-os"]'), '236.30 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '08-condominium-design.png') });

    // 14 & 15. Custom concave plot
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Draw Plot' }).click();
    await page.waitForTimeout(250);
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
      await page.waitForTimeout(80);
    }
    await page.mouse.click(lPts[0][0], lPts[0][1]);
    await page.waitForTimeout(350);
    await page.locator('.reg-assume input[type="checkbox"]').check();
    const firstRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    if (firstRoad) await page.selectOption('#frontage-road-select', firstRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(300);
    await page.getByRole('tab', { name: /Designs/ }).click();
    if (await page.getByRole('button', { name: 'Design A' }).isEnabled()) {
      await page.getByRole('button', { name: 'Design A' }).click();
      await page.waitForTimeout(300);
    }
    await page.screenshot({ path: path.join(OUT_DIR, '07-custom-concave-design.png') });

    await page.getByRole('tab', { name: 'Site' }).click();
    await page.getByRole('button', { name: 'Reset Camera' }).click();
    await page.waitForTimeout(300);

    // 16. Infeasible tiny plot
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
    await page.waitForTimeout(300);
    const tinyRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    if (tinyRoad) await page.selectOption('#frontage-road-select', tinyRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('envelope-status').getAttribute('data-status'), 'INFEASIBLE');
    await page.screenshot({ path: path.join(OUT_DIR, '09-infeasible-site.png') });

    // 17. Reset Site
    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE4_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
