import {
  geoPoint,
  geoToMetricPolygon,
  polygonArea,
  polygonPerimeter,
  validateMetricPolygon,
  type GeoPolygon,
} from '../geometry';
import { ASOK_DEMO_PLOT } from '../data/demoSite';
import { detectFrontageCandidates } from './frontage';
import type {
  BuildingType,
  InteractionMode,
  LegalAdjacency,
  LogicalRoadGroup,
  RoadWidthProvenance,
  SiteScenarioState,
  ZoningStatus,
} from './types';

const CONTEXT_BBOX = {
  west: 100.5594,
  south: 13.7364,
  east: 100.5626,
  north: 13.7396,
};

function isWithinContextBbox(plot: GeoJSON.Polygon): boolean {
  const ring = plot.coordinates[0] ?? [];
  return ring.every(
    ([lon, lat]) =>
      lon !== undefined &&
      lat !== undefined &&
      lon >= CONTEXT_BBOX.west &&
      lon <= CONTEXT_BBOX.east &&
      lat >= CONTEXT_BBOX.south &&
      lat <= CONTEXT_BBOX.north,
  );
}

function toGeoPolygon(plot: GeoJSON.Polygon): GeoPolygon {
  return {
    type: 'Polygon',
    coordinates: plot.coordinates.map((ring) =>
      ring.map(([lon, lat]) => geoPoint(lon!, lat!)),
    ),
  };
}

export type ScenarioAction =
  | { type: 'SET_MODE'; mode: InteractionMode }
  | { type: 'COMMIT_PLOT'; plot: GeoJSON.Polygon; isDemo?: boolean }
  | { type: 'DELETE_PLOT' }
  | { type: 'SELECT_ROAD'; logicalId: string | null }
  | { type: 'SET_BUILDING_TYPE'; buildingType: BuildingType }
  | {
      type: 'SET_ROAD_WIDTH';
      rawValue: string;
      provenance?: RoadWidthProvenance;
    }
  | { type: 'CLEAR_ROAD_WIDTH' }
  | { type: 'SET_LEGAL_ADJACENCY'; legalAdjacency: LegalAdjacency }
  | { type: 'SET_ASSUMED_ZONE'; zoneCode: string | null }
  | { type: 'RESET_SITE' };

function evaluatePlot(
  plot: GeoJSON.Polygon,
  isDemo: boolean,
  roadGroups: readonly LogicalRoadGroup[],
  prevSelectedRoadId: string | null,
): Pick<
  SiteScenarioState,
  | 'plot'
  | 'metricPlot'
  | 'validation'
  | 'isDemoPlot'
  | 'zoningStatus'
  | 'roadCandidates'
  | 'selectedRoadId'
  | 'roadSelectionClearedByEdit'
  | 'roadWidthRangeM'
> {
  const metricRaw = geoToMetricPolygon(toGeoPolygon(plot));
  const validRes = validateMetricPolygon(metricRaw);

  if (!validRes.ok) {
    return {
      plot,
      metricPlot: null,
      validation: {
        isValid: false,
        error: validRes.error,
        areaM2: null,
        perimeterM: null,
        vertexCount: Math.max(0, (plot.coordinates[0]?.length ?? 1) - 1),
      },
      isDemoPlot: isDemo,
      zoningStatus: isDemo
        ? 'demo-scenario-p5-3'
        : isWithinContextBbox(plot)
          ? 'unresolved-in-context'
          : 'outside-context',
      roadCandidates: [],
      selectedRoadId: null,
      roadSelectionClearedByEdit: prevSelectedRoadId !== null,
      roadWidthRangeM: null,
    };
  }

  const metricPlot = validRes.value;
  const areaM2 = polygonArea(metricPlot);
  const perimeterM = polygonPerimeter(metricPlot);
  const vertexCount = Math.max(0, (metricPlot.coordinates[0]?.length ?? 1) - 1);
  const candidates = detectFrontageCandidates(metricPlot, roadGroups);

  const stillValid =
    prevSelectedRoadId !== null &&
    candidates.some((c) => c.logicalId === prevSelectedRoadId);

  const selectedRoadId = stillValid
    ? prevSelectedRoadId
    : isDemo
      ? (candidates[0]?.logicalId ?? null)
      : null;

  const selectedCandidate = candidates.find(
    (c) => c.logicalId === selectedRoadId,
  );

  const zoningStatus: ZoningStatus = isDemo
    ? 'demo-scenario-p5-3'
    : isWithinContextBbox(plot)
      ? 'unresolved-in-context'
      : 'outside-context';

  return {
    plot,
    metricPlot,
    validation: {
      isValid: true,
      error: null,
      areaM2,
      perimeterM,
      vertexCount,
    },
    isDemoPlot: isDemo,
    zoningStatus,
    roadCandidates: candidates,
    selectedRoadId,
    roadSelectionClearedByEdit:
      prevSelectedRoadId !== null && !stillValid && !isDemo,
    roadWidthRangeM: selectedCandidate?.legalWidthRangeM ?? null,
  };
}

export function createInitialScenario(
  roadGroups: readonly LogicalRoadGroup[],
): SiteScenarioState {
  const demoPlot: GeoJSON.Polygon = {
    type: 'Polygon',
    coordinates: ASOK_DEMO_PLOT.geometry.coordinates.map((r) =>
      r.map(([lon, lat]) => [lon, lat]),
    ),
  };
  const base = evaluatePlot(demoPlot, true, roadGroups, null);

  return {
    ...base,
    assumedZoneCode: null,
    mode: 'view',
    buildingType: 'office',
    roadWidthInput: '',
    roadWidthM: null,
    roadWidthProvenance: base.roadWidthRangeM ? 'statutory-range' : 'unknown',
    roadWidthError: null,
    roadWidthWarning: null,
    legalAdjacency: 'assumed-adjoining',
  };
}

