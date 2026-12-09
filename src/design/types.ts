import type { MetricPolygon } from '../geometry';
import type { EnvelopeResult, FrontageFrame } from '../envelope';
import type { RegulatoryEvaluationReport, RuleResult, RuleStatus } from '../regulations';
import type { BuildingType, LegalAdjacency, RoadWidthProvenance } from '../scenario/types';

export type AssessmentCategory =
  | 'planning'
  | 'building-control'
  | 'geometry'
  | 'additional'
  | 'product-limits';

export interface AssessmentRule extends RuleResult {
  readonly category: AssessmentCategory;
}

export interface DesignAssessmentCounts {
  readonly pass: number;
  readonly fail: number;
  readonly unknown: number;
  readonly notApplicable: number;
  readonly total: number;
}

export interface DesignAssessment {
  readonly metrics: DesignMetrics;
  readonly rules: readonly AssessmentRule[];
  readonly modeledStatus: RuleStatus;
  readonly legalEvidenceStatus: 'ASSUMED' | 'UNKNOWN';
  readonly counts: DesignAssessmentCounts;
  readonly missingInformation: readonly string[];
}

export type DesignStrategyId = 'broad-block' | 'compact-stepped';

export interface DesignFloor {
  readonly floorNumber: number;
  readonly baseM: number;
  readonly topM: number;
  readonly polygon: MetricPolygon;
  readonly areaM2: number;
}

export interface DesignMetrics {
  readonly groundFootprintM2: number;
  readonly floorAreasM2: readonly number[];
  readonly totalGfaM2: number;
  readonly largestFloorAreaM2: number;
  readonly externalPerimeterM: number;
  readonly heightM: number;
  readonly storeys: number;
  readonly coveredGroundM2: number;
  readonly uncoveredGroundM2: number;
  readonly groundCoverageRatio: number;
  readonly farUsed: number;
  readonly minFrontClearanceM: number;
  readonly minPrivateClearanceM: number;
  readonly minHoleClearanceM: number | null;
}

export interface DesignAlternative {
  readonly id: string;
  readonly strategy: DesignStrategyId;
  readonly title: string;
  readonly buildingType: BuildingType;
  readonly floors: readonly DesignFloor[];
  readonly metrics: DesignMetrics;
  readonly regulatoryReport: RegulatoryEvaluationReport;
  readonly assessment: DesignAssessment;
  readonly explanation: string;
  readonly assumptions: readonly string[];
}

export interface DesignDiversityResult {
  readonly isDiverse: boolean;
  readonly groundDifferenceRatio: number;
  readonly storeyDifference: number;
  readonly heightDifferenceM: number;
  readonly reason: string;
}

export interface DesignGenerationInput {
  readonly metricPlot: MetricPolygon | null;
  readonly envelope: EnvelopeResult;
  readonly buildingType: BuildingType;
  readonly zoneCode: string | null;
  readonly zoneProvenance: 'demo-scenario' | 'user-assumed' | 'unresolved';
  readonly roadWidthM: number | null;
  readonly roadWidthRangeM: readonly [number, number] | null;
  readonly roadWidthProvenance: RoadWidthProvenance;
  readonly legalAdjacency: LegalAdjacency;
  readonly frontSetbackM: number | null;
  readonly privateSetbackM: number;
  readonly heightModelWidthM: number | null;
  readonly frontageFrame: FrontageFrame | null;
}

export interface DesignGenerationResult {
  readonly status: 'READY' | 'BLOCKED' | 'INFEASIBLE' | 'ERROR';
  readonly alternatives: readonly DesignAlternative[];
  readonly diversity: DesignDiversityResult | null;
  readonly missingInfo: readonly string[];
  readonly warnings: readonly string[];
}
