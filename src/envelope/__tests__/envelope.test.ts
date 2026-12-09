import { describe, expect, it } from 'vitest';
import {
  geoPoint,
  geoToMetricPolygon,
  metricPoint,
  polygonContains,
  type GeoPolygon,
  type MetricPolygon,
  type MetricRing,
} from '../../geometry';
import { ASOK_DEMO_PLOT } from '../../data/demoSite';
import {
  buildFrontageFrame,
  computeBuildableEnvelope,
  computeFloorEnvelopes,
  validateEnvelopeGeometry,
} from '../index';
import { pointToSegmentDistance } from '../../geometry';

function poly(coords: Array<[number, number]>): MetricPolygon {
  return {
    type: 'Polygon',
    coordinates: [coords.map(([x, y]) => metricPoint(x, y))],
  };
}

describe('Phase 3B Buildable Envelope Regression Fixtures (A–M)', () => {
  it('Fixture A — Rectangular asymmetric setback (40x50, front=2, private=3)', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: rect,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('READY');
    expect(res.plotAreaM2).toBeCloseTo(2000, 4);
    expect(res.buildableAreaM2).toBeCloseTo(1530, 1);
    expect(res.excludedAreaM2).toBeCloseTo(470, 1);
    expect(res.coverageRatio).toBeCloseTo(0.765, 3);
    expect(res.floors).toHaveLength(3);
    expect(res.geometricFloorAreaPotentialM2).toBeCloseTo(4590, 1);
  });

  it('Fixture B — Uniform setback comparison (all=3 -> 34x44 = 1496)', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: rect,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 3,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.buildableAreaM2).toBeCloseTo(1496, 1);
  });

  it('Fixture C & E — Narrow road (W=4, front=4, private=3 -> 34*43=1462) & height interaction', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: rect,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 4,
      privateSetbackM: 3,
      heightModelWidthM: 4,
      buildingType: 'office',
    });
    expect(res.buildableAreaM2).toBeCloseTo(1462, 1);
    // At h=10.5, W=4 -> reqDist=1.25 <= frontSetback=4, so all 3 floors retain 1462
    expect(res.floors[2]?.areaM2).toBeCloseTo(1462, 1);
  });

  it('Fixture D — Independent height clipping (W=4, unclipped 40x50)', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const frame = buildFrontageFrame(rect, 0)!;
    const floors = computeFloorEnvelopes(rect, frame, 4, 3.5, 3);
    expect(floors[0]?.areaM2).toBeCloseTo(2000, 1);
    expect(floors[1]?.areaM2).toBeCloseTo(2000, 1);
    expect(floors[2]?.areaM2).toBeCloseTo(1950, 1);
  });

  it('Fixture F — Infeasible 5x5 plot with 3m setbacks', () => {
    const tiny = poly([
      [0, 0],
      [5, 0],
      [5, 5],
      [0, 5],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: tiny,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 3,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('INFEASIBLE');
    expect(res.buildableAreaM2).toBe(0);
  });

  it('Fixture G — Concave L-shaped plot (1600 m², front=2, private=3)', () => {
    const lShape = poly([
      [0, 0],
      [40, 0],
      [40, 30],
      [20, 30],
      [20, 50],
      [0, 50],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: lShape,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('READY');
    expect(res.buildableAreaM2).toBeGreaterThan(1000);
    expect(polygonContains(lShape, res.buildableFootprint!)).toBe(true);
  });

  it('Fixture H — Disconnected narrow-neck geometry preserves 2 components', () => {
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
    const res = computeBuildableEnvelope({
      metricPlot: dumbbell,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 2,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('READY');
    expect(res.componentCount).toBe(2);
  });

  it('Fixture I — Polygon with interior hole excludes hole + clearance', () => {
    const outer: MetricRing = [
      [0, 0],
      [30, 0],
      [30, 30],
      [0, 30],
      [0, 0],
    ].map(([x, y]) => metricPoint(x!, y!));
    const hole: MetricRing = [
      [12, 12],
      [12, 18],
      [18, 18],
      [18, 12],
      [12, 12],
    ].map(([x, y]) => metricPoint(x!, y!));
    const withHole: MetricPolygon = { type: 'Polygon', coordinates: [outer, hole] };

    const res = computeBuildableEnvelope({
      metricPlot: withHole,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 2,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('READY');
    expect(polygonContains(withHole, res.buildableFootprint!)).toBe(true);
  });

  it('Fixture J & K — Orientation invariance & UTM translation invariance', () => {
    const rectCCW = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const rectCW = poly([
      [0, 0],
      [0, 50],
      [40, 50],
      [40, 0],
      [0, 0],
    ]);
    const rectUTM = poly([
      [668780, 1519290],
      [668820, 1519290],
      [668820, 1519340],
      [668780, 1519340],
      [668780, 1519290],
    ]);

    const r1 = computeBuildableEnvelope({
      metricPlot: rectCCW,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    const r2 = computeBuildableEnvelope({
      metricPlot: rectCW,
      isPlotValid: true,
      frontageEdgeIndex: 3,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    const r3 = computeBuildableEnvelope({
      metricPlot: rectUTM,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });

    expect(r1.buildableAreaM2).toBeCloseTo(r2.buildableAreaM2, 2);
    expect(r1.buildableAreaM2).toBeCloseTo(r3.buildableAreaM2, 2);
  });

  it('Fixture L — Missing inputs return structured statuses', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    expect(
      computeBuildableEnvelope({
        metricPlot: null,
        isPlotValid: false,
        frontageEdgeIndex: 0,
        frontSetbackM: 2,
        privateSetbackM: 3,
        heightModelWidthM: 16,
        buildingType: 'office',
      }).status,
    ).toBe('INVALID_PLOT');

    expect(
      computeBuildableEnvelope({
        metricPlot: rect,
        isPlotValid: true,
        frontageEdgeIndex: null,
        frontSetbackM: 2,
        privateSetbackM: 3,
        heightModelWidthM: 16,
        buildingType: 'office',
      }).status,
    ).toBe('MISSING_FRONTAGE');

    expect(
      computeBuildableEnvelope({
        metricPlot: rect,
        isPlotValid: true,
        frontageEdgeIndex: 0,
        frontSetbackM: null,
        privateSetbackM: 3,
        heightModelWidthM: null,
        buildingType: 'office',
      }).status,
    ).toBe('ASSUMPTION_REQUIRED');
  });

  it('Fixture M — Approved Asok demonstration plot', () => {
    const ring = ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [];
    const geoPoly: GeoPolygon = {
      type: 'Polygon',
      coordinates: [ring.map(([lon, lat]) => geoPoint(lon, lat))],
    };
    const metric = geoToMetricPolygon(geoPoly);
    const res = computeBuildableEnvelope({
      metricPlot: metric,
      isPlotValid: true,
      frontageEdgeIndex: 3,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
      hasAssumptions: true,
    });
    expect(res.status).toBe('ASSUMPTION_REQUIRED');
    expect(res.isUsableForDesignGeneration).toBe(true);
    expect(res.evidenceStatus).toBe('ASSUMED');
    expect(res.plotAreaM2).toBeCloseTo(787.6803, 2);
    expect(res.frontageFrame?.lengthM).toBeCloseTo(24.3056, 3);
    expect(res.buildableAreaM2).toBeCloseTo(501.7083, 1);
    expect(res.excludedAreaM2).toBeCloseTo(285.972, 1);
    expect(res.coverageRatio * 100).toBeCloseTo(63.6944, 1);
    expect(res.geometricFloorAreaPotentialM2).toBeCloseTo(1505.1248, 1);
    expect(res.componentCount).toBe(1);
    expect(res.floors).toHaveLength(3);
  });

  it('Concave L-shape minimum clearance >= 3.0 m & area <= ideal 1131.9314 m²', () => {
    const lShape = poly([
      [0, 0],
      [40, 0],
      [40, 30],
      [20, 30],
      [20, 50],
      [0, 50],
      [0, 0],
    ]);
    const res = computeBuildableEnvelope({
      metricPlot: lShape,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(res.status).toBe('READY');
    expect(res.buildableAreaM2).toBeLessThanOrEqual(1131.931417 + 0.01);
    expect(res.buildableAreaM2).toBeGreaterThan(1131.0);

    // Check minimum distance to concave-corner segments (20,30)->(40,30) and (20,30)->(20,50)
    const fp = res.buildableFootprint as MetricPolygon;
    let minD = Infinity;
    for (const pt of fp.coordinates[0] ?? []) {
      minD = Math.min(
        minD,
        pointToSegmentDistance(pt, metricPoint(40, 30), metricPoint(20, 30)),
        pointToSegmentDistance(pt, metricPoint(20, 30), metricPoint(20, 50)),
      );
    }
    expect(minD).toBeGreaterThanOrEqual(3.0 - 1e-5);
  });

  it('Independent validator rejects deliberate invalid candidates', () => {
    const rect = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const frame = buildFrontageFrame(rect, 0)!;

    // 1. Violates private setback by 0.01 m (x=2.99 instead of 3.0)
    const badSetback = poly([
      [2.99, 2],
      [37, 2],
      [37, 47],
      [2.99, 47],
      [2.99, 2],
    ]);
    expect(validateEnvelopeGeometry(rect, badSetback, [], frame, 2, 3, 16)).not.toBeNull();

    // 2. Crosses original boundary
    const outside = poly([
      [-1, 2],
      [37, 2],
      [37, 47],
      [-1, 47],
      [-1, 2],
    ]);
    expect(validateEnvelopeGeometry(rect, outside, [], frame, 2, 3, 16)).not.toBeNull();

    // 3. Upper floor extends beyond lower floor
    const validFp = poly([
      [3, 2],
      [37, 2],
      [37, 47],
      [3, 47],
      [3, 2],
    ]);
    const widerFloor2 = poly([
      [2, 2],
      [38, 2],
      [38, 47],
      [2, 47],
      [2, 2],
    ]);
    expect(
      validateEnvelopeGeometry(
        rect,
        validFp,
        [
          { floorNumber: 1, baseM: 0, topM: 3.5, geometry: validFp, areaM2: 1530, componentAreasM2: [1530] },
          { floorNumber: 2, baseM: 3.5, topM: 7, geometry: widerFloor2, areaM2: 1620, componentAreasM2: [1620] },
        ],
        frame,
        2,
        3,
        16,
      ),
    ).not.toBeNull();

    // 4. Floor violates road-height plane (W=4, h=10.5 -> reqDist=1.25, floor at y=1.0)
    const badHeightFloor = poly([
      [3, 1.0],
      [37, 1.0],
      [37, 47],
      [3, 47],
      [3, 1.0],
    ]);
    expect(
      validateEnvelopeGeometry(
        rect,
        rect,
        [{ floorNumber: 3, baseM: 7, topM: 10.5, geometry: badHeightFloor, areaM2: 1564, componentAreasM2: [1564] }],
        frame,
        0,
        0,
        4,
      ),
    ).not.toBeNull();

    // 5. Continuous hole clearance violation (2m < 3m required)
    const plotWithHole: MetricPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          metricPoint(0, 0),
          metricPoint(40, 0),
          metricPoint(40, 40),
          metricPoint(0, 40),
          metricPoint(0, 0),
        ],
        [
          metricPoint(10, 10),
          metricPoint(12, 10),
          metricPoint(12, 12),
          metricPoint(10, 12),
          metricPoint(10, 10),
        ],
      ],
    };
    const badHoleDist = poly([
      [4, 4],
      [36, 4],
      [36, 8],
      [4, 8],
      [4, 4],
    ]);
    expect(
      validateEnvelopeGeometry(plotWithHole, badHoleDist, [], null, 3, 3, 16),
    ).not.toBeNull();
  });

  it('32-gon, 64-gon, 128-gon, rotated 64-gon, and UTM-translated 64-gon', () => {
    const regPoly = (n: number, r = 30, rot = 0, ox = 0, oy = 0): MetricPolygon => {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const t = (2 * Math.PI * i) / n + rot;
        pts.push(metricPoint(ox + r * Math.cos(t), oy + r * Math.sin(t)));
      }
      pts.push(pts[0]!);
      return { type: 'Polygon', coordinates: [pts] };
    };

    const r32 = computeBuildableEnvelope({
      metricPlot: regPoly(32),
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(r32.status).toBe('READY');
    expect(Math.abs(r32.buildableAreaM2 - 2275.8604)).toBeLessThan(0.05);

    const r64 = computeBuildableEnvelope({
      metricPlot: regPoly(64),
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(r64.status).toBe('READY');
    expect(Math.abs(r64.buildableAreaM2 - 2286.296)).toBeLessThan(0.05);

    const r128 = computeBuildableEnvelope({
      metricPlot: regPoly(128),
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(r128.status).toBe('READY');
    expect(Math.abs(r128.buildableAreaM2 - 2289.192822)).toBeLessThan(0.05);

    const r64Rot = computeBuildableEnvelope({
      metricPlot: regPoly(64, 30, 0.37),
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(r64Rot.status).toBe('READY');
    expect(Math.abs(r64Rot.buildableAreaM2 - 2286.296)).toBeLessThan(0.2);

    const r64Utm = computeBuildableEnvelope({
      metricPlot: regPoly(64, 30, 0, 668780, 1519290),
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });
    expect(r64Utm.status).toBe('READY');
    expect(Math.abs(r64Utm.buildableAreaM2 - 2286.296)).toBeLessThan(0.05);
  });
});
