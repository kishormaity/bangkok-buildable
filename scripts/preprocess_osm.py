"""Offline OSM XML 0.6 preprocessing pipeline for Asok Montri, Bangkok."""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

from pyproj import Transformer
from shapely.geometry import LineString, MultiPolygon, Polygon, mapping
from shapely.geometry.polygon import orient
from shapely.ops import polygonize, unary_union

SCHEMA_VERSION = "1.0.0"
SOURCE_URL = "https://api.openstreetmap.org/api/0.6/map?bbox=100.5594,13.7364,100.5626,13.7396"
BBOX = {"west": 100.5594, "south": 13.7364, "east": 100.5626, "north": 13.7396}

LEVEL_HEIGHT_M = 3.2
FALLBACK_HEIGHT_M = 9.0

VEHICULAR_HIGHWAYS = {
    "motorway",
    "trunk",
    "primary",
    "secondary",
    "tertiary",
    "unclassified",
    "residential",
    "living_street",
    "motorway_link",
    "trunk_link",
    "primary_link",
    "secondary_link",
    "tertiary_link",
}
SERVICE_HIGHWAYS = {"service"}
PEDESTRIAN_HIGHWAYS = {"footway", "pedestrian", "path", "steps", "cycleway"}

_TRANSFORMER_4326_TO_32647 = Transformer.from_crs(
    "EPSG:4326", "EPSG:32647", always_xy=True
)


