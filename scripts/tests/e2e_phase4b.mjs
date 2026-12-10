import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4179';
const OUT_DIR = path.resolve('artifacts/review/phase4b');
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

    // 01: Demo envelope
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '01-demo-envelope.png') });

    // Switch to Designs tab
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.waitForTimeout(200);

    // 02: Design A focused
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(300);
    const gfaA = parseFloat((await page.textContent('[data-testid="design-gfa"]')) ?? '0');
    const fpA = parseFloat((await page.textContent('[data-testid="design-footprint"]')) ?? '0');
    assert.ok(gfaA > 900 && gfaA <= 1000, `Design A GFA=${gfaA}`);
    await page.screenshot({ path: path.join(OUT_DIR, '02-design-a-focused.png') });

    // 05: Design A expanded checklist
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    await page.waitForSelector('[data-testid="compliance-checklist"]');
    await page.screenshot({ path: path.join(OUT_DIR, '05-design-a-expanded-checklist.png') });

    // 03: Design B focused
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design B' }).click();
    await page.waitForTimeout(300);
    const gfaB = parseFloat((await page.textContent('[data-testid="design-gfa"]')) ?? '0');
    const fpB = parseFloat((await page.textContent('[data-testid="design-footprint"]')) ?? '0');
    assert.ok(gfaB > 700 && gfaB <= 1000, `Design B GFA=${gfaB}`);
    assert.notEqual(fpA, fpB);
    await page.screenshot({ path: path.join(OUT_DIR, '03-design-b-focused.png') });

    // 06: Design B expanded checklist
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    await page.waitForSelector('[data-testid="compliance-checklist"]');
    await page.screenshot({ path: path.join(OUT_DIR, '06-design-b-expanded-checklist.png') });

    // 04: Actual comparison table
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Compare Designs' }).click();
    await page.waitForSelector('[data-testid="compare-modal"]');
    const cmpText = await page.textContent('[data-testid="compare-explanations"]');
    assert.ok(cmpText?.includes('more gross floor area'));
    await page.screenshot({ path: path.join(OUT_DIR, '04-actual-comparison-table.png') });
    await page.getByRole('button', { name: 'Close' }).click();

    // 09: Condominium checklist
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.selectOption('#building-type-select', 'condominium');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('[data-testid="reg-bma-os"]'), '236.30 m²');
    await page.getByRole('tab', { name: 'Compliance' }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, '09-condominium-checklist.png') });

    // 11: Road width 12 m
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.fill('#road-width-input', '12');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('[data-testid="reg-front-setback"]'), '1.20 m');
    await page.screenshot({ path: path.join(OUT_DIR, '11-road-width-change.png') });

    // 12: Non-adjoining blocked
    await page.selectOption('#adjacency-select', 'assumed-not-adjoining');
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId('envelope-status').getAttribute('data-status'), 'UNSUPPORTED');
    await page.screenshot({ path: path.join(OUT_DIR, '12-non-adjoining-blocked.png') });

    // Reset Site + 2D + Reset Camera before drawing custom concave polygon
    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Reset Camera' }).click();
    await page.waitForTimeout(400);

    // 07: Feasible custom concave polygon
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
    assert.ok(firstRoad, 'Expected at least one frontage road candidate');
    await page.selectOption('#frontage-road-select', firstRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(300);

    await page.getByRole('tab', { name: /Designs/ }).click();
    const designABtn = page.getByRole('button', { name: 'Design A' });
    assert.equal(await designABtn.isEnabled(), true, 'Design A must be enabled on feasible custom concave plot');
    await designABtn.click();
    await page.waitForTimeout(300);
    const customGfa = parseFloat((await page.textContent('[data-testid="design-gfa"]')) ?? '0');
    assert.ok(customGfa > 0 && customGfa <= 1000);
    await page.screenshot({ path: path.join(OUT_DIR, '07-feasible-custom-concave-design.png') });

    // 08: Edited custom design
    await page.getByRole('button', { name: 'Edit Plot' }).click();
    await page.waitForTimeout(300);
    await page.mouse.move(lPts[0][0], lPts[0][1]);
    await page.mouse.down();
    await page.mouse.move(lPts[0][0] - 30, lPts[0][1] - 20, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '08-edited-custom-design.png') });

    // 10: Infeasible tiny plot
    await page.getByRole('tab', { name: 'Site' }).click();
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
    await page.screenshot({ path: path.join(OUT_DIR, '10-infeasible-site.png') });

    // Reset Site
    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE4B_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
