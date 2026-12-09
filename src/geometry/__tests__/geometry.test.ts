import { describe, expect, it } from 'vitest';
import {
  COORDINATE_TOLERANCE_M,
  extractMultiPolygonComponents,
  geoPoint,
  geoToMetricPoint,
  geoToMetricPolygon,
  inwardMitredSetback,
  isEmptyGeometry,
  metricPoint,
  metricToGeoPoint,
  metricToGeoPolygon,
  pointToSegmentDistance,
  polygonArea,
  polygonContains,
  polygonDifference,
  polygonIntersection,
  polygonPerimeter,
  validateMetricMultiPolygon,
  validateMetricPolygon,
  type MetricPolygon,
  type MetricRing,
} from '../index';

function poly(coords: Array<[number, number]>): MetricPolygon {
  return {
    type: 'Polygon',
    coordinates: [coords.map(([x, y]) => metricPoint(x, y))],
  };
}

describe('Phase 2A Metric Geometry Engine', () => {
  it('TEST A — Rectangle: area 2000, perimeter 180, 2m inward offset 1656', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const valid = validateMetricPolygon(rect);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    expect(polygonArea(valid.value)).toBeCloseTo(2000, 6);
    expect(polygonPerimeter(valid.value)).toBeCloseTo(180, 6);

    const offset = inwardMitredSetback(valid.value, 2);
    expect(offset.ok).toBe(true);
    if (!offset.ok || !offset.value) return;

    expect(offset.value.type).toBe('Polygon');
    expect(polygonArea(offset.value)).toBeCloseTo(1656, 6);
  });

  it('TEST B — Concave L shape: area 1600, 2m inward mitred offset 1256, valid & contained', () => {
    const lShape = poly([
      [0, 0],
      [40, 0],
      [40, 30],
      [20, 30],
      [20, 50],
      [0, 50],
      [0, 0],
    ]);
    const valid = validateMetricPolygon(lShape);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    expect(polygonArea(valid.value)).toBeCloseTo(1600, 6);

    const offset = inwardMitredSetback(valid.value, 2);
    expect(offset.ok).toBe(true);
    if (!offset.ok || !offset.value) return;

    expect(offset.value.type).toBe('Polygon');
    const validOffset = validateMetricPolygon(offset.value as MetricPolygon);
    expect(validOffset.ok).toBe(true);
    expect(polygonArea(offset.value)).toBeCloseTo(1256, 6);
    expect(polygonContains(valid.value, offset.value)).toBe(true);
  });

  it('TEST C — Split geometry: area 220, 2m inward mitred offset -> MultiPolygon (2 components, 72 m²)', () => {
    const dumbbell = poly([
      [0, 0],
      [10, 0],
      [10, 4],
      [20, 4],
      [20, 0],
      [30, 0],
      [30, 10],
      [20, 10],
      [20, 6],
      [10, 6],
      [10, 10],
      [0, 10],
      [0, 0],
    ]);
    const valid = validateMetricPolygon(dumbbell);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    expect(polygonArea(valid.value)).toBeCloseTo(220, 6);

    const offset = inwardMitredSetback(valid.value, 2);
    expect(offset.ok).toBe(true);
    if (!offset.ok || !offset.value) return;

    expect(offset.value.type).toBe('MultiPolygon');
    const components = extractMultiPolygonComponents(offset.value);
    expect(components).toHaveLength(2);
    expect(polygonArea(offset.value)).toBeCloseTo(72, 6);
    for (const comp of components) {
      expect(polygonContains(valid.value, comp)).toBe(true);
    }
  });

  it('TEST D — Infeasible narrow plot: area 25, 3m inward offset -> empty result', () => {
    const tiny = poly([
      [0, 0],
      [5, 0],
      [5, 5],
      [0, 5],
      [0, 0],
    ]);
    const valid = validateMetricPolygon(tiny);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    expect(polygonArea(valid.value)).toBeCloseTo(25, 6);

    const offset = inwardMitredSetback(valid.value, 3);
    expect(offset.ok).toBe(true);
    if (!offset.ok) return;

    expect(isEmptyGeometry(offset.value)).toBe(true);
    expect(extractMultiPolygonComponents(offset.value)).toHaveLength(0);
  });

  it('TEST E — Self-intersection: invalid geometry with structured explanation', () => {
    const bowtie = poly([
      [0, 0],
      [10, 10],
      [0, 10],
      [10, 0],
      [0, 0],
    ]);
    const res = validateMetricPolygon(bowtie);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    expect(res.error.code).toBe('SELF_INTERSECTION');
    expect(res.error.message.length).toBeGreaterThan(0);
  });

  it('TEST F — Interior hole: 20x20 outer, 5x5 hole -> net area 375, hole preserved', () => {
    const outer: MetricRing = [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
      [0, 0],
    ].map(([x, y]) => metricPoint(x!, y!));
    const hole: MetricRing = [
      [5, 5],
      [5, 10],
      [10, 10],
      [10, 5],
      [5, 5],
    ].map(([x, y]) => metricPoint(x!, y!));

    const withHole: MetricPolygon = { type: 'Polygon', coordinates: [outer, hole] };
    const valid = validateMetricPolygon(withHole);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    expect(polygonArea(valid.value)).toBeCloseTo(375, 6);
    expect(valid.value.coordinates).toHaveLength(2);

    // Round-trip through EPSG:4326 preserves hole
    const geo = metricToGeoPolygon(valid.value);
    const backToMetric = geoToMetricPolygon(geo);
    expect(backToMetric.coordinates).toHaveLength(2);
    expect(polygonArea(backToMetric)).toBeCloseTo(375, 3);
  });

  it('TEST G — Coordinate round-trip: [100.5610, 13.7380] within 0.01m', () => {
    const input = geoPoint(100.561, 13.738);
    const metric = geoToMetricPoint(input);
    // Bangkok UTM 47N: easting ~668km, northing ~1519km
    expect(metric[0]).toBeGreaterThan(600000);
    expect(metric[1]).toBeGreaterThan(1500000);

    const recovered = metricToGeoPoint(metric);
    const recoveredMetric = geoToMetricPoint(recovered);
    const drift = Math.hypot(
      recoveredMetric[0] - metric[0],
      recoveredMetric[1] - metric[1],
    );
    expect(drift).toBeLessThan(COORDINATE_TOLERANCE_M);
    expect(recovered[0]).toBeCloseTo(100.561, 6);
    expect(recovered[1]).toBeCloseTo(13.738, 6);
  });

  describe('TEST H — Additional robustness', () => {
    it('handles consecutive duplicate coordinates and reversed winding', () => {
      const cwWithDupes = poly([
        [0, 0],
        [0, 0],
        [0, 10],
        [10, 10],
        [10, 10],
        [10, 0],
        [0, 0],
      ]);
      const res = validateMetricPolygon(cwWithDupes);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(polygonArea(res.value)).toBeCloseTo(100, 6);
    });

    it('rejects empty coordinates and NaN/Infinity', () => {
      const empty = validateMetricPolygon({ type: 'Polygon', coordinates: [] });
      expect(empty.ok).toBe(false);
      if (!empty.ok) expect(empty.error.code).toBe('EMPTY_INPUT');

      const nanPoly = poly([
        [0, 0],
        [Number.NaN, 0],
        [10, 10],
        [0, 0],
      ]);
      const nanRes = validateMetricPolygon(nanPoly);
      expect(nanRes.ok).toBe(false);
      if (!nanRes.ok) expect(nanRes.error.code).toBe('NON_FINITE_COORDINATE');
    });

    it('rejects collinear / zero-area polygons', () => {
      const collinear = poly([
        [0, 0],
        [5, 0],
        [10, 0],
        [0, 0],
      ]);
      const res = validateMetricPolygon(collinear);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(['ZERO_AREA', 'SELF_INTERSECTION']).toContain(res.error.code);
    });

    it('rejects invalid hole outside outer shell', () => {
      const outer: MetricRing = [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ].map(([x, y]) => metricPoint(x!, y!));
      const outsideHole: MetricRing = [
        [20, 20],
        [25, 20],
        [25, 25],
        [20, 25],
        [20, 20],
      ].map(([x, y]) => metricPoint(x!, y!));

      const res = validateMetricPolygon({
        type: 'Polygon',
        coordinates: [outer, outsideHole],
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_HOLE');
    });

    it('handles disjoint intersection, touching boundaries, difference, and point-to-segment distance', () => {
      const a = poly([
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ]);
      const disjoint = poly([
        [20, 0],
        [30, 0],
        [30, 10],
        [20, 10],
        [20, 0],
      ]);
      const touching = poly([
        [10, 0],
        [20, 0],
        [20, 10],
        [10, 10],
        [10, 0],
      ]);

      const interDisjoint = polygonIntersection(a, disjoint);
      expect(interDisjoint.ok).toBe(true);
      if (interDisjoint.ok) expect(isEmptyGeometry(interDisjoint.value)).toBe(true);

      const interTouch = polygonIntersection(a, touching);
      expect(interTouch.ok).toBe(true);
      if (interTouch.ok) expect(isEmptyGeometry(interTouch.value)).toBe(true);

      const diff = polygonDifference(a, disjoint);
      expect(diff.ok).toBe(true);
      if (diff.ok && diff.value) expect(polygonArea(diff.value)).toBeCloseTo(100, 6);

      expect(
        pointToSegmentDistance(
          metricPoint(5, 3),
          metricPoint(0, 0),
          metricPoint(10, 0),
        ),
      ).toBeCloseTo(3, 6);

      const mpRes = validateMetricMultiPolygon({
        type: 'MultiPolygon',
        coordinates: [a.coordinates, disjoint.coordinates],
      });
      expect(mpRes.ok).toBe(true);
    });
  });
});