def parse_length_metres(raw: str | None) -> tuple[float | None, str | None]:
    """Parse OSM height/width string into metres. Returns (value_m, error_reason)."""
    if raw is None:
        return None, None
    s = raw.strip().lower()
    if not s:
        return None, "empty"
    if any(ch in s for ch in (";", ",", "-")):
        return None, "malformed_range_or_list"

    m_ft = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*(?:ft|feet|')", s)
    if m_ft:
        val = float(m_ft.group(1)) * 0.3048
        return (val, None) if math.isfinite(val) and val > 0 else (None, "non_positive")

    m_m = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*(?:m|meter|meters|metre|metres)?", s)
    if m_m:
        val = float(m_m.group(1))
        return (val, None) if math.isfinite(val) and val > 0 else (None, "non_positive")

    return None, "unsupported_unit_or_format"


def parse_levels(raw: str | None) -> tuple[float | None, str | None]:
    """Parse OSM building:levels into positive float."""
    if raw is None:
        return None, None
    s = raw.strip()
    if not s:
        return None, "empty"
    try:
        val = float(s)
    except ValueError:
        return None, "non_numeric"
    if not math.isfinite(val) or val <= 0 or val > 200:
        return None, "out_of_range"
    return val, None


def compute_building_heights(tags: dict[str, str]) -> dict[str, Any]:
    """Compute heightM, baseHeightM, levels, heightSource, and any tag warnings."""
    warnings: list[str] = []
    base_m = 0.0

    min_h, min_h_err = parse_length_metres(tags.get("min_height"))
    if min_h_err:
        warnings.append(f"invalid_min_height:{min_h_err}")
    elif min_h is not None:
        base_m = min_h
    else:
        min_lvl, min_lvl_err = parse_levels(tags.get("building:min_level"))
        if min_lvl_err:
            warnings.append(f"invalid_min_level:{min_lvl_err}")
        elif min_lvl is not None:
            base_m = min_lvl * LEVEL_HEIGHT_M

    levels_val, levels_err = parse_levels(tags.get("building:levels"))
    if levels_err:
        warnings.append(f"invalid_levels:{levels_err}")

    h_val, h_err = parse_length_metres(tags.get("height"))
    if h_err:
        warnings.append(f"invalid_height:{h_err}")

    if h_val is not None:
        height_m = round(h_val, 3)
        source = "tagged"
    elif levels_val is not None:
        height_m = round(levels_val * LEVEL_HEIGHT_M, 3)
        source = "levels"
    else:
        height_m = FALLBACK_HEIGHT_M
        source = "estimated"

    if height_m < base_m:
        height_m = base_m
        warnings.append("clamped_height_to_base")

    return {
        "heightM": height_m,
        "baseHeightM": round(base_m, 3),
        "levels": levels_val,
        "heightSource": source,
        "warnings": warnings,
    }


def classify_highway(hw: str) -> tuple[str, bool]:
    if hw in VEHICULAR_HIGHWAYS:
        return "vehicular", True
    if hw in SERVICE_HIGHWAYS:
        return "service", False
    if hw in PEDESTRIAN_HIGHWAYS:
        return "pedestrian", False
    return "other", False


def is_asok_montri(name: str | None, name_en: str | None) -> bool:
    combined = f"{name or ''} {name_en or ''}".lower()
    return "อโศกมนตรี" in combined or "asok montri" in combined or "asoke" in combined


def projected_area_m2(geom: Polygon | MultiPolygon) -> float:
    def _ring_area(coords: list[tuple[float, float]]) -> float:
        pts = [_TRANSFORMER_4326_TO_32647.transform(x, y) for x, y in coords]
        return Polygon(pts).area

    if isinstance(geom, Polygon):
        area = _ring_area(list(geom.exterior.coords))
        for hole in geom.interiors:
            area -= _ring_area(list(hole.coords))
        return round(max(0.0, area), 2)
    return round(sum(projected_area_m2(p) for p in geom.geoms), 2)


def orient_geojson(geom: Polygon | MultiPolygon) -> Polygon | MultiPolygon:
    if isinstance(geom, Polygon):
        return orient(geom, sign=1.0)
    return MultiPolygon([orient(p, sign=1.0) for p in geom.geoms])


def process_osm(raw_path: Path, out_dir: Path) -> dict[str, Any]:
    if not raw_path.exists():
        raise FileNotFoundError(f"Raw OSM XML not found at {raw_path}")

    raw_bytes = raw_path.read_bytes()
    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    raw_size = len(raw_bytes)

    try:
        root = ET.fromstring(raw_bytes.decode("utf-8"))
    except ET.ParseError as exc:
        raise ValueError(f"Malformed OSM XML: {exc}") from exc

    if root.tag != "osm" or root.attrib.get("version") != "0.6":
        raise ValueError(
            f"Unsupported OSM XML root/version: tag={root.tag}, version={root.attrib.get('version')}"
        )

    nodes: dict[str, tuple[float, float]] = {}
    ways: dict[str, dict[str, Any]] = {}
    relations: list[dict[str, Any]] = []

    for elem in root:
        if elem.tag == "node":
            nid = elem.attrib.get("id")
            lon_s = elem.attrib.get("lon")
            lat_s = elem.attrib.get("lat")
            if not nid or lon_s is None or lat_s is None:
                continue
            lon, lat = float(lon_s), float(lat_s)
            if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
                raise ValueError(f"Out-of-range coordinate on node {nid}: ({lon}, {lat})")
            nodes[nid] = (lon, lat)
        elif elem.tag == "way":
            wid = elem.attrib.get("id")
            if not wid:
                continue
            nds = [nd.attrib["ref"] for nd in elem.findall("nd") if "ref" in nd.attrib]
            tags = {
                t.attrib["k"]: t.attrib["v"]
                for t in elem.findall("tag")
                if "k" in t.attrib and "v" in t.attrib
            }
            ways[wid] = {"id": wid, "nds": nds, "tags": tags}
        elif elem.tag == "relation":
            rid = elem.attrib.get("id")
            if not rid:
                continue
            members = [
                {
                    "type": m.attrib.get("type", ""),
                    "ref": m.attrib.get("ref", ""),
                    "role": m.attrib.get("role", ""),
                }
                for m in elem.findall("member")
            ]
            tags = {
                t.attrib["k"]: t.attrib["v"]
                for t in elem.findall("tag")
                if "k" in t.attrib and "v" in t.attrib
            }
            relations.append({"id": rid, "members": members, "tags": tags})

    building_features: list[dict[str, Any]] = []
    road_features: list[dict[str, Any]] = []
    warnings: list[str] = []

    stats = {
        "rawBuildingWayCount": 0,
        "buildingPartCount": 0,
        "excludedBuildingCount": 0,
        "incompleteRelationCount": 0,
        "missingNodeRefCount": 0,
        "invalidTagCount": 0,
        "heightCounts": {"tagged": 0, "levels": 0, "estimated": 0},
        "roadCategories": {"vehicular": 0, "service": 0, "pedestrian": 0, "other": 0},
        "namedRoadCount": 0,
    }

    relation_member_way_ids: set[str] = set()

    # 1. Building multipolygon relations
    for rel in relations:
        tags = rel["tags"]
        b_tag = tags.get("building")
        if tags.get("type") != "multipolygon" or not b_tag or b_tag in {"no", "false", "0"}:
            continue

        outer_lines: list[LineString] = []
        inner_lines: list[LineString] = []
        incomplete = False
        member_wids: list[str] = []

        for mem in rel["members"]:
            if mem["type"] != "way":
                continue
            w = ways.get(mem["ref"])
            if not w:
                incomplete = True
                continue
            coords = [nodes[nid] for nid in w["nds"] if nid in nodes]
            if len(coords) < 2 or len(coords) != len(w["nds"]):
                incomplete = True
                continue
            member_wids.append(mem["ref"])
            line = LineString(coords)
            if mem["role"] == "inner":
                inner_lines.append(line)
            else:
                outer_lines.append(line)

        if incomplete or not outer_lines:
            stats["incompleteRelationCount"] += 1
            warnings.append(f"relation/{rel['id']}:incomplete_multipolygon")
            continue

        outer_polys = list(polygonize(outer_lines))
        inner_polys = list(polygonize(inner_lines)) if inner_lines else []
        if not outer_polys:
            stats["incompleteRelationCount"] += 1
            warnings.append(f"relation/{rel['id']}:unclosed_outer_rings")
            continue

        geom: Polygon | MultiPolygon = unary_union(outer_polys)
        if inner_polys:
            geom = geom.difference(unary_union(inner_polys))

        if geom.is_empty or not geom.is_valid or not isinstance(geom, (Polygon, MultiPolygon)):
            stats["excludedBuildingCount"] += 1
            warnings.append(f"relation/{rel['id']}:invalid_geometry")
            continue

        relation_member_way_ids.update(member_wids)
        oriented = orient_geojson(geom)
        h_info = compute_building_heights(tags)
        stats["heightCounts"][h_info["heightSource"]] += 1
        stats["invalidTagCount"] += len(h_info["warnings"])

        building_features.append(
            {
                "type": "Feature",
                "id": f"relation/{rel['id']}",
                "properties": {
                    "id": f"relation/{rel['id']}",
                    "osmId": rel["id"],
                    "osmType": "relation",
                    "name": tags.get("name"),
                    "nameEn": tags.get("name:en"),
                    "buildingType": b_tag,
                    "heightM": h_info["heightM"],
                    "baseHeightM": h_info["baseHeightM"],
                    "levels": h_info["levels"],
                    "heightSource": h_info["heightSource"],
                    "areaM2": projected_area_m2(oriented),
                },
                "geometry": mapping(oriented),
            }
        )

    # 2. Building ways & road ways
    for wid, w in ways.items():
        tags = w["tags"]
        if tags.get("building:part") and not tags.get("building"):
            stats["buildingPartCount"] += 1
            continue

        b_tag = tags.get("building")
        if b_tag and b_tag not in {"no", "false", "0"} and wid not in relation_member_way_ids:
            stats["rawBuildingWayCount"] += 1
            coords: list[tuple[float, float]] = []
            missing = False
            for nid in w["nds"]:
                pt = nodes.get(nid)
                if pt is None:
                    missing = True
                    break
                coords.append(pt)

            if missing:
                stats["missingNodeRefCount"] += 1
                stats["excludedBuildingCount"] += 1
                warnings.append(f"way/{wid}:missing_node_ref")
                continue

            if len(coords) < 4 or coords[0] != coords[-1]:
                stats["excludedBuildingCount"] += 1
                warnings.append(f"way/{wid}:unclosed_or_degenerate")
                continue

            poly = Polygon(coords)
            if not poly.is_valid or poly.area <= 0:
                stats["excludedBuildingCount"] += 1
                warnings.append(f"way/{wid}:invalid_polygon")
                continue

            oriented = orient_geojson(poly)
            h_info = compute_building_heights(tags)
            stats["heightCounts"][h_info["heightSource"]] += 1
            stats["invalidTagCount"] += len(h_info["warnings"])

            building_features.append(
                {
                    "type": "Feature",
                    "id": f"way/{wid}",
                    "properties": {
                        "id": f"way/{wid}",
                        "osmId": wid,
                        "osmType": "way",
                        "name": tags.get("name"),
                        "nameEn": tags.get("name:en"),
                        "buildingType": b_tag,
                        "heightM": h_info["heightM"],
                        "baseHeightM": h_info["baseHeightM"],
                        "levels": h_info["levels"],
                        "heightSource": h_info["heightSource"],
                        "areaM2": projected_area_m2(oriented),
                    },
                    "geometry": mapping(oriented),
                }
            )

        hw = tags.get("highway")
        if hw:
            coords = [nodes[nid] for nid in w["nds"] if nid in nodes]
            if len(coords) < 2 or len(coords) != len(w["nds"]):
                stats["missingNodeRefCount"] += 1
                warnings.append(f"road/way/{wid}:missing_node_ref")
                continue

            category, frontage_candidate = classify_highway(hw)
            stats["roadCategories"][category] += 1
            name = tags.get("name")
            name_en = tags.get("name:en")
            if name or name_en:
                stats["namedRoadCount"] += 1

            mapped_w, _ = parse_length_metres(tags.get("width") or tags.get("est_width"))
            asok = is_asok_montri(name, name_en)

            road_features.append(
                {
                    "type": "Feature",
                    "id": f"way/{wid}",
                    "properties": {
                        "id": f"way/{wid}",
                        "osmId": wid,
                        "name": name,
                        "nameEn": name_en,
                        "highway": hw,
                        "category": category,
                        "ref": tags.get("ref"),
                        "lanes": tags.get("lanes"),
                        "oneway": tags.get("oneway"),
                        "surface": tags.get("surface"),
                        "mappedWidthM": mapped_w,
                        "legalWidthM": None,
                        "legalWidthRangeM": [16.0, 29.99] if asok else None,
                        "widthProvenance": (
                            "Bangkok Comprehensive Plan B.E. 2556, road schedule Section 13, item 12"
                            if asok
                            else "unknown"
                        ),
                        "frontageCandidate": frontage_candidate,
                    },
                    "geometry": mapping(LineString(coords)),
                }
            )

    building_features.sort(key=lambda f: f["id"])
    road_features.sort(key=lambda f: f["id"])

    if not building_features or not road_features:
        raise ValueError("Preprocessing produced empty building or road feature collection.")

    all_lons = [pt[0] for pt in nodes.values()]
    all_lats = [pt[1] for pt in nodes.values()]

    metadata = {
        "datasetName": "Asok Montri Road, Bangkok (OSM Extract)",
        "sourceUrl": SOURCE_URL,
        "provider": "OpenStreetMap contributors",
        "license": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "boundingBox": BBOX,
        "actualBounds": {
            "west": min(all_lons),
            "south": min(all_lats),
            "east": max(all_lons),
            "north": max(all_lats),
        },
        "rawFileSizeBytes": raw_size,
        "rawSha256": sha256,
        "schemaVersion": SCHEMA_VERSION,
        "inputCounts": {
            "nodes": len(nodes),
            "ways": len(ways),
            "relations": len(relations),
        },
        "buildingStats": {
            "rawBuildingWays": stats["rawBuildingWayCount"],
            "validOutputBuildings": len(building_features),
            "excludedBuildings": stats["excludedBuildingCount"],
            "buildingPartsExcludedFromPrimary": stats["buildingPartCount"],
            "incompleteRelations": stats["incompleteRelationCount"],
            "heightProvenance": stats["heightCounts"],
        },
        "roadStats": {
            "validOutputRoads": len(road_features),
            "namedRoads": stats["namedRoadCount"],
            "byCategory": stats["roadCategories"],
        },
        "validationStats": {
            "missingNodeRefs": stats["missingNodeRefCount"],
            "invalidTagCount": stats["invalidTagCount"],
            "warningsCount": len(warnings),
        },
        "warnings": warnings[:50],
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    _atomic_write_json(
        out_dir / "buildings.geojson",
        {"type": "FeatureCollection", "features": building_features},
    )
    _atomic_write_json(
        out_dir / "roads.geojson",
        {"type": "FeatureCollection", "features": road_features},
    )
    _atomic_write_json(out_dir / "metadata.json", metadata)

    return metadata


def _atomic_write_json(target: Path, payload: Any) -> None:
    fd, tmp_path = tempfile.mkstemp(dir=str(target.parent), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp_path, target)
    except Exception:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    raw_path = repo_root / "data" / "raw" / "osm" / "asok.osm"
    out_dir = repo_root / "public" / "data" / "processed"
    try:
        meta = process_osm(raw_path, out_dir)
        print(
            json.dumps(
                {
                    "status": "ok",
                    "buildings": meta["buildingStats"]["validOutputBuildings"],
                    "roads": meta["roadStats"]["validOutputRoads"],
                    "sha256": meta["rawSha256"],
                }
            )
        )
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
