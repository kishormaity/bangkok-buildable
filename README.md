# Bangkok Buildable

Interactive architectural feasibility explorer for Bangkok real estate developers and architects.

## Project Overview

Bangkok Buildable is a browser-based preliminary feasibility tool for evaluating small-scale commercial and residential building massing on arbitrary user-drawn land plots. Starting from an illustrative demonstration site on Asok Montri Road (`พ.5-3`), users can draw or edit custom polygon boundaries, select a frontage road, configure legal road-width scenarios, choose a building use (`office` or `condominium`), inspect the regulatory buildable envelope, and compare two deterministic parametric building proposals with independent compliance checklists.

Surrounding geographic context is provided by a limited bundled OpenStreetMap extract for Asok Montri Road—not full Bangkok citywide coverage. Custom plots use explicit user-assumed `พ.5-3` commercial zoning, and there is no authoritative automatic citywide parcel zoning lookup. The application runs entirely in the browser using committed GeoJSON assets; no backend, database, Python runtime, or external API credentials are required.

## Core Functionality

- **Interactive Bangkok Map**: MapLibre GL JS 2D/3D map with real surrounding building footprints and road centerlines.
- **Plot Drawing & Editing**: Terra Draw polygon drawing, vertex dragging, concave polygon support, and real-time area/perimeter calculation.
- **Frontage & Road-Width Scenarios**: Automatic frontage-edge candidate detection, divided-carriageway grouping, explicit road selection, and road-width provenance (`exact`, `scenario`, or `unknown`).
- **Building Uses**: `office` and `condominium` regulatory profiles.
- **Metric Geometry Engine**: WGS84 (`EPSG:4326`) to UTM Zone 47N (`EPSG:32647`) projection, polygon validation, inward normals, edge-specific setbacks, conservative corner approximations, and height-plane clipping.
- **Parametric Building Generation**: Two deterministic strategies (broad 2-storey block and compact stepped 3-storey block) with floor containment, independent metric measurement, and diversity verification.
- **Independent Compliance Assessment**: Per-design rule checklists separating modeled status (`PASS`, `FAIL`, `UNKNOWN`, `NOT_APPLICABLE`) from legal evidence status (`ASSUMED`, `UNKNOWN`), plus side-by-side comparison.

## Quick Start

Requires **Node.js 22.17.1** (or compatible Node 22 LTS) and **npm**.

```bash
# 1. Install dependencies from the committed lockfile
npm ci

# 2. Start local development server
npm run dev

# 3. Build production static bundle (validates processed GeoJSON assets)
npm run build

# 4. Preview production bundle locally
npm run preview
```

## Architecture

```mermaid
flowchart LR
  U[User Inputs] --> S[Scenario State]
  S --> G[Metric Projection & Validation]
  G --> R[Regulatory Evaluation]
  R --> E[Buildable Envelope]
  E --> D[Parametric Generation]
  D --> A[Independent Assessment]
  A --> UI[Map & Comparison Interface]
```

- **Scenario State (`src/scenario/`)**: Pure reducer managing plot geometry, frontage edge/road selection, road-width provenance, legal adjacency, and building type.
- **Metric Geometry (`src/geometry/`)**: `proj4` (`EPSG:4326` ↔ `EPSG:32647`) and `jsts` polygon validation, area/perimeter, and boolean operations.
- **Regulatory Engine (`src/regulations/`)**: Pure TypeScript evaluation of `พ.5-3` planning budgets, building-control setbacks, open space, planting, height planes, parking, and fire-escape triggers.
- **Buildable Envelope (`src/envelope/`)**: Edge-specific setback exclusion strips, conservative circumscribed corner disks, `polygon-clipping` difference, and height-plane clipping.
- **Parametric Design (`src/design/`)**: Deterministic footprint search, 2-storey and 3-storey massing, independent `measureDesignCandidate` / `validateDesignCandidate`, and unified `DesignAssessment`.

## Geometry Implementation

- **Projection**: `EPSG:4326` (WGS84) to `EPSG:32647` (WGS84 / UTM Zone 47N) via `proj4`.
- **Setbacks**: Exact-width `CAP_FLAT` segment exclusion strips combined with conservative circumscribed endpoint polygons ($R = r / \cos(\pi / (4q))$ with `CORNER_QUADRANT_SEGMENTS = 16`, producing a 64-vertex circumscribed endpoint disk) so straight interiors and concave corners never infringe required clearances. The 3 m private-boundary clearance is a conservative design policy rather than a universal statutory rule.
- **Boolean Operations**: `jsts` for validation, area, distance, and containment; `polygon-clipping` for robust multi-primitive difference against the plot boundary, supporting disconnected components and interior holes.
- **Height Envelope**: Point-dependent $2 \times (\text{road width} + \text{setback})$ height-plane clipping relative to the selected frontage frame.

## Regulatory Implementation

Implemented against the modeled `พ.5-3` (High-Density Commercial) profile in `src/regulations/`:
- **Planning**: FAR (`10.0`), OSR (`3%`), and permeable planting (`1.5%` of GFA).
- **Building Control**: Road-dependent front setback, conservative 3 m private-boundary setback policy, uncovered ground open space (`10%` for `office` and `30%` for `condominium`, evaluated against their respective modeled BMA and national open-space bases), height planes, and fire-escape triggers.
- **Parking**:
  - **Office**: Conditional on working-room area; `NOT_APPLICABLE` when working-room area `< 300 m²`, `ceil(regulatedBuildingArea / 60)` when `>= 300 m²`, and `UNKNOWN` when working-room or parking evidence is missing.
  - **Condominium**: Simplified supported model of `1` space per unit when all relevant units meet the `60 m²` threshold; smaller-unit scenarios remain outside the simplified model, and missing unit evidence remains `UNKNOWN`.
