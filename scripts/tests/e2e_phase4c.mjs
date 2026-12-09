import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4180';
const OUT_DIR = path.resolve('artifacts/review/phase4c');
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
    await page.waitForTimeout(700);

    // 1. Design A -> Compliance -> expand PLAN_FAR & GEOM_FRONT_CLEAR
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    await page.waitForSelector('[data-testid="checklist-design-title"]');
    assert.ok(
      (await page.textContent('[data-testid="checklist-design-title"]'))?.includes('Design A'),
    );
    await page.locator('[data-testid="rule-PLAN_FAR"] summary').click();
    await page.locator('[data-testid="rule-GEOM_FRONT_CLEAR"] summary').click();
    const countsA = await page.textContent('[data-testid="checklist-counts"]');
    assert.ok(countsA?.includes('Passed') && countsA?.includes('Verify'));
    await page.screenshot({ path: path.join(OUT_DIR, '01-design-a-expanded-rules.png') });

    // 2. Design B -> Compliance -> expand PLAN_FAR & GEOM_FRONT_CLEAR
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design B' }).click();
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    assert.ok(
      (await page.textContent('[data-testid="checklist-design-title"]'))?.includes('Design B'),
    );
    await page.locator('[data-testid="rule-PLAN_FAR"] summary').click();
    await page.locator('[data-testid="rule-GEOM_FRONT_CLEAR"] summary').click();
    await page.screenshot({ path: path.join(OUT_DIR, '02-design-b-expanded-rules.png') });

    // 3. Consistent comparison
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Compare Designs' }).click();
    await page.waitForSelector('[data-testid="compare-modal"]');
    await page.screenshot({ path: path.join(OUT_DIR, '03-consistent-comparison.png') });
    await page.getByRole('button', { name: 'Close' }).click();

    // 4. Custom concave plot -> generate -> edit vertex
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Reset Camera' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Draw Plot' }).click();
    await page.waitForTimeout(200);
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
    await page.waitForTimeout(300);
    await page.locator('.reg-assume input[type="checkbox"]').check();
    const firstRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    assert.ok(firstRoad);
    await page.selectOption('#frontage-road-select', firstRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(200);
    const beforeArea = await page.textContent('[data-testid="plot-area"]');

    await page.getByRole('button', { name: 'Edit Plot' }).click();
    await page.waitForTimeout(250);
    await page.mouse.move(lPts[0][0], lPts[0][1]);
    await page.mouse.down();
    await page.mouse.move(lPts[0][0] - 30, lPts[0][1] - 20, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const afterArea = await page.textContent('[data-testid="plot-area"]');
    assert.notEqual(beforeArea, afterArea);
    await page.screenshot({ path: path.join(OUT_DIR, '04-custom-design-after-edit.png') });

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE4C_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
