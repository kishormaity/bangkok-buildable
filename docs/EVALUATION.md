# Bangkok Buildable — Engineering Evaluation (Phase 5B.2)

## 1. Scope & Methodology

This evaluation verifies the end-to-end deterministic feasibility pipeline (`validateMetricPolygon` → `evaluateRegulations` → `computeBuildableEnvelope` → `generateDesignAlternatives`) and the production browser bundle across 6 desktop and mobile viewports.

- **Benchmark**: 5 warm-up iterations + 30 measured iterations per fixture (180 total measured iterations across 6 fixtures) using `scripts/bench_full_pipeline.test.ts` on Node.js `v22.17.1`. Every measured iteration asserts actual `polygonArea(v.value)` consistency, finite non-negative envelope area bounded by plot area, 2 unique design alternatives, finite design metrics, `modeledStatus !== 'FAIL'`, `legalEvidenceStatus !== 'VERIFIED'`, and exact `counts` reconciliation. Median uses the conventional even-count average of the two middle timings.
- **Browser Evaluation**: `scripts/tests/e2e_phase5b_verified.mjs` against `vite preview` (`dist/`) on `http://localhost:4186/` across 6 viewports (`1920x1080`, `1366x768`, `1280x720`, `1024x768`, `390x844` touch, `360x800` touch), executing 50 recorded browser check groups with console/pageerror/requestfailed/HTTP>=400/external-geo-request telemetry listeners attached before navigation.

## 2. Full-Pipeline Benchmark Results

| Fixture | Vertices | Expected Area (m²) | Measured Area (m²) | Reg Input Area (m²) | Iterations | Median (ms) | p95 (ms) | Max (ms) | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `Asok-Demo` | 4 | 787.6800 | 787.6803 | 787.6803 | 30/30 | 11.73 | 19.83 | 20.71 | `ASSUMPTION_REQUIRED` |
| `Rectangle-40x50` | 4 | 2000.0000 | 2000.0000 | 2000.0000 | 30/30 | 5.89 | 7.35 | 8.22 | `ASSUMPTION_REQUIRED` |
| `Concave-L` | 6 | 1600.0000 | 1600.0000 | 1600.0000 | 30/30 | 12.93 | 14.28 | 14.69 | `ASSUMPTION_REQUIRED` |
| `32-gon` | 32 | 2809.3006 | 2809.3006 | 2809.3006 | 30/30 | 31.42 | 35.42 | 36.93 | `ASSUMPTION_REQUIRED` |
| `64-gon` | 64 | 2822.8936 | 2822.8936 | 2822.8936 | 30/30 | 67.29 | 75.15 | 81.63 | `ASSUMPTION_REQUIRED` |
| `128-gon` | 128 | 2826.2980 | 2826.2980 | 2826.2980 | 30/30 | 243.80 | 273.51 | 316.60 | `ASSUMPTION_REQUIRED` |

## 3. Browser Verification Results (6 Viewports)

- **Viewports Verified**: `1920x1080`, `1366x768`, `1280x720`, `1024x768`, `390x844` (touch), `360x800` (touch) — all 6 passed with 0 horizontal overflow, 0 console errors, 0 page errors, 0 failed requests, 0 HTTP >= 400 responses, and 0 external geographic requests.
- **Mobile Drawer & Comparison (`390x844`, `360x800`)**: Initial collapsed state, `Show Panel` (`aria-expanded="true"`), `Hide Panel` (`aria-expanded="false"`), comparison modal open/close verified.
- **Desktop Design, Compliance & Comparison (`1366x768`)**: Design A (`999.93 m²`, `7.0 m`), Design B (`849.97 m²`, `10.5 m`), independent DOM rule counts reconciled against summary badges and comparison table rows (`Checks Passed`, `Checks Failed`, `Needs Verification`, `Not Applicable`), `Requires attention` filter and `All` restoration verified for both designs, `Escape` close and `View 3D` from `2D` verified.
- **Failure States**: Invalid road width (`0 m`) and infeasible plot state verified in-browser.

## 4. Failure-Handling & Regression Coverage

- `npm run typecheck`: PASS (`tsc --noEmit`)
- `npm test`: PASS (8 test files, 65 tests, including Phase 5B.2 failure-handling regression tests A–H for malformed/empty/non-finite floor polygons, invalid upper-floor support, excessive GFA, and blocked/infeasible envelopes)
- `npm run data:test`: PASS
- `npm run build`: PASS

## 5. Known Limitations

- Mobile viewport tests use Playwright touch emulation rather than physical mobile hardware.
- Legal zoning and road-width inputs remain modeled/assumed (`ASSUMPTION_REQUIRED`) pending official cadastral/legal verification.

