import { describe, expect, it } from 'vitest';
import {
  COORDINATE_TOLERANCE_M,
  extractMultiPolygonComponents,
  geoPoint,
  geoToMetricPoint,
  geoToMetricPolygon,
  halfPlaneClip,
  inwardMitredSetback,
  isEmptyGeometry,
  metricPoint,
  metricToGeoPoint,
  metricToGeoPolygon,
  minDistanceToSegment,
  pointToLineDistance,
  pointToSegmentDistance,
  polygonArea,
  polygonContains,
  polygonDifference,
  polygonIntersection,
  polygonPerimeter,
  polygonSymmetricDifference,
  polygonUnion,
  validateMetricMultiPolygon,
  validateMetricPolygon,
  type GeoPolygon,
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
      expect(polygonArea(comp)).toBeCloseTo(36, 6);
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

  it('TEST G — Projection control: [100.5610, 13.7380] matches pyproj within 0.01m', () => {
    const input = geoPoint(100.561, 13.738);
    const metric = geoToMetricPoint(input);
    expect(Math.abs(metric[0] - 668781.483879)).toBeLessThan(COORDINATE_TOLERANCE_M);
    expect(Math.abs(metric[1] - 1519296.834463)).toBeLessThan(COORDINATE_TOLERANCE_M);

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

  it('TEST H — Approved demo geometry: EPSG:32647 area ~787.68 m²', () => {
    const demoGeo: GeoPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          geoPoint(100.56174632, 13.73800301),
          geoPoint(100.56204189, 13.73795486),
          geoPoint(100.56207884, 13.73817157),
          geoPoint(100.56178326, 13.73821972),
          geoPoint(100.56174632, 13.73800301),
        ],
      ],
    };
    const metric = geoToMetricPolygon(demoGeo);
    const valid = validateMetricPolygon(metric);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(Math.abs(polygonArea(valid.value) - 787.68)).toBeLessThan(0.1);
  });

  it('TEST I — Half-plane clipping on 40x50 rectangle', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const ref = metricPoint(0, 0);
    const normal = metricPoint(0, 1);

    const clip5 = halfPlaneClip(rect, ref, normal, 5);
    expect(clip5.ok).toBe(true);
    if (clip5.ok && clip5.value) expect(polygonArea(clip5.value)).toBeCloseTo(1800, 2);

    const clip20 = halfPlaneClip(rect, ref, normal, 20);
    expect(clip20.ok).toBe(true);
    if (clip20.ok && clip20.value) expect(polygonArea(clip20.value)).toBeCloseTo(1200, 2);

    const clip50 = halfPlaneClip(rect, ref, normal, 50);
    expect(clip50.ok).toBe(true);
    if (clip50.ok) expect(isEmptyGeometry(clip50.value)).toBe(true);

    // Diagonal half-plane clipping: x + y >= 10 on 10x10 square -> 50 m²
    const sq10 = poly([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ]);
    const diagClip = halfPlaneClip(
      sq10,
      metricPoint(10, 0),
      metricPoint(1, 1),
      0,
    );
    expect(diagClip.ok).toBe(true);
    if (diagClip.ok && diagClip.value) {
      expect(polygonArea(diagClip.value)).toBeCloseTo(50, 2);
    }

    // Polygon clipping with a hole: 20x20 outer, 5x5 hole, retain x >= 4 -> 320 - 25 = 295 m²
    const outer20: MetricRing = [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
      [0, 0],
    ].map(([x, y]) => metricPoint(x!, y!));
    const hole5: MetricRing = [
      [5, 5],
      [5, 10],
      [10, 10],
      [10, 5],
      [5, 5],
    ].map(([x, y]) => metricPoint(x!, y!));
    const withHole: MetricPolygon = { type: 'Polygon', coordinates: [outer20, hole5] };
    const holeClip = halfPlaneClip(
      withHole,
      metricPoint(0, 0),
      metricPoint(1, 0),
      4,
    );
    expect(holeClip.ok).toBe(true);
    if (holeClip.ok && holeClip.value) {
      expect(polygonArea(holeClip.value)).toBeCloseTo(295, 2);
    }
  });

  it('TEST J — Intersection, Union, Difference, Symmetric Difference', () => {
    const a = poly([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ]);
    const b = poly([
      [5, 0],
      [15, 0],
      [15, 10],
      [5, 10],
      [5, 0],
    ]);
    expect(polygonArea(a)).toBeCloseTo(100, 6);
    expect(polygonArea(b)).toBeCloseTo(100, 6);

    const inter = polygonIntersection(a, b);
    expect(inter.ok).toBe(true);
    if (inter.ok && inter.value) expect(polygonArea(inter.value)).toBeCloseTo(50, 6);

    const uni = polygonUnion(a, b);
    expect(uni.ok).toBe(true);
    if (uni.ok && uni.value) expect(polygonArea(uni.value)).toBeCloseTo(150, 6);

    const diff = polygonDifference(a, b);
    expect(diff.ok).toBe(true);
    if (diff.ok && diff.value) expect(polygonArea(diff.value)).toBeCloseTo(50, 6);

    const sym = polygonSymmetricDifference(a, b);
    expect(sym.ok).toBe(true);
    if (sym.ok && sym.value) expect(polygonArea(sym.value)).toBeCloseTo(100, 6);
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

      // Zero-length reference line for halfPlaneClip
      const badClip = halfPlaneClip(a, metricPoint(0, 0), metricPoint(0, 0), 2);
      expect(badClip.ok).toBe(false);
      if (!badClip.ok) expect(badClip.error.code).toBe('INVALID_PARAMETER');

      // pointToLineDistance & minDistanceToSegment
      expect(
        pointToLineDistance(metricPoint(20, 4), metricPoint(0, 0), metricPoint(10, 0)),
      ).toBeCloseTo(4, 6);
      expect(
        minDistanceToSegment(a, metricPoint(15, 0), metricPoint(15, 10)),
      ).toBeCloseTo(5, 6);

      // Realistic UTM translation & repeated computation without mutation
      const utmRect = poly([
        [668780, 1519290],
        [668820, 1519290],
        [668820, 1519340],
        [668780, 1519340],
        [668780, 1519290],
      ]);
      expect(polygonArea(utmRect)).toBeCloseTo(2000, 2);
      const geoRound = metricToGeoPolygon(utmRect);
      const backUtm = geoToMetricPolygon(geoRound);
      expect(polygonArea(backUtm)).toBeCloseTo(2000, 1);
    });
  });
});