export function createScenarioReducer(
  roadGroups: readonly LogicalRoadGroup[],
) {
  return function siteScenarioReducer(
    state: SiteScenarioState,
    action: ScenarioAction,
  ): SiteScenarioState {
    switch (action.type) {
      case 'SET_MODE':
        return { ...state, mode: action.mode };

      case 'COMMIT_PLOT': {
        const evaluated = evaluatePlot(
          action.plot,
          Boolean(action.isDemo),
          roadGroups,
          state.selectedRoadId,
        );
        const keepRoad = evaluated.selectedRoadId !== null && evaluated.selectedRoadId === state.selectedRoadId;
        return {
          ...state,
          ...evaluated,
          assumedZoneCode: action.isDemo ? null : state.assumedZoneCode,
          roadWidthInput: keepRoad ? state.roadWidthInput : '',
          roadWidthM: keepRoad ? state.roadWidthM : null,
          roadWidthProvenance: keepRoad
            ? state.roadWidthProvenance
            : evaluated.roadWidthRangeM
              ? 'statutory-range'
              : 'unknown',
          roadWidthError: keepRoad ? state.roadWidthError : null,
          roadWidthWarning: keepRoad ? state.roadWidthWarning : null,
          legalAdjacency: action.isDemo
            ? 'assumed-adjoining'
            : keepRoad
              ? state.legalAdjacency
              : 'unknown',
        };
      }

      case 'DELETE_PLOT':
        return {
          ...state,
          plot: null,
          metricPlot: null,
          validation: {
            isValid: false,
            error: null,
            areaM2: null,
            perimeterM: null,
            vertexCount: 0,
          },
          isDemoPlot: false,
          zoningStatus: 'no-plot',
          assumedZoneCode: null,
          roadCandidates: [],
          selectedRoadId: null,
          roadSelectionClearedByEdit: false,
          roadWidthInput: '',
          roadWidthM: null,
          roadWidthRangeM: null,
          roadWidthProvenance: 'unknown',
          roadWidthError: null,
          roadWidthWarning: null,
          legalAdjacency: 'unknown',
        };

      case 'SELECT_ROAD': {
        if (!action.logicalId) {
          return {
            ...state,
            selectedRoadId: null,
            roadSelectionClearedByEdit: false,
            roadWidthInput: '',
            roadWidthM: null,
            roadWidthRangeM: null,
            roadWidthProvenance: 'unknown',
            roadWidthError: null,
            roadWidthWarning: null,
            legalAdjacency: 'unknown',
          };
        }
        const cand = state.roadCandidates.find(
          (c) => c.logicalId === action.logicalId,
        );
        const range = cand?.legalWidthRangeM ?? null;
        const switched = action.logicalId !== state.selectedRoadId;
        return {
          ...state,
          selectedRoadId: action.logicalId,
          roadSelectionClearedByEdit: false,
          roadWidthInput: switched ? '' : state.roadWidthInput,
          roadWidthM: switched ? null : state.roadWidthM,
          roadWidthRangeM: range,
          roadWidthError: null,
          roadWidthWarning: null,
          roadWidthProvenance:
            !switched && state.roadWidthM !== null
              ? state.roadWidthProvenance
              : range
                ? 'statutory-range'
                : 'unknown',
          legalAdjacency: switched ? 'unknown' : state.legalAdjacency,
        };
      }

      case 'SET_BUILDING_TYPE':
        return { ...state, buildingType: action.buildingType };

      case 'SET_ROAD_WIDTH': {
        const trimmed = action.rawValue.trim();
        if (!trimmed) {
          return {
            ...state,
            roadWidthInput: action.rawValue,
            roadWidthM: null,
            roadWidthProvenance: state.roadWidthRangeM
              ? 'statutory-range'
              : 'unknown',
            roadWidthError: null,
            roadWidthWarning: null,
          };
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 200) {
          return {
            ...state,
            roadWidthInput: action.rawValue,
            roadWidthM: null,
            roadWidthError:
              'Enter a finite positive road width in metres (0 < width <= 200).',
            roadWidthWarning: null,
          };
        }
        let warning: string | null = null;
        if (
          state.roadWidthRangeM &&
          (parsed < state.roadWidthRangeM[0] || parsed > state.roadWidthRangeM[1])
        ) {
          warning = `Entered width (${parsed} m) falls outside documented planning range (${state.roadWidthRangeM[0]}–${state.roadWidthRangeM[1]} m).`;
        }
        return {
          ...state,
          roadWidthInput: action.rawValue,
          roadWidthM: parsed,
          roadWidthProvenance: action.provenance ?? 'scenario',
          roadWidthError: null,
          roadWidthWarning: warning,
        };
      }

      case 'CLEAR_ROAD_WIDTH':
        return {
          ...state,
          roadWidthInput: '',
          roadWidthM: null,
          roadWidthProvenance: state.roadWidthRangeM
            ? 'statutory-range'
            : 'unknown',
          roadWidthError: null,
          roadWidthWarning: null,
        };

      case 'SET_LEGAL_ADJACENCY':
        return { ...state, legalAdjacency: action.legalAdjacency };

      case 'SET_ASSUMED_ZONE':
        return { ...state, assumedZoneCode: action.zoneCode };

      case 'RESET_SITE':
        return createInitialScenario(roadGroups);
    }
  };
}