## 6. Hardware & Runtime Environment

- **OS**: Windows 11
- **Node.js**: `v22.17.1`
- **Build & Test**: Vite `6.x`, TypeScript `tsc --noEmit`, Vitest `2.1.9`, Playwright (Chromium)

## 7. Reproduction Commands

```bash
npm ci
npm run typecheck
npm test
npm run data:test
npm run build
npx vitest run scripts/bench_full_pipeline.test.ts
npx vite preview --port 4186
node scripts/tests/e2e_phase5b_verified.mjs
```

## 8. Geometry Expected-vs-Observed Fixtures

| Fixture | Expected Area (m²) | Observed Area (m²) | Status |
|---|---:|---:|---|
| `Asok-Demo` | ~787.68 | 787.6803 | PASS |
| `Rectangle-40x50` | 2000.0000 | 2000.0000 | PASS |
| `Concave-L` | 1600.0000 | 1600.0000 | PASS |
| `32-gon` | 2809.3006 | 2809.3006 | PASS |
| `64-gon` | 2822.8936 | 2822.8936 | PASS |
| `128-gon` | 2826.2980 | 2826.2980 | PASS |

## 9. Adversarial & Regulatory Threshold Coverage

- **Adversarial Geometry**: Self-intersecting polygons, empty coordinates, non-finite coordinates/elevations, invalid upper-floor support, excessive GFA, blocked envelopes (`MISSING_FRONTAGE`), and complete setback exclusion (`INFEASIBLE`).
- **Regulatory Thresholds**: FAR (`10.0`), OSR (`3%`), planting (`0.015 * GFA`), uncovered ground (`10%` office / `30%` condominium against their respective modeled bases), road-dependent setbacks, conservative 3 m private-boundary policy, height-plane limits, parking counts (office: `ceil(regulatedBuildingArea / 60)` when working-room area `>= 300 m²`; condominium: `1` space per unit when all units `>= 60 m²`), and fire-escape triggers.

## 10. Browser Viewport Matrix

| Viewport | Emulation | Overflow | Console/Page Errors | Status |
|---|---|---|---|---|
| `1920x1080` | Desktop | No | 0 | PASS |
| `1366x768` | Desktop | No | 0 | PASS |
| `1280x720` | Desktop | No | 0 | PASS |
| `1024x768` | Desktop | No | 0 | PASS |
| `390x844` | Mobile Touch | No | 0 | PASS |
| `360x800` | Mobile Touch | No | 0 | PASS |

## 11. Supported Feature Traceability

- Plot drawing & editing → `src/components/AsokMap.tsx`, `src/scenario/reducer.ts`
- Frontage & road-width scenarios → `src/scenario/frontage.ts`, `src/regulations/roadAndHeight.ts`
- Buildable envelope → `src/envelope/computeEnvelope.ts`, `src/envelope/setbacks.ts`
- Parametric designs & assessment → `src/design/generation.ts`, `src/design/assessment.ts`

## Phase 6B verification

- TypeScript and the production build passed. Asset validation counted 126 buildings and 114 roads.
- Vitest passed 101 tests in nine files, including all 65 baseline tests and 36 Phase 6B cases. The preprocessing suite passed all three tests.
- The six-viewport production suite passed 56 checks. It exercised the context and 2D/3D controls, condominium recalculation, and custom versus illustrative demo zoning. It reconciled checklist counts with the comparison table and opened the combined frontage, parking layout and Clause 90 rows to verify their new explanations. The drawing suite passed with real pointer input for the rectangle, concave plot, vertex edit and reset.
- All nine Playwright scripts passed against production preview. Phase 3B, Phase 4 and Phase 4B required updates to read machine statuses from the status attribute or to use the current tab navigation. The preview served the processed metadata endpoint with HTTP 200.
- In both demonstration office designs, the checklist changed from 11 passed, 0 failed, 4 unknown and 2 inapplicable to 7 passed, 0 failed, 10 unknown and 2 inapplicable. Three former open-space passes now require statutory eligibility evidence. The former road-setback pass became two unresolved statutory checks. Clause 90 adds a separate unresolved check. The combined office frontage assessment remains unresolved and presents both routes.
- The demo plot remains 787.68 m² and the envelope remains 501.71 m². Design A remains 999.93 m² at 7.0 m and Design B remains 849.97 m² at 10.5 m. The modeled overall status remains UNKNOWN. Pure residential designs within three storeys now receive an inapplicable combined frontage row.
- Automatic zoning awaits approved geographic evidence. Evidence-backed parking layout, access, legally qualifying open space and legal boundary measurements are still separate from the generated massings.
