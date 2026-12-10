import type { BuildingType, LegalAdjacency, RoadWidthProvenance } from '../scenario/types';

export type RuleStatus = 'PASS' | 'FAIL' | 'UNKNOWN' | 'NOT_APPLICABLE';

export interface SourceReference {
  readonly id: string;
  readonly instrument: string;
  readonly clauses: string;
  readonly url: string;
}

export interface RuleResult {
  readonly ruleId: string;
  readonly label: string;
  readonly status: RuleStatus;
  readonly applicable: boolean;
  readonly requiredValue: number | string | null;
  readonly actualValue: number | string | null;
  readonly unit: string;
  readonly formula: string;
  readonly sourceInstrument: string;
  readonly clause: string;
  readonly assumptions: readonly string[];
  readonly missingInfo: readonly string[];
  readonly provenance: string;
}

export interface ZoningProfile {
  readonly zoneCode: string;
  readonly zoneName: string;
  readonly maxFAR: number;
  readonly minOSR: number;
  readonly plantingFractionOfOSR: number;
  readonly productLimits: {
    readonly maxStoreys: number;
    readonly maxHeightM: number;
    readonly maxGfaM2: number;
  };
}

export interface RegulatoryEvaluationInput {
  readonly plotAreaM2: number | null;
  readonly zoneCode: string | null;
  readonly zoneProvenance: 'demo-scenario' | 'user-assumed' | 'unresolved';
  readonly buildingType: BuildingType;
  readonly roadWidthM: number | null;
  readonly roadWidthRangeM: readonly [number, number] | null;
  readonly roadWidthProvenance: RoadWidthProvenance;
  readonly legalAdjacency: LegalAdjacency;
  // Optional proposed design inputs (null/undefined when awaiting design)
  readonly floorAreasM2?: readonly number[] | null;
  readonly uncoveredGroundM2?: number | null;
  readonly permeablePlantingM2?: number | null;
  readonly storeys?: number | null;
  readonly proposedHeightM?: number | null;
  readonly roofDeckAreaM2?: number | null;
  readonly regulatedParkingAreaM2?: number | null;
  readonly workingRoomAreaM2?: number | null;
  readonly unitAreasM2?: readonly number[] | null;
  readonly frontageLengthM?: number | null;
  readonly externalPerimeterM?: number | null;
  readonly frontageDistanceM?: number | null;
  readonly proposedFrontSetbackM?: number | null;
  readonly proposedParkingSpaces?: number | null;
  readonly parkingAccess?: Partial<Omit<import('./parkingAndFire').ParkingClause90Input, 'proposedParkingSpaces'>>;
  readonly ordinaryFrontage?: {
    readonly frontSpaceWidthM?: number;
    readonly continuousLengthM?: number;
    readonly internalRoadWidthM?: number;
    readonly connectsToPublicWay?: boolean;
    readonly underBuilding?: boolean;
    readonly headroomM?: number;
  };
  readonly qualifyingZoningOpenSpaceM2?: number;
  readonly qualifyingBmaOpenSpaceM2?: number;
  readonly qualifyingNationalOpenSpaceM2?: number;
  readonly eligiblePlantingGroundM2?: number;
  readonly plantingOverlapsParking?: boolean;
  readonly roadBoundaryDistanceM?: number;
  readonly roadCentrelineDistanceM?: number;
  readonly symmetricAdjoiningRoadModeled?: boolean;
  readonly bmaResidentialAreaExceptionEstablished?: boolean;
  readonly fireEscapeProvided?: boolean | null;
}

export interface RegulatoryEvaluationReport {
  readonly overallStatus: RuleStatus;
  readonly profile: ZoningProfile | null;
  readonly zoneProvenance: 'demo-scenario' | 'user-assumed' | 'unresolved';
  readonly planningBudget: {
    readonly maximumZoningGFA: number | null;
    readonly actualGFA: number | null;
    readonly actualFAR: number | null;
    readonly requiredZoningOpenSpace: number | null;
    readonly requiredPermeablePlanting: number | null;
  };
  readonly openSpaceBudget: {
    readonly requiredBmaOpenSpace: number | null;
    readonly requiredNationalOpenSpace: number | null;
    readonly governingOpenSpaceMinimum: number | null;
  };
  readonly roadSetbackM: number | null;
  readonly conservativeHeight16mAt2m: number | null;
  readonly rules: readonly RuleResult[];
  readonly missingInformation: readonly string[];
}
