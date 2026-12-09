# Phase 2C — Interactive Site Definition & Frontage Scenario

## Controls & Geometry
- **Draw Plot / Edit Plot**: Powered by `terra-draw` + `terra-draw-maplibre-gl-adapter` in 2D top-down mode. Supports arbitrary convex/concave/irregular exterior polygons, vertex dragging, midpoint insertion, and `Escape` to cancel.
- **Metric Measurements**: All area (`m²`) and perimeter (`m`) calculations project `EPSG:4326` inputs to `EPSG:32647` (UTM 47N) via `proj4` and `jsts`.

## Road Grouping & Frontage Detection
- **Logical Road Grouping (`groupLogicalRoads`)**: Groups OSM `LineString` ways sharing a normalized name only when spatially proximate (`<= 60 m`), preventing disconnected same-name roads from merging.
- **Candidate Detection (`detectFrontageCandidates`)**: Evaluates boundary-to-segment distance and local edge alignment within `50 m`, preferring `vehicular` roads over `service` roads and excluding `pedestrian` paths.

## Limitations (Not Yet Implemented)
- Legal compliance calculations (FAR, OSR, setbacks, height limits) and procedural building generation are **not** yet implemented.
- Zoning (`พ.5-3`) applies only as an illustrative scenario for the demonstration plot; newly drawn plots report unresolved zoning.

## Running Tests & Preview
- `npm run typecheck` — TypeScript strict check
- `npm test` — Vitest suite (`23` tests)
- `npm run data:test` — Python OSM preprocessing tests (`3` tests)
- `npm run build` — Asset validation + TypeScript + Vite production build
- `npx vite preview --port 4174` — Local production preview
