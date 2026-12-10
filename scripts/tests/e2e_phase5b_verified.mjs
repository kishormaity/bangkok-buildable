import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const URL = 'http://localhost:4186';
const OUT_DIR = path.resolve('artifacts/review/phase5b-complete');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function openVerifiedPage(browser, width, height, hasTouch = false) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch,
    isMobile: hasTouch,
  });
  const page = await context.newPage();
  const telemetry = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    externalGeoRequests: [],
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') telemetry.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => telemetry.pageErrors.push(err.message));
  page.on('requestfailed', (req) =>
    telemetry.failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`),
  );
  page.on('response', (res) => {
    if (res.status() >= 400) {
      telemetry.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('request', (req) => {
    const u = req.url();
    if (
      !u.startsWith('http://localhost:') &&
      !u.startsWith('data:') &&
      !u.startsWith('blob:')
    ) {
      telemetry.externalGeoRequests.push(u);
    }
  });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="envelope-area"]', { state: 'attached' });
  await page.waitForTimeout(500);
  return { context, page, telemetry };
}

async function readIndependentCounts(page) {
  const pills = await page.locator('.checklist-row .pill').allTextContents();
  const counts = { PASS: 0, FAIL: 0, UNKNOWN: 0, NOT_APPLICABLE: 0 };
  for (const raw of pills) {
    const s = raw.trim();
    if (s in counts) counts[s]++;
  }
  return { counts, total: pills.length };
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = {
    url: URL,
    viewports: [],
    complianceCounts: {},
    overallPassed: false,
  };

  try {
    const viewportSpecs = [
      { width: 1920, height: 1080, hasTouch: false, shot: '01-desktop-1920x1080.png' },
      { width: 1366, height: 768, hasTouch: false, shot: '02-desktop-1366x768.png' },
      { width: 1280, height: 720, hasTouch: false, shot: '03-laptop-1280x720.png' },
      { width: 1024, height: 768, hasTouch: false, shot: '04-tablet-1024x768.png' },
      { width: 390, height: 844, hasTouch: true, shot: '05-mobile-390x844.png' },
      { width: 360, height: 800, hasTouch: true, shot: '06-mobile-360x800.png' },
    ];

    for (const spec of viewportSpecs) {
      const { context, page, telemetry } = await openVerifiedPage(
        browser,
        spec.width,
        spec.height,
        spec.hasTouch,
      );
      const passed = [];
      const failed = [];
      let observedDims = { w: 0, h: 0 };
      const check = (name, fn) => {
        try {
          fn();
          passed.push(name);
        } catch (e) {
          failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
        }
      };

      try {
        const dims = await page.evaluate(() => ({
          w: window.innerWidth,
          h: window.innerHeight,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        }));
        observedDims = { w: dims.w, h: dims.h };
        check('dimensions-match', () => {
          assert.equal(dims.w, spec.width);
          assert.equal(dims.h, spec.height);
        });
        check('no-horizontal-overflow', () => assert.equal(dims.overflow, false));

        if (spec.hasTouch) {
          const toggle = page.locator('.mobile-drawer-toggle');
          const initExp = await toggle.getAttribute('aria-expanded');
          check('mobile-initial-collapsed', () => assert.equal(initExp, 'false'));
          await page.screenshot({ path: path.join(OUT_DIR, spec.shot) });

          await toggle.click();
          await page.waitForTimeout(200);
          const openExp = await toggle.getAttribute('aria-expanded');
          const panelVis = await page.locator('.site-panel').isVisible();
          check('mobile-drawer-open', () => {
            assert.equal(openExp, 'true');
            assert.equal(panelVis, true);
          });
          if (spec.width === 390) {
            await page.screenshot({ path: path.join(OUT_DIR, '07-mobile-drawer-open.png') });
          }

          await toggle.click();
          await page.waitForTimeout(200);
          const closedExp = await toggle.getAttribute('aria-expanded');
          const panelHid = !(await page.locator('.site-panel').isVisible());
          check('mobile-drawer-closed', () => {
            assert.equal(closedExp, 'false');
            assert.equal(panelHid, true);
          });
          if (spec.width === 390) {
            await page.screenshot({ path: path.join(OUT_DIR, '08-mobile-drawer-closed.png') });
          }

          await toggle.click();
          await page.waitForTimeout(200);
          const plotArea = await page.textContent('[data-testid="plot-area"]');
          const envArea = await page.textContent('[data-testid="envelope-area"]');
          check('demo-measurements', () => {
            assert.equal(plotArea, '787.68 m²');
            assert.equal(envArea, '501.71 m²');
          });

          await page.getByRole('tab', { name: /Designs/ }).click();
          await page.getByRole('button', { name: 'Compare Designs' }).click();
          await page.waitForSelector('[data-testid="compare-modal"]');
          const cmpVisible = await page.locator('[data-testid="compare-modal"]').isVisible();
          check('mobile-comparison-open', () => assert.equal(cmpVisible, true));
          await page.getByRole('button', { name: 'Close' }).click();
          const cmpGone = !(await page.locator('[data-testid="compare-modal"]').isVisible());
          check('mobile-comparison-close', () => assert.equal(cmpGone, true));
        } else {
          const plotArea = await page.textContent('[data-testid="plot-area"]');
          const envArea = await page.textContent('[data-testid="envelope-area"]');
          check('demo-measurements', () => {
            assert.equal(plotArea, '787.68 m²');
            assert.equal(envArea, '501.71 m²');
          });
          await page.screenshot({ path: path.join(OUT_DIR, spec.shot) });
        }

        if (spec.width === 1366) {
          // Desktop design, comparison, & independent compliance count assertions
          await page.getByRole('tab', { name: /Designs/ }).click();
          await page.getByRole('button', { name: 'Design A' }).click();
          await page.waitForTimeout(300);
          const gfaA = await page.textContent('[data-testid="design-gfa"]');
          const hA = await page.textContent('[data-testid="design-height"]');
          check('design-a-metrics', () => {
            assert.equal(gfaA, '999.93 m²');
            assert.ok(hA?.includes('7.0 m'));
          });

          await page.getByRole('tab', { name: 'Compliance' }).click();
          await page.getByRole('button', { name: /All \(/ }).click();
          for (const [id, detail] of [
            ['BMA_FRONTAGE_52_53', /Clause 53: UNKNOWN.*Clause 52\(6\): UNKNOWN/],
            ['PARKING_LAYOUT', /entrance centreline to the start/],
            ['PARKING_ACCESS_CLAUSE_90', /Valid non-negative integer proposed parking spaces/],
          ]) {
            const row = page.getByTestId('rule-' + id);
            await row.locator('summary').click();
            const status = (await row.locator('.pill').innerText()).trim();
            const displayed = await row.locator('.rule-details').innerText();
            check('phase6b-' + id, () => {
              assert.match(displayed, detail);
              assert.equal(status, 'UNKNOWN');
            });
            await row.screenshot({ path: path.join(OUT_DIR, 'phase6b-' + id + '.png') });
            await row.locator('summary').click();
          }
          const indA = await readIndependentCounts(page);
          await page.screenshot({ path: path.join(OUT_DIR, '09-design-a-all-rules.png') });
          const sumA = await page.textContent('[data-testid="checklist-counts"]');
          check('design-a-counts-match-summary', () => {
            assert.ok(sumA?.includes(`${indA.counts.PASS} Passed`));
            assert.ok(sumA?.includes(`${indA.counts.FAIL} Failed`));
            assert.ok(sumA?.includes(`${indA.counts.UNKNOWN} Verify`));
            assert.ok(sumA?.includes(`${indA.counts.NOT_APPLICABLE} N/A`));
          });

          await page.getByRole('button', { name: /Requires attention/ }).click();
          const attA = await readIndependentCounts(page);
          await page.screenshot({ path: path.join(OUT_DIR, '10-design-a-attention.png') });
          check('design-a-attention-filter', () => {
            assert.equal(attA.counts.PASS, 0);
            assert.equal(attA.counts.NOT_APPLICABLE, 0);
            assert.equal(attA.total, indA.counts.FAIL + indA.counts.UNKNOWN);
          });
          await page.getByRole('button', { name: /All \(/ }).click();
          const restA = await readIndependentCounts(page);
          check('design-a-all-restored', () => assert.equal(restA.total, indA.total));

          // Design B
          await page.getByRole('tab', { name: /Designs/ }).click();
          await page.getByRole('button', { name: 'Design B' }).click();
          await page.waitForTimeout(300);
          const gfaB = await page.textContent('[data-testid="design-gfa"]');
          const hB = await page.textContent('[data-testid="design-height"]');
          check('design-b-metrics', () => {
            assert.equal(gfaB, '849.97 m²');
            assert.ok(hB?.includes('10.5 m'));
          });

          await page.getByRole('tab', { name: 'Compliance' }).click();
          await page.getByRole('button', { name: /All \(/ }).click();
          const indB = await readIndependentCounts(page);
          const sumB = await page.textContent('[data-testid="checklist-counts"]');
          check('design-b-counts', () => {
            assert.ok(sumB?.includes(`${indB.counts.PASS} Passed`));
            assert.ok(sumB?.includes(`${indB.counts.FAIL} Failed`));
            assert.ok(sumB?.includes(`${indB.counts.UNKNOWN} Verify`));
            assert.ok(sumB?.includes(`${indB.counts.NOT_APPLICABLE} N/A`));
          });
          await page.screenshot({ path: path.join(OUT_DIR, '11-design-b-all-rules.png') });
          await page.getByRole('button', { name: /Requires attention/ }).click();
          const attB = await readIndependentCounts(page);
          await page.screenshot({ path: path.join(OUT_DIR, '12-design-b-attention.png') });
          check('design-b-attention-filter', () => {
            assert.equal(attB.counts.PASS, 0);
            assert.equal(attB.counts.NOT_APPLICABLE, 0);
            assert.equal(attB.total, indB.counts.FAIL + indB.counts.UNKNOWN);
          });
          await page.getByRole('button', { name: /All \(/ }).click();
          const restB = await readIndependentCounts(page);
          check('design-b-restore-all', () => assert.equal(restB.total, indB.total));

          results.complianceCounts = { designA: indA.counts, designB: indB.counts };

          // Comparison + Escape + View 3D from 2D
          await page.getByRole('tab', { name: /Designs/ }).click();
          await page.getByRole('button', { name: 'Compare Designs' }).click();
          await page.waitForSelector('[data-testid="compare-modal"]');
          const cmpRows = await page.evaluate(() => {
            const out = {};
            document.querySelectorAll('.compare-table tbody tr').forEach((tr) => {
              const cells = tr.querySelectorAll('th, td');
              if (cells.length >= 3) {
                const label = (cells[0].textContent || '').trim();
                out[label] = [(cells[1].textContent || '').trim(), (cells[2].textContent || '').trim()];
              }
            });
            return out;
          });
          check('comparison-table-counts', () => {
            assert.deepEqual(cmpRows['Checks Passed'], [String(indA.counts.PASS), String(indB.counts.PASS)]);
            assert.deepEqual(cmpRows['Checks Failed'], [String(indA.counts.FAIL), String(indB.counts.FAIL)]);
            assert.deepEqual(cmpRows['Needs Verification'], [String(indA.counts.UNKNOWN), String(indB.counts.UNKNOWN)]);
            assert.deepEqual(cmpRows['Not Applicable'], [String(indA.counts.NOT_APPLICABLE), String(indB.counts.NOT_APPLICABLE)]);
          });
          await page.screenshot({ path: path.join(OUT_DIR, '13-comparison.png') });
          await page.keyboard.press('Escape');
          const escClosed = !(await page.locator('[data-testid="compare-modal"]').isVisible());
          check('comparison-escape-close', () => assert.equal(escClosed, true));

          await page.getByRole('button', { name: '2D', exact: true }).click();
          await page.getByRole('button', { name: 'Compare Designs' }).click();
          await page.waitForSelector('[data-testid="compare-modal"]');
          await page.locator('.compare-table thead th').nth(1).getByRole('button', { name: 'View 3D' }).click();
          await page.waitForTimeout(300);
          const gfaAfterView3d = await page.textContent('[data-testid="design-gfa"]');
          const modalGoneAfterView3d = !(await page.locator('[data-testid="compare-modal"]').isVisible());
          const mode3dClass = await page.getByRole('button', { name: '3D', exact: true }).getAttribute('class');
          check('comparison-view-3d', () => {
            assert.equal(gfaAfterView3d, '999.93 m²');
            assert.equal(modalGoneAfterView3d, true);
            assert.ok(mode3dClass?.includes('active'));
          });

          await page.getByRole('button', { name: 'Context: On' }).click();
          const contextOff = await page.getByRole('button', { name: 'Context: Off' }).isVisible();
          await page.getByRole('button', { name: 'Context: Off' }).click();
          check('context-control-toggles', () => assert.ok(contextOff));

          await page.getByRole('tab', { name: 'Site' }).click();
          await page.selectOption('#building-type-select', 'condominium');
          const condoOpenSpace = await page.getByTestId('reg-bma-os').innerText();
          await page.getByRole('tab', { name: 'Designs' }).click();
          await page.getByRole('button', { name: 'Design A' }).click();
          await page.getByRole('tab', { name: 'Compliance' }).click();
          await page.getByRole('button', { name: /All \(/ }).click();
          const condoFrontage = await page.getByTestId('rule-BMA_FRONTAGE_52_53').locator('.pill').innerText();
          check('condominium-recalculates-and-is-exempt', () => {
            assert.equal(condoOpenSpace, '236.30 m²');
            assert.equal(condoFrontage, 'NOT_APPLICABLE');
          });

          // Failure states
          await page.getByRole('tab', { name: 'Site' }).click();
          await page.fill('#road-width-input', '-5');
          await page.waitForTimeout(200);
          const exclInvalid = await page.textContent('[data-testid="envelope-excluded"]');
          await page.screenshot({ path: path.join(OUT_DIR, '14-invalid-road-width.png') });
          check('invalid-width-no-fabricated-setback', () => assert.equal(exclInvalid, 'Unknown'));

          await page.selectOption('#frontage-road-select', '');
          await page.waitForTimeout(200);
          const stMissing = await page.locator('[data-testid="envelope-status"]').getAttribute('data-status');
          check('missing-frontage-status', () => assert.equal(stMissing, 'MISSING_FRONTAGE'));

          await page.getByRole('button', { name: 'Reset Site' }).click();
          await page.waitForTimeout(250);
          await page.selectOption('#adjacency-select', 'assumed-not-adjoining');
          await page.waitForTimeout(200);
          const stUnsup = await page.locator('[data-testid="envelope-status"]').getAttribute('data-status');
          check('non-adjoining-unsupported', () => assert.equal(stUnsup, 'UNSUPPORTED'));

          // Tiny infeasible plot
          await page.getByRole('button', { name: '2D', exact: true }).click();
          await page.waitForTimeout(200);
          await page.getByRole('button', { name: 'Reset Camera' }).click();
          await page.waitForTimeout(200);
          await page.getByRole('button', { name: 'Draw Plot' }).click();
          await page.waitForTimeout(200);
          const tinyPts = [[650,320],[656,320],[656,326],[650,326]];
          for (const [x, y] of tinyPts) {
            await page.mouse.click(x, y);
            await page.waitForTimeout(70);
          }
          await page.mouse.click(tinyPts[0][0], tinyPts[0][1]);
          await page.waitForTimeout(250);
          const unresolvedZoning = await page.locator('.site-subtitle').innerText();
          const unresolvedGfa = await page.getByTestId('reg-max-gfa').innerText();
          await page.locator('.reg-assume input').check();
          const assumedGfa = await page.getByTestId('reg-max-gfa').innerText();
          check('custom-zoning-remains-unresolved-until-assumed', () => {
            assert.match(unresolvedZoning, /^Unresolved/);
            assert.equal(unresolvedGfa, 'Unknown');
            assert.notEqual(assumedGfa, 'Unknown');
          });
          await page.locator('.reg-assume input').uncheck();
          const tinyRoad = await page.locator('#frontage-road-select option').nth(1).getAttribute('value');
          if (tinyRoad) await page.selectOption('#frontage-road-select', tinyRoad);
          await page.fill('#road-width-input', '16');
          await page.selectOption('#adjacency-select', 'assumed-adjoining');
          await page.waitForTimeout(250);
          const stInf = await page.locator('[data-testid="envelope-status"]').getAttribute('data-status');
          await page.screenshot({ path: path.join(OUT_DIR, '15-infeasible.png') });
          check('tiny-plot-infeasible', () => assert.equal(stInf, 'INFEASIBLE'));

          await page.getByRole('button', { name: 'Reset Site' }).click();
          await page.waitForTimeout(250);
          const resetArea = await page.textContent('[data-testid="plot-area"]');
          const demoZoning = await page.locator('.site-subtitle').innerText();
          check('reset-site-restores-demo', () => {
            assert.equal(resetArea, '787.68 m²');
            assert.match(demoZoning, /illustrative demo scenario/);
          });
        }

        check('zero-runtime-network-errors', () => {
          assert.equal(telemetry.consoleErrors.length, 0);
          assert.equal(telemetry.pageErrors.length, 0);
          assert.equal(telemetry.failedRequests.length, 0);
          assert.equal(telemetry.httpErrors.length, 0);
          assert.equal(telemetry.externalGeoRequests.length, 0);
        });
      } finally {
        await context.close();
      }

      results.viewports.push({
        requested: { width: spec.width, height: spec.height, hasTouch: spec.hasTouch },
        observed: { width: observedDims.w, height: observedDims.h },
        assertionsExecuted: passed.length + failed.length,
        passed,
        failed,
        telemetry,
        screenshot: spec.shot,
        overall: failed.length === 0 ? 'PASS' : 'FAIL',
      });
    }

    const anyFailed = results.viewports.some((v) => v.overall !== 'PASS');
    results.overallPassed = !anyFailed;
    fs.writeFileSync(
      path.join(OUT_DIR, 'browser-results.json'),
      JSON.stringify(results, null, 2),
    );
    if (anyFailed) {
      throw new Error('One or more viewport assertions failed; see browser-results.json');
    }
    console.log('E2E_PHASE5B_VERIFIED_PASSED');
  } finally {
    fs.writeFileSync(
      path.join(OUT_DIR, 'browser-results.json'),
      JSON.stringify(results, null, 2),
    );
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
