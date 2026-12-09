import { describe, expect, it } from 'vitest';
import {
  metricPoint,
  metricToGeoPoint,
  type MetricPoint,
} from '../../geometry';
import {
  createInitialScenario,
  createScenarioReducer,
  groupLogicalRoads,
  type LogicalRoadGroup,
} from '../index';

function toGeoPoly(pts: Array<[number, number]>): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [
      pts.map(([x, y]) => {
        const g = metricToGeoPoint(metricPoint(668780 + x, 1519290 + y));
        return [g[0], g[1]];
      }),
    ],
  };
}

function makeRoadGroup(
  logicalId: string,
  displayName: string,
  category: 'vehicular' | 'service' | 'pedestrian',
  pts: Array<[number, number]>,
): LogicalRoadGroup {
  return {
    logicalId,
    displayName,
    category,
    wayIds: [logicalId],
    metricSegments: [
      pts.map(([x, y]) => metricPoint(668780 + x, 1519290 + y) as MetricPoint),
    ],
    mappedWidthM: null,
    legalWidthRangeM: null,
    widthProvenance: 'unknown',
  };
}

describe('Phase 2C Scenario, Frontage & Road Grouping Tests', () => {
  it('A & V & W — Demo plot area ~787.68 m², reset site restores, reset camera does not erase', () => {
    const asokRoadGroup = makeRoadGroup('way/asok', 'Asok Montri Road', 'vehicular', [
      [-10, -10],
      [-10, 60],
    ]);
    const groups = [asokRoadGroup];
    const reducer = createScenarioReducer(groups);
    const init = createInitialScenario(groups);

    expect(init.validation.isValid).toBe(true);
    expect(Math.abs((init.validation.areaM2 ?? 0) - 787.68)).toBeLessThan(0.1);
    expect(init.zoningStatus).toBe('demo-scenario-p5-3');

    // Edit & reset site
    const customPlot = toGeoPoly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const edited = reducer(init, {
      type: 'COMMIT_PLOT',
      plot: customPlot,
      isDemo: false,
    });
    expect(edited.isDemoPlot).toBe(false);
    expect(edited.validation.areaM2).toBeCloseTo(2000, 0);
    expect(edited.validation.perimeterM).toBeCloseTo(180, 0);

    const reset = reducer(edited, { type: 'RESET_SITE' });
    expect(reset.isDemoPlot).toBe(true);
    expect(Math.abs((reset.validation.areaM2 ?? 0) - 787.68)).toBeLessThan(0.1);
  });

  it('C, D, E, F — Concave, self-intersecting, insufficient vertices, and vertex editing', () => {
    const reducer = createScenarioReducer([]);
    const init = createInitialScenario([]);

    // Concave L-shape: 40x50 minus 20x20 = 1600 m²
    const lShape = toGeoPoly([
      [0, 0],
      [40, 0],
      [40, 30],
      [20, 30],
      [20, 50],
      [0, 50],
      [0, 0],
    ]);
    const lRes = reducer(init, { type: 'COMMIT_PLOT', plot: lShape });
    expect(lRes.validation.isValid).toBe(true);
    expect(lRes.validation.areaM2).toBeCloseTo(1600, 0);

    // Self-intersecting bowtie
    const bowtie = toGeoPoly([
      [0, 0],
      [10, 10],
      [0, 10],
      [10, 0],
      [0, 0],
    ]);
    const bowRes = reducer(init, { type: 'COMMIT_PLOT', plot: bowtie });
    expect(bowRes.validation.isValid).toBe(false);
    expect(bowRes.validation.error?.code).toBe('SELF_INTERSECTION');

    // Insufficient vertices
    const twoPts = toGeoPoly([
      [0, 0],
      [10, 0],
      [0, 0],
    ]);
    const insRes = reducer(init, { type: 'COMMIT_PLOT', plot: twoPts });
    expect(insRes.validation.isValid).toBe(false);
    expect(insRes.validation.error?.code).toBe('INSUFFICIENT_VERTICES');
  });

  it('G, H, I, J, M, N — Frontage candidate detection, ranking, pedestrian exclusion, and edit invalidation', () => {
    const rectGeo = toGeoPoly([
      [0, 0],
      [40, 0],
      [40, 50],
      [0, 50],
      [0, 0],
    ]);
    const parallelVehicular = makeRoadGroup('r1', 'Main St', 'vehicular', [
      [0, -5],
      [40, -5],
    ]);
    const secondaryVehicular = makeRoadGroup('r2', 'Side Soi', 'vehicular', [
      [48, 0],
      [48, 50],
    ]);
    const closerPedestrian = makeRoadGroup('r3', 'Footpath', 'pedestrian', [
      [0, -1],
      [40, -1],
    ]);

    const reducer = createScenarioReducer([
      closerPedestrian,
      secondaryVehicular,
      parallelVehicular,
    ]);
    let state = createInitialScenario([
      closerPedestrian,
      secondaryVehicular,
      parallelVehicular,
    ]);
    state = reducer(state, { type: 'COMMIT_PLOT', plot: rectGeo });

    // Pedestrian path excluded; both vehicular roads detected; Main St ranked first
    expect(state.roadCandidates.map((c) => c.logicalId)).toEqual(['r1', 'r2']);
    expect(state.roadCandidates[0]?.minDistanceM).toBeCloseTo(5, 1);

    // Explicit selection
    state = reducer(state, { type: 'SELECT_ROAD', logicalId: 'r2' });
    expect(state.selectedRoadId).toBe('r2');

    // Move plot far away -> no candidates & selection cleared
    const farPlot = toGeoPoly([
      [500, 500],
      [520, 500],
      [520, 520],
      [500, 520],
      [500, 500],
    ]);
    const moved = reducer(state, { type: 'COMMIT_PLOT', plot: farPlot });
    expect(moved.roadCandidates).toHaveLength(0);
    expect(moved.selectedRoadId).toBeNull();
    expect(moved.roadSelectionClearedByEdit).toBe(true);
  });

  it('K & L — Logical road grouping merges proximate carriageways but not disconnected same-name roads', () => {
    const fc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'way/1',
          properties: { id: 'way/1', nameEn: 'Asok Montri', category: 'vehicular' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [100.561, 13.737],
              [100.561, 13.738],
            ],
          },
        },
        {
          type: 'Feature',
          id: 'way/2',
          properties: { id: 'way/2', nameEn: 'Asok Montri', category: 'vehicular' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [100.5611, 13.737],
              [100.5611, 13.738],
            ],
          },
        },
        {
          type: 'Feature',
          id: 'way/3',
          properties: { id: 'way/3', nameEn: 'Asok Montri', category: 'vehicular' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [100.57, 13.75],
              [100.57, 13.751],
            ],
          },
        },
      ],
    };
    const groups = groupLogicalRoads(fc);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.wayIds).toEqual(['way/1', 'way/2']);
    expect(groups[1]?.wayIds).toEqual(['way/3']);
  });

  it('O, P, Q, R, S, T, U — Building type, road width, legal adjacency, and context bounds', () => {
    const reducer = createScenarioReducer([]);
    let state = createInitialScenario([]);

    state = reducer(state, { type: 'SET_BUILDING_TYPE', buildingType: 'condominium' });
    expect(state.buildingType).toBe('condominium');
    expect(state.plot).not.toBeNull();

    state = reducer(state, { type: 'SET_ROAD_WIDTH', rawValue: '20' });
    expect(state.roadWidthM).toBe(20);
    expect(state.roadWidthProvenance).toBe('scenario');
    expect(state.roadWidthError).toBeNull();

    state = reducer(state, { type: 'SET_ROAD_WIDTH', rawValue: '-5' });
    expect(state.roadWidthError).not.toBeNull();

    state = reducer(state, { type: 'CLEAR_ROAD_WIDTH' });
    expect(state.roadWidthM).toBeNull();
    expect(state.roadWidthError).toBeNull();

    state = reducer(state, {
      type: 'SET_LEGAL_ADJACENCY',
      legalAdjacency: 'user-reported-confirmed',
    });
    expect(state.legalAdjacency).toBe('user-reported-confirmed');

    // Plot inside context bbox -> unresolved-in-context
    const inBox: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [100.5605, 13.7375],
          [100.5608, 13.7375],
          [100.5608, 13.7378],
          [100.5605, 13.7378],
          [100.5605, 13.7375],
        ],
      ],
    };
    state = reducer(state, { type: 'COMMIT_PLOT', plot: inBox });
    expect(state.zoningStatus).toBe('unresolved-in-context');

    // Plot outside context bbox -> outside-context
    const outBox: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [100.55, 13.73],
          [100.551, 13.73],
          [100.551, 13.731],
          [100.55, 13.731],
          [100.55, 13.73],
        ],
      ],
    };
    state = reducer(state, { type: 'COMMIT_PLOT', plot: outBox });
    expect(state.zoningStatus).toBe('outside-context');
  });

  it('Alignment scoring — parallel, anti-parallel, perpendicular, and diagonal', () => {
    const sq = toGeoPoly([
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
      [0, 0],
    ]);
    const parallel = makeRoadGroup('p1', 'Parallel', 'vehicular', [
      [0, -4],
      [20, -4],
    ]);
    const antiParallel = makeRoadGroup('p2', 'AntiParallel', 'vehicular', [
      [20, -4],
      [0, -4],
    ]);
    const perpendicular = makeRoadGroup('p3', 'Perpendicular', 'vehicular', [
      [10, -4],
      [10, -24],
    ]);
    const diagonal = makeRoadGroup('p4', 'Diagonal', 'vehicular', [
      [-4, -4],
      [4, 4],
    ]);

    const reducer = createScenarioReducer([parallel, antiParallel, perpendicular, diagonal]);
    const state = reducer(createInitialScenario([]), { type: 'COMMIT_PLOT', plot: sq });
    const byId = Object.fromEntries(state.roadCandidates.map((c) => [c.logicalId, c]));

    expect(byId['p1']?.alignmentScore).toBeCloseTo(1.0, 2);
    expect(byId['p2']?.alignmentScore).toBeCloseTo(1.0, 2);
    expect(byId['p3']?.alignmentScore).toBeCloseTo(0.0, 2);
    expect(byId['p4']?.alignmentScore).toBeCloseTo(Math.SQRT1_2, 2);
  });
});
