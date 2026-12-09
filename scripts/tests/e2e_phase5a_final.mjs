import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4183';
const OUT_DIR = path.resolve('artifacts/review/phase5a-final');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function checkNoOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  assert.equal(overflow, false, `Horizontal overflow detected at ${label}`);
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];

  try {
    // 1. Desktop 1366x768
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="envelope-area"]');
    await page.waitForTimeout(700);
    await checkNoOverflow(page, '1366x768');
    assert.equal(await page.textContent('[data-testid="plot-area"]'), '787.68 m²');
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '01-default-desktop.png') });

    // Design A
    await page.getByRole('button', { name: 'Explore 2 designs' }).click();
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(550);
    assert.equal(await page.textContent('[data-testid="design-gfa"]'), '999.93 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '02-focused-design-a.png') });

    // Design B + dynamic legend
    await page.getByRole('button', { name: 'Design B' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('[data-testid="design-gfa"]'), '849.97 m²');
    const legendText = await page.textContent('[data-testid="map-legend"]');
    assert.ok(legendText?.includes('Design B — Stepped Form'));
    await page.screenshot({ path: path.join(OUT_DIR, '03-focused-design-b.png') });

    // Comparison + Escape + View 3D from 2D
    await page.getByRole('button', { name: 'Compare Designs' }).click();
    await page.waitForSelector('[data-testid="compare-modal"]');
    await page.screenshot({ path: path.join(OUT_DIR, '04-comparison.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Compliance + Requires attention
    await page.getByRole('tab', { name: 'Compliance' }).click();
    await page.locator('[data-testid="rule-PLAN_FAR"] summary').click();
    await page.locator('[data-testid="rule-GEOM_FRONT_CLEAR"] summary').click();
    await page.getByRole('button', { name: /Requires attention/ }).click();
    await page.screenshot({ path: path.join(OUT_DIR, '05-compliance-attention.png') });
    await page.getByRole('button', { name: /All \(/ }).click();

    // Custom concave plot + vertex edit
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Reset Camera' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Draw Plot' }).click();
    await page.waitForTimeout(200);
    const lPts = [[580,250],[780,250],[780,350],[680,350],[680,450],[580,450]];
    for (const [x, y] of lPts) {
      await page.mouse.click(x, y);
      await page.waitForTimeout(80);
    }
    await page.mouse.click(lPts[0][0], lPts[0][1]);
    await page.waitForTimeout(300);
    await page.locator('.reg-assume input[type="checkbox"]').check();
    const firstRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    assert.ok(firstRoad);
    await page.selectOption('#frontage-road-select', firstRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(250);
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '06-custom-concave-design.png') });

    // Infeasible tiny plot
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.getByRole('button', { name: 'Draw Plot' }).click();
    await page.waitForTimeout(200);
    const tinyPts = [[650,320],[656,320],[656,326],[650,326]];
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
    await page.waitForTimeout(250);
    assert.equal(
      await page.locator('[data-testid="envelope-status"]').getAttribute('data-status'),
      'INFEASIBLE',
    );
    await page.screenshot({ path: path.join(OUT_DIR, '07-infeasible-explanation.png') });

    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(250);

    // 2. Narrow desktop 1280x720
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(250);
    await checkNoOverflow(page, '1280x720');
    await page.screenshot({ path: path.join(OUT_DIR, '12-narrow-desktop.png') });

    // 3. Tablet 1024x768
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(250);
    await checkNoOverflow(page, '1024x768');
    await page.screenshot({ path: path.join(OUT_DIR, '08-tablet.png') });

    // 4. Mobile 390x844 (fresh context so initial drawer state is collapsed)
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const mobPage = await mobCtx.newPage();
    mobPage.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await mobPage.goto(URL, { waitUntil: 'networkidle' });
    await mobPage.waitForSelector('.mobile-drawer-toggle');
    await mobPage.waitForTimeout(500);
    await checkNoOverflow(mobPage, '390x844');
    await mobPage.screenshot({ path: path.join(OUT_DIR, '09-mobile-map.png') });

    await mobPage.getByRole('button', { name: 'Show Panel' }).click();
    await mobPage.waitForTimeout(250);
    await mobPage.screenshot({ path: path.join(OUT_DIR, '10-mobile-panel-open.png') });

    await mobPage.getByRole('tab', { name: /Designs/ }).click();
    await mobPage.getByRole('button', { name: 'Compare Designs' }).click();
    await mobPage.waitForSelector('[data-testid="compare-modal"]');
    await mobPage.screenshot({ path: path.join(OUT_DIR, '11-mobile-comparison.png') });
    await mobCtx.close();

    // 5. Mobile 360x800
    const mob360 = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true });
    const p360 = await mob360.newPage();
    await p360.goto(URL, { waitUntil: 'networkidle' });
    await p360.waitForSelector('.mobile-drawer-toggle');
    await checkNoOverflow(p360, '360x800');
    await mob360.close();

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE5A_FINAL_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
