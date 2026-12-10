# Data Provenance & Reproducibility

## Source Dataset
- **Provider**: OpenStreetMap contributors
- **License**: Open Database License (ODbL 1.0) — [https://www.openstreetmap.org/copyright](https://www.openstreetmap.org/copyright)
- **Extraction Bounding Box**: West `100.5594`, South `13.7364`, East `100.5626`, North `13.7396`
- **Source URL (metadata only)**: `https://api.openstreetmap.org/api/0.6/map?bbox=100.5594,13.7364,100.5626,13.7396`
- **Local Raw File**: `data/raw/osm/asok.osm` (`1,025,321` bytes, excluded from Git)
- **Raw SHA-256**: `dd06eccfc046aad41052147234d7c27b79067907cdc1fad38bf3a253aefb5f6c`

## Regenerating Processed Assets
1. Place the raw OSM XML 0.6 extract at `data/raw/osm/asok.osm`.
2. Run `npm run data:prepare` (executes `scripts/preprocess_osm.py` in `.venv-data`).
3. Outputs are written atomically to `public/data/processed/`:
   - `buildings.geojson`
   - `roads.geojson`
   - `metadata.json`

## Height & Width Methodology
- **Building Heights**:
  1. `tagged`: Explicit OSM `height` tag (supports `m` and `ft`).
  2. `levels`: OSM `building:levels × 3.2 m`.
  3. `estimated`: Fallback `9.0 m` when neither is valid.
- **Road Widths**:
  - `mappedWidthM` is parsed from OSM `width`/`est_width` and never treated as legal right-of-way width (`legalWidthM` defaults to `null`).
  - Asok Montri Road carries `legalWidthRangeM: [16.0, 29.99]` per Bangkok Comprehensive Plan B.E. 2556, road schedule Section 13, item 12.
- **Runtime Isolation**: The browser application loads only the local processed GeoJSON/JSON files from `/data/processed/` and makes zero runtime Overpass or external tile requests.
## Fresh Checkout & Static Deployment
- A fresh Git checkout includes `public/data/processed/buildings.geojson`, `roads.geojson`, and `metadata.json`.
- `npm ci` followed by `npm run build` validates these committed assets via `scripts/validate_assets.mjs` and builds the static bundle **without** requiring Python, `uv`, `data/raw/osm/asok.osm`, or any external geographic API.

## Licensing Distinction
- **Derived Geographic Data (`public/data/processed/*`)**: Licensed under the Open Database License (**ODbL 1.0**) — © OpenStreetMap contributors.
- **Application Source Code**: Proprietary / unassigned to this hiring assignment; no open-source code license is granted or implied by the ODbL data notice.

## Phase 6B zoning evidence

The demonstration zone is illustrative. Custom plots retain the explicit zoning assumption option and otherwise remain unresolved. The local checkout lacked the approved numbered-zone polygon and the named references `data/references/002_cpd56.pdf` and `data/references/1039.pdf`. A defensible inferred interior would require approved descriptions and maps, georeferencing control points and metric error, an uncertainty margin, and documented coverage excluding ambiguous boundaries. The processed OSM extent supplies context only.
