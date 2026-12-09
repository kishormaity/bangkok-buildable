import type {
  GeometryError,
  MetricGeometry,
  MetricPoint,
  MetricPolygon,
} from '../geometry';
import type { BuildingType } from '../scenario/types';

export type EnvelopeStatus =
  | 'READY'
  | 'ASSUMPTION_REQUIRED'
  | 'INVALID_PLOT'
  | 'MISSING_FRONTAGE'
  | 'INFEASIBLE'
  | 'UNSUPPORTED'
  | 'GEOMETRY_ERROR';

export interface FrontageFrame {
  readonly edgeIndex: number;
  readonly start: MetricPoint;
  readonly end: MetricPoint;
  readonly lengthM: number;
  readonly unitTangent: MetricPoint;
  readonly unitInwardNormal: MetricPoint;
  readonly signedInwardDistance: (pt: MetricPoint) => number;
}

export interface FloorEnvelope {
  readonly floorNumber: number;
  readonly baseM: number;
  readonly topM: number;
  readonly geometry: MetricGeometry | null;
  readonly areaM2: number;
  readonly componentAreasM2: readonly number[];
}

export interface EnvelopeInput {
  readonly metricPlot: MetricPolygon | null;
  readonly isPlotValid: boolean;
  readonly frontageEdgeIndex: number | null;
  readonly frontSetbackM: number | null;
  readonly privateSetbackM: number;
  readonly heightModelWidthM: number | null;
  readonly buildingType: BuildingType;
  readonly floorHeightM?: number;
  readonly maxFloors?: number;
  readonly hasAssumptions?: boolean;
}

export interface EnvelopeResult {
  readonly status: EnvelopeStatus;
  readonly isUsableForDesignGeneration: boolean;
  readonly evidenceStatus: 'VERIFIED' | 'ASSUMED' | 'UNKNOWN';
  readonly plotAreaM2: number | null;
  readonly frontageFrame: FrontageFrame | null;
  readonly frontSetbackM: number | null;
  readonly privateSetbackM: number;
  readonly heightModelWidthM: number | null;
  readonly buildableFootprint: MetricGeometry | null;
  readonly buildableAreaM2: number;
  readonly excludedAreaM2: number | null;
  readonly coverageRatio: number;
  readonly setbackExclusion: MetricGeometry | null;
  readonly floors: readonly FloorEnvelope[];
  readonly componentCount: number;
  readonly componentAreasM2: readonly number[];
  readonly geometricFloorAreaPotentialM2: number;
  readonly warnings: readonly string[];
  readonly missingInfo: readonly string[];
  readonly error: GeometryError | null;
}
