import { describe, expect, it } from 'vitest';
import {
  geoPoint,
  geoToMetricPolygon,
  metricPoint,
  type GeoPolygon,
  type MetricPolygon,
} from '../../geometry';
import { ASOK_DEMO_PLOT } from '../../data/demoSite';
import { computeBuildableEnvelope } from '../../envelope';
import {
  evaluateDesignDiversity,
  generateDesignAlternatives,
  measureDesignCandidate,
  validateDesignCandidate,
  type DesignFloor,
} from '../index';

function poly(coords: Array<[number, number]>): MetricPolygon {
  return {
    type: 'Polygon',
    coordinates: [coords.map(([x, y]) => metricPoint(x, y))],
  };
}

describe('Phase 4 Parametric Building Generation & Validation', () => {
  it('A — Approved Asok demonstration generates 2 distinct valid designs (<= 1000 m², <= 10.5 m)', () => {
    const ring = ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [];
    const geoPoly: GeoPolygon = {
      type: 'Polygon',
      coordinates: [ring.map(([lon, lat]) => geoPoint(lon, lat))],
    };
    const metric = geoToMetricPolygon(geoPoly);
    const env = computeBuildableEnvelope({
      metricPlot: metric,
      isPlotValid: true,
      frontageEdgeIndex: 3,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
      hasAssumptions: true,
    });

    const res = generateDesignAlternatives({
      metricPlot: metric,
      envelope: env,
      buildingType: 'office',
      zoneCode: 'พ.5-3',
      zoneProvenance: 'demo-scenario',
      roadWidthM: null,
      roadWidthRangeM: [16, 29.99],
      roadWidthProvenance: 'statutory-range',
      legalAdjacency: 'assumed-adjoining',
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      frontageFrame: env.frontageFrame,
    });

    expect(res.status).toBe('READY');
    expect(res.alternatives).toHaveLength(2);
    expect(res.diversity?.isDiverse).toBe(true);

    for (const alt of res.alternatives) {
      expect(alt.metrics.totalGfaM2).toBeLessThanOrEqual(1000.01);
      expect(alt.metrics.heightM).toBeLessThanOrEqual(10.5);
      expect(alt.regulatoryReport.overallStatus).toBe('UNKNOWN'); // parking/planting unverified
    }
  });

  it('B & C — Broad-block (600 m²) & Stepped (750 m²) arithmetic fixtures', () => {
    const plot = poly([
      [0, 0],
      [40, 0],
      [40, 20],
      [0, 20],
      [0, 0],
    ]);
    const p300 = poly([
      [5, 3],
      [35, 3],
      [35, 13],
      [5, 13],
      [5, 3],
    ]);
    const p250 = poly([
      [7.5, 3],
      [32.5, 3],
      [32.5, 13],
      [7.5, 13],
      [7.5, 3],
    ]);
    const p200 = poly([
      [10, 3],
      [30, 3],
      [30, 13],
      [10, 13],
      [10, 3],
    ]);

    const broadFloors: DesignFloor[] = [
      { floorNumber: 1, baseM: 0, topM: 3.5, polygon: p300, areaM2: 300 },
      { floorNumber: 2, baseM: 3.5, topM: 7.0, polygon: p300, areaM2: 300 },
    ];
    const mBroad = measureDesignCandidate(plot, null, broadFloors);
    expect(mBroad.totalGfaM2).toBeCloseTo(600, 2);
    expect(mBroad.farUsed).toBeCloseTo(0.75, 4);
    expect(mBroad.coveredGroundM2).toBeCloseTo(300, 2);
    expect(mBroad.uncoveredGroundM2).toBeCloseTo(500, 2);

    const steppedFloors: DesignFloor[] = [
      { floorNumber: 1, baseM: 0, topM: 3.5, polygon: p300, areaM2: 300 },
      { floorNumber: 2, baseM: 3.5, topM: 7.0, polygon: p250, areaM2: 250 },
      { floorNumber: 3, baseM: 7.0, topM: 10.5, polygon: p200, areaM2: 200 },
    ];
    const mStep = measureDesignCandidate(plot, null, steppedFloors);
    expect(mStep.totalGfaM2).toBeCloseTo(750, 2);
    expect(mStep.farUsed).toBeCloseTo(0.9375, 4);
    expect(mStep.largestFloorAreaM2).toBeCloseTo(300, 2);
    expect(mStep.uncoveredGroundM2).toBeCloseTo(500, 2);
  });

  it('D & E — Independent validator rejects invalid designs & identical diversity', () => {
    const plot = poly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const env = computeBuildableEnvelope({
      metricPlot: plot,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'office',
    });

    // GFA 1000.01 -> rejected
    const bigPlate = poly([
      [5, 5],
      [30, 5],
      [30, 25.0004],
      [5, 25.0004],
      [5, 5],
    ]);
    const bigFloors: DesignFloor[] = [
      { floorNumber: 1, baseM: 0, topM: 3.5, polygon: bigPlate, areaM2: 500.01 },
      { floorNumber: 2, baseM: 3.5, topM: 7.0, polygon: bigPlate, areaM2: 500.01 },
    ];
    const vBig = validateDesignCandidate(plot, env, env.frontageFrame, bigFloors, 2, 3, 16);
    expect(vBig.valid).toBe(false);

    // Phase 4C adversarial floor sequence & elevation checks
    const validPlate = poly([
      [5, 5],
      [25, 5],
      [25, 20],
      [5, 20],
      [5, 5],
    ]);
    // [1, 3] discontinuous
    expect(
      validateDesignCandidate(
        plot,
        env,
        env.frontageFrame,
        [
          { floorNumber: 1, baseM: 0, topM: 3.5, polygon: validPlate, areaM2: 300 },
          { floorNumber: 3, baseM: 3.5, topM: 7.0, polygon: validPlate, areaM2: 300 },
        ],
        2,
        3,
        16,
      ).valid,
    ).toBe(false);
    // Negative base elevation
    expect(
      validateDesignCandidate(
        plot,
        env,
        env.frontageFrame,
        [{ floorNumber: 1, baseM: -1, topM: 3.5, polygon: validPlate, areaM2: 300 }],
        2,
        3,
        16,
      ).valid,
    ).toBe(false);

    // Diversity: identical polygons rejected
    const res = generateDesignAlternatives({
      metricPlot: plot,
      envelope: env,
      buildingType: 'office',
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed',
      roadWidthM: 16,
      roadWidthRangeM: null,
      roadWidthProvenance: 'scenario',
      legalAdjacency: 'assumed-adjoining',
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      frontageFrame: env.frontageFrame,
    });
    expect(res.alternatives).toHaveLength(2);
    const sameDiv = evaluateDesignDiversity(res.alternatives[0]!, res.alternatives[0]!);
    expect(sameDiv.isDiverse).toBe(false);
  });

  it('F, G, H — Concave L-shape, determinism, and unknown propagation', () => {
    const lShape = poly([
      [0, 0],
      [40, 0],
      [40, 30],
      [20, 30],
      [20, 50],
      [0, 50],
      [0, 0],
    ]);
    const env = computeBuildableEnvelope({
      metricPlot: lShape,
      isPlotValid: true,
      frontageEdgeIndex: 0,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      buildingType: 'condominium',
    });

    const input = {
      metricPlot: lShape,
      envelope: env,
      buildingType: 'condominium' as const,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed' as const,
      roadWidthM: 16,
      roadWidthRangeM: null,
      roadWidthProvenance: 'scenario' as const,
      legalAdjacency: 'assumed-adjoining' as const,
      frontSetbackM: 2,
      privateSetbackM: 3,
      heightModelWidthM: 16,
      frontageFrame: env.frontageFrame,
    };

    const r1 = generateDesignAlternatives(input);
    const r2 = generateDesignAlternatives(input);
    expect(r1.status).toBe('READY');
    expect(r1.alternatives[0]?.metrics.totalGfaM2).toBeCloseTo(
      r2.alternatives[0]?.metrics.totalGfaM2 ?? 0,
      6,
    );

    // Missing zone -> BLOCKED
    const blocked = generateDesignAlternatives({ ...input, zoneCode: null });
    expect(blocked.status).toBe('BLOCKED');
  });
});