- **Statuses**:
  - `PASS`: Modeled requirement satisfied under stated assumptions.
  - `FAIL`: Modeled requirement violated.
  - `UNKNOWN`: Missing legal evidence or unverified external condition (e.g. unknown legal road width or unverified parking layout).
  - `NOT_APPLICABLE`: Rule trigger does not apply to the modeled building.

## Building Generation

- **Design A (`design-a-broad-block`)**: Broad 2-storey massing (up to 7.0 m).
- **Design B (`design-b-compact-stepped`)**: Compact stepped 3-storey massing (up to 10.5 m).
- Both strategies use deterministic footprint search inside the buildable envelope, verify upper-floor support containment, and are independently measured and validated. No LLM or trained AI model is used. Fewer than two alternatives may be returned when envelope area or geometry cannot support both strategies.

## Data Provenance

See [Data provenance](docs/DATA_PROVENANCE.md) for full details.
- **Source**: OpenStreetMap extract for Asok Montri Road, Bangkok (ODbL).
- **Processed Assets**: `public/data/processed/buildings.geojson` (126 buildings: 2 tagged, 65 level-derived, 59 fallback), `public/data/processed/roads.geojson` (114 road ways), and `public/data/processed/metadata.json`.
- **Demonstration Plot**: Illustrative boundary on Asok Montri Road (`787.68 m²`); not an authoritative cadastral parcel.

## Evaluation

See [Evaluation](docs/EVALUATION.md) for full results.
- **Full-Pipeline Benchmark**: 6 fixtures × 30 measured iterations (180 total) on Node `v22.17.1` — `Asok-Demo` median `11.73 ms`, `Rectangle-40x50` `5.89 ms`, `Concave-L` `12.93 ms`, `32-gon` `31.42 ms`, `64-gon` `67.29 ms`, `128-gon` `243.80 ms` (all 180/180 iterations passed).
- **Browser Suite**: Verified across 6 viewports (`1920x1080`, `1366x768`, `1280x720`, `1024x768`, `390x844` touch, `360x800` touch) with 0 console/page/network errors.

## Known Limitations

- **Illustrative Parcel & Zoning**: The demo plot is illustrative; custom plots assume `พ.5-3` commercial zoning without authoritative cadastral lookup.
- **Road Width & Legal Evidence**: Exact legal road width and boundary adjacency may require manual verification.
- **Estimated Heights**: 124 of 126 surrounding buildings use level-derived or fallback height estimates.
- **Product Scope Limits**: Single-building scope, `office` and `condominium` uses only, maximum 3 storeys, 10.5 m engineering height cap, and 1,000 m² engineering GFA cap.
- **Runtime & Testing**: High-vertex polygons (e.g. 128-gon) increase computation latency; browser rendering requires WebGL; mobile tests use Playwright touch emulation rather than physical devices.

## Repository Structure

- `src/` — Application source (`geometry/`, `regulations/`, `envelope/`, `design/`, `scenario/`, `components/`, `data/`)
- `public/data/processed/` — Committed GeoJSON and metadata assets
- `scripts/` — Build asset validation, OSM preprocessing, benchmark, and Playwright E2E scripts
- `docs/` — `DATA_PROVENANCE.md` and `EVALUATION.md`

## Testing & Reproducibility

### A. Required Application Setup
Requires **Node.js 22.17.1** (or compatible Node 22 LTS) and **npm**:
```bash
npm ci
npm run dev
```

### B. Production Preview
```bash
npm run build
npm run preview
```

### C. TypeScript & Application Tests
```bash
npm run typecheck
npm test
```

### D. Browser Evaluation
Requires a compatible local Chrome/Chromium installation (Playwright `chrome` channel) and expects `http://localhost:4186`:

Terminal 1:
```bash
npm run preview -- --port 4186 --strictPort
```

Terminal 2:
```bash
node scripts/tests/e2e_phase5b_verified.mjs
```

### E. Optional Python Data Preparation & Tests
Python and preprocessing dependencies are optional for running the main application. On Windows, use [uv](https://docs.astral.sh/uv/) and an installed Python 3.11. Run these commands from the repository root:

```powershell
uv venv --python 3.11 --no-python-downloads .venv-data
uv pip install --python .venv-data\Scripts\python.exe -r scripts/requirements-data.txt
.\.venv-data\Scripts\python.exe -m pytest scripts/tests -v
```

The real Asok integration test requires the approved local fixture at `data/raw/osm/asok.osm`. Check its SHA-256 against [Data provenance](docs/DATA_PROVENANCE.md) before running the test. Without the fixture, pytest skips that integration test. For an offline install with a populated uv cache, add `--offline` to the `uv pip install` command.

### Phase 6B evidence

The checklist evaluates required and provided parking separately from layout and Clause 90 public-way access. A facility providing at least 15 spaces needs evidence of legal public access, a right-of-way at least 6 m wide and continuation to a wider public way. Layout and maneuvering remain unresolved for generated massings.

The BMA frontage row covers both Clause 53 and the Clause 52(6) ordinary route. The supported pure residential condominium through three storeys is exempt from the combined obligation. Office massings still require a qualifying facade and road relationship or documented front space and internal access.

The front setback shown in the site summary is the conservative shared-envelope policy. The checklist reports national and Bangkok statutory setbacks individually and identifies their measurement origins. The model retains the 3 m private-boundary policy. Generated massings propose no roof deck.

Geometric uncovered ground comes from the union of projected floors. Zoning, Bangkok and national eligibility require separate evidence. A planting budget does not establish eligible permeable ground.
