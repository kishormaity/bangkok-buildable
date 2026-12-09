import type { GeometryError, MetricPoint, MetricPolygon } from '../geometry';

export type BuildingType = 'office' | 'condominium';

export type InteractionMode = 'view' | 'draw' | 'edit';

export type RoadWidthProvenance =
  | 'unknown'
  | 'statutory-range'
  | 'scenario'
  | 'user-reported-survey';

export type LegalAdjacency =
  | 'unknown'
  | 'assumed-adjoining'
  | 'assumed-not-adjoining'
  | 'user-reported-confirmed';

export type ZoningStatus =
  | 'demo-scenario-p5-3'
  | 'unresolved-in-context'
  | 'outside-context'
  | 'no-plot';

export interface LogicalRoadGroup {
  readonly logicalId: string;
  readonly displayName: string;
  readonly category: 'vehicular' | 'service' | 'pedestrian' | 'other';
  readonly wayIds: readonly string[];
  readonly metricSegments: readonly (readonly MetricPoint[])[];
  readonly mappedWidthM: number | null;
  readonly legalWidthRangeM: readonly [number, number] | null;
  readonly widthProvenance: string;
}

export interface RoadCandidate {
  readonly logicalId: string;
  readonly displayName: string;
  readonly category: 'vehicular' | 'service';
  readonly minDistanceM: number;
  readonly closestEdgeIndex: number;
  readonly alignmentScore: number;
  readonly mappedWidthM: number | null;
  readonly legalWidthRangeM: readonly [number, number] | null;
  readonly widthProvenance: string;
  readonly reason: string;
}

export interface PlotValidationState {
  readonly isValid: boolean;
  readonly error: GeometryError | null;
  readonly areaM2: number | null;
  readonly perimeterM: number | null;
  readonly vertexCount: number;
}

export interface SiteScenarioState {
  readonly plot: GeoJSON.Polygon | null;
  readonly metricPlot: MetricPolygon | null;
  readonly validation: PlotValidationState;
  readonly isDemoPlot: boolean;
  readonly zoningStatus: ZoningStatus;
  readonly assumedZoneCode: string | null;
  readonly mode: InteractionMode;
  readonly buildingType: BuildingType;
  readonly roadCandidates: readonly RoadCandidate[];
  readonly selectedRoadId: string | null;
  readonly roadSelectionClearedByEdit: boolean;
  readonly roadWidthInput: string;
  readonly roadWidthM: number | null;
  readonly roadWidthRangeM: readonly [number, number] | null;
  readonly roadWidthProvenance: RoadWidthProvenance;
  readonly roadWidthError: string | null;
  readonly roadWidthWarning: string | null;
  readonly legalAdjacency: LegalAdjacency;
}
