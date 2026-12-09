import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4182';
const OUT_DIR = path.resolve('artifacts/review/phase5a/after');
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

    // 01: default 1366
    assert.equal(await page.textContent('[data-testid="envelope-area"]'), '501.71 m²');
    await page.screenshot({ path: path.join(OUT_DIR, '01-default-3d-1366.png') });
    await page.screenshot({ path: path.join(OUT_DIR, '03-site-inputs.png') });

    // 02: default 1920
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '02-default-3d-1920.png') });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(200);

    // 04: 2D envelope
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, '04-envelope-2d.png') });
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.waitForTimeout(350);

    // 05: Design A 3D
    await page.getByRole('button', { name: 'Explore 2 designs' }).click();
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '05-design-a-3d.png') });

    // 08 & 10: Design A compliance + expanded rule
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    await page.waitForSelector('[data-testid="compliance-checklist"]');
    await page.screenshot({ path: path.join(OUT_DIR, '08-design-a-compliance.png') });
    await page.locator('[data-testid="rule-PLAN_FAR"] summary').click();
    await page.screenshot({ path: path.join(OUT_DIR, '10-expanded-rule.png') });

    // 06 & 09: Design B 3D + compliance
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design B' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '06-design-b-3d.png') });
    await page.getByRole('button', { name: 'Open Compliance Checklist' }).click();
    await page.screenshot({ path: path.join(OUT_DIR, '09-design-b-compliance.png') });

    // 07: Comparison
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Compare Designs' }).click();
    await page.waitForSelector('[data-testid="compare-modal"]');
    await page.screenshot({ path: path.join(OUT_DIR, '07-design-comparison.png') });
    await page.keyboard.press('Escape');

    // 12, 13, 11: Drawing active, Editing active, Custom concave design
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
    await page.mouse.click(lPts[0][0], lPts[0][1]);
    await page.mouse.click(lPts[1][0], lPts[1][1]);
    await page.screenshot({ path: path.join(OUT_DIR, '12-drawing-active.png') });
    for (let i = 2; i < lPts.length; i++) {
      await page.mouse.click(lPts[i][0], lPts[i][1]);
      await page.waitForTimeout(80);
    }
    await page.mouse.click(lPts[0][0], lPts[0][1]);
    await page.waitForTimeout(300);
    await page.locator('.reg-assume input[type="checkbox"]').check();
    const firstRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
    if (firstRoad) await page.selectOption('#frontage-road-select', firstRoad);
    await page.fill('#road-width-input', '16');
    await page.selectOption('#adjacency-select', 'assumed-adjoining');
    await page.waitForTimeout(250);
    await page.getByRole('tab', { name: /Designs/ }).click();
    await page.getByRole('button', { name: 'Design A' }).click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '11-custom-concave-design.png') });

    await page.getByRole('button', { name: 'Edit Plot' }).click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '13-editing-active.png') });
    await page.keyboard.press('Escape');

    // 14: Infeasible site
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
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '14-infeasible-site.png') });

    // Reset Site & responsive viewports (1280, 1024, 390)
    await page.getByRole('button', { name: 'Reset Site' }).click();
    await page.waitForTimeout(250);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '15-narrow-laptop-1280.png') });

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '16-tablet-1024.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, '17-mobile-390.png') });

    assert.equal(errors.length, 0, `Console/page errors: ${errors.join('; ')}`);
    console.log('E2E_PHASE5A_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
