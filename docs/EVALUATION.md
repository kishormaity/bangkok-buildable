# Bangkok Buildable — Technical Evaluation & Reliability Audit

## 1. Environment & Versions
- **OS / Runtime**: Windows 11, Node.js `v22.17.1`, Python `3.11.13` (`.venv-data`)
- **Frontend Stack**: React `18.3.1`, TypeScript `5.6.3` (strict), Vite `6.4.6`, MapLibre GL JS `6.21.0`, Terra Draw `1.40.0`, Proj4js `2.11.0`, JSTS `2.11.3`, `polygon-clipping`, Vitest `2.1.9`, Playwright.

## 2. Numerical & Geometry Benchmarks (5 warm-up + 30 measured iterations)
| Fixture | Vertices | Median | p95 | Max | Status |
|---|---:|---:|---:|---:|---|
| Demo (Asok) | 4 | `10.23 ms` | `17.23 ms` | `21.24 ms` | `READY` |
| Rectangle (40×50) | 4 | `5.76 ms` | `9.50 ms` | `9.57 ms` | `READY` |
| Concave L-shape | 6 | `6.19 ms` | `9.53 ms` | `9.96 ms` | `READY` |
| 32-gon | 32 | `20.80 ms` | `24.64 ms` | `26.60 ms` | `READY` |
| 64-gon | 64 | `40.82 ms` | `60.65 ms` | `66.05 ms` | `READY` |

## 3. Feature Traceability
| Feature | Status | Notes |
|---|---|---|
| Plot drawing & editing (Terra Draw) | **VERIFIED** | Rectangular, concave, vertex drag, cancel, reset |
| Location & zoning assumptions (`พ.5-3`) | **VERIFIED** | Illustrative demo + explicit user assumption |
| Road grouping & frontage detection | **VERIFIED** | Boundary proximity + alignment; `legalWidthM` kept separate |
| Building use selection (Office / Condo) | **VERIFIED** | Updates BMA & national open-space requirements |
| Planning & building-control calculations | **VERIFIED** | FAR, OSR, planting (`0.015*G`), setbacks, height `2*(W+d)` |
| 3D buildable envelope (`EPSG:32647`) | **VERIFIED** | Conservative corner disks + continuous clearance validation |
| Parametric design generation (A & B) | **VERIFIED** | Broad 2-storey (`999.93 m²`) & Stepped 3-storey (`849.97 m²`) |
| Independent compliance checklists | **VERIFIED** | Unified `DesignAssessment` shared with comparison |
| Real OSM surroundings (`asok.osm`) | **VERIFIED** | 126 buildings, 114 roads, offline local GeoJSON |
| Interactive comparison modal | **VERIFIED** | Side-by-side table, deterministic diffs, `View 3D` |
| Failure & `UNKNOWN` handling | **VERIFIED** | No false `PASS` on missing parking/planting/adjacency |

## 4. Reproduction Commands
```bash
npm run typecheck
npm test
npm run data:test
npm run build
node scripts/tests/e2e_phase5b.mjs
```
