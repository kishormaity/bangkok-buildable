# Bangkok Buildable — Engineering Evaluation (Phase 5B.2)

## 1. Scope & Methodology

This evaluation verifies the end-to-end deterministic feasibility pipeline (`validateMetricPolygon` → `evaluateRegulations` → `computeBuildableEnvelope` → `generateDesignAlternatives`) and the production browser bundle across 6 desktop and mobile viewports.

- **Benchmark**: 5 warm-up iterations + 30 measured iterations per fixture (180 total measured iterations across 6 fixtures) using `scripts/bench_full_pipeline.test.ts` on Node.js `v22.17.1`. Every measured iteration asserts actual `polygonArea(v.value)` consistency, finite non-negative envelope area bounded by plot area, 2 unique design alternatives, finite design metrics, `modeledStatus !== 'FAIL'`, `legalEvidenceStatus !== 'VERIFIED'`, and exact `counts` reconciliation. Median uses the conventional even-count average of the two middle timings.
- **Browser Evaluation**: `scripts/tests/e2e_phase5b_verified.mjs` against `vite preview` (`dist/`) on `http://localhost:4186/` across 6 viewports (`1920x1080`, `1366x768`, `1280x720`, `1024x768`, `390x844` touch, `360x800` touch), with console/pageerror/requestfailed/HTTP>=400/external-geo-request telemetry listeners attached before navigation.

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
