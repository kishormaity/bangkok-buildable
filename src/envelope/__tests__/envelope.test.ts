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
} from '../index';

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
      frontageEdgeIndex: 2,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
      hasAssumptions: true,
    });
    expect(res.status).toBe('ASSUMPTION_REQUIRED');
    expect(res.plotAreaM2).toBeCloseTo(787.68, 1);
    expect(res.buildableAreaM2).toBeGreaterThan(400);
    expect(res.componentCount).toBe(1);
    expect(res.floors).toHaveLength(3);
  });
});
