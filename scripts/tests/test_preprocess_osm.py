"""Unit and integration tests for scripts/preprocess_osm.py."""

from __future__ import annotations

import json
from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import preprocess_osm as p


def _osm_wrap(body: str) -> str:
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<osm version="0.6">\n{body}\n</osm>\n'


def test_height_parsing_fixtures() -> None:
    assert p.compute_building_heights({"height": "24"})["heightM"] == 24.0
    assert p.compute_building_heights({"height": "24"})["heightSource"] == "tagged"

    assert p.compute_building_heights({"height": "24 m"})["heightM"] == 24.0
    assert p.compute_building_heights({"height": "24 m"})["heightSource"] == "tagged"

    lvl = p.compute_building_heights({"building:levels": "5"})
    assert lvl["heightM"] == 16.0
    assert lvl["heightSource"] == "levels"

    est = p.compute_building_heights({})
    assert est["heightM"] == 9.0
    assert est["heightSource"] == "estimated"

    ft = p.compute_building_heights({"height": "10 ft"})
    assert ft["heightSource"] == "tagged"
    assert abs(ft["heightM"] - 3.048) < 0.01

    fallback_lvl = p.compute_building_heights({"height": "10-20", "building:levels": "4"})
    assert fallback_lvl["heightM"] == 12.8
    assert fallback_lvl["heightSource"] == "levels"


def test_synthetic_osm_processing(tmp_path: Path) -> None:
    xml = _osm_wrap(
        """
  <node id="1" lon="100.5600" lat="13.7370" />
  <node id="2" lon="100.5602" lat="13.7370" />
  <node id="3" lon="100.5602" lat="13.7372" />
  <node id="4" lon="100.5600" lat="13.7372" />

  <node id="11" lon="100.5605" lat="13.7370" />
  <node id="12" lon="100.5608" lat="13.7370" />
  <node id="13" lon="100.5608" lat="13.7373" />
  <node id="14" lon="100.5605" lat="13.7373" />
  <node id="15" lon="100.5606" lat="13.7371" />
  <node id="16" lon="100.5607" lat="13.7371" />
  <node id="17" lon="100.5607" lat="13.7372" />
  <node id="18" lon="100.5606" lat="13.7372" />

  <!-- Valid closed building with Thai & English name -->
  <way id="100">
    <nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
    <tag k="building" v="commercial"/>
    <tag k="name" v="อาคารทดสอบ"/>
    <tag k="name:en" v="Test Tower"/>
    <tag k="height" v="24 m"/>
  </way>

  <!-- Building part excluded from primary -->
  <way id="101">
    <nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
    <tag k="building:part" v="yes"/>
  </way>

  <!-- Missing node ref -->
  <way id="102">
    <nd ref="1"/><nd ref="999"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
    <tag k="building" v="yes"/>
  </way>

  <!-- Invalid self-intersecting bowtie -->
  <way id="103">
    <nd ref="1"/><nd ref="3"/><nd ref="2"/><nd ref="4"/><nd ref="1"/>
    <tag k="building" v="yes"/>
  </way>

  <!-- Multipolygon with inner ring -->
  <way id="201"><nd ref="11"/><nd ref="12"/><nd ref="13"/><nd ref="14"/><nd ref="11"/></way>
  <way id="202"><nd ref="15"/><nd ref="16"/><nd ref="17"/><nd ref="18"/><nd ref="15"/></way>
  <relation id="300">
    <member type="way" ref="201" role="outer"/>
    <member type="way" ref="202" role="inner"/>
    <tag k="type" v="multipolygon"/>
    <tag k="building" v="yes"/>
    <tag k="building:levels" v="5"/>
  </relation>

  <!-- Incomplete relation -->
  <relation id="301">
    <member type="way" ref="9999" role="outer"/>
    <tag k="type" v="multipolygon"/>
    <tag k="building" v="yes"/>
  </relation>

  <!-- Road without name, with mapped width -->
  <way id="400">
    <nd ref="1"/><nd ref="2"/>
    <tag k="highway" v="residential"/>
    <tag k="width" v="8 m"/>
  </way>
"""
    )
    raw = tmp_path / "sample.osm"
    raw.write_text(xml, encoding="utf-8")
    out_dir = tmp_path / "out"
    meta = p.process_osm(raw, out_dir)

    assert meta["buildingStats"]["validOutputBuildings"] == 2
    assert meta["buildingStats"]["buildingPartsExcludedFromPrimary"] == 1
    assert meta["buildingStats"]["incompleteRelations"] == 1
    assert meta["roadStats"]["validOutputRoads"] == 1

    bldgs = json.loads((out_dir / "buildings.geojson").read_text(encoding="utf-8"))
    by_id = {f["id"]: f for f in bldgs["features"]}
    assert by_id["way/100"]["properties"]["name"] == "อาคารทดสอบ"
    assert by_id["way/100"]["properties"]["heightM"] == 24.0
    assert by_id["relation/300"]["properties"]["heightM"] == 16.0
    assert len(by_id["relation/300"]["geometry"]["coordinates"]) == 2  # outer + hole

    roads = json.loads((out_dir / "roads.geojson").read_text(encoding="utf-8"))
    r0 = roads["features"][0]["properties"]
    assert r0["mappedWidthM"] == 8.0
    assert r0["legalWidthM"] is None

    # Deterministic repeated run
    b1 = (out_dir / "buildings.geojson").read_text(encoding="utf-8")
    p.process_osm(raw, out_dir)
    b2 = (out_dir / "buildings.geojson").read_text(encoding="utf-8")
    assert b1 == b2


def test_real_asok_integration(tmp_path: Path) -> None:
    repo_root = Path(__file__).resolve().parents[2]
    raw = repo_root / "data" / "raw" / "osm" / "asok.osm"
    if not raw.exists():
        pytest.skip("asok.osm not present")

    out_dir = tmp_path / "asok_out"
    meta = p.process_osm(raw, out_dir)
    bldgs = json.loads((out_dir / "buildings.geojson").read_text(encoding="utf-8"))
    roads = json.loads((out_dir / "roads.geojson").read_text(encoding="utf-8"))

    assert len(bldgs["features"]) > 0
    assert len(roads["features"]) > 0
    hc = meta["buildingStats"]["heightProvenance"]
    assert hc["tagged"] + hc["levels"] + hc["estimated"] == len(bldgs["features"])
