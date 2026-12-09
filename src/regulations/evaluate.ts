import { evaluateBuildingControlOpenSpace } from './openSpace';
import { evaluateParking, evaluateFireEscape } from './parkingAndFire';
import { evaluatePlanningBudget, isValidPositive } from './planning';
import { evaluateRoadAndHeight } from './roadAndHeight';
import { P5_3_PROFILE } from './sources';
import type {
  RegulatoryEvaluationInput,
  RegulatoryEvaluationReport,
  RuleResult,
  RuleStatus,
} from './types';

export function aggregateRuleStatuses(rules: readonly RuleResult[]): RuleStatus {
  const applicable = rules.filter((r) => r.applicable && r.status !== 'NOT_APPLICABLE');
  if (applicable.length === 0) {
    return 'UNKNOWN';
  }
  if (applicable.some((r) => r.status === 'FAIL')) {
    return 'FAIL';
  }
  if (applicable.some((r) => r.status === 'UNKNOWN')) {
    return 'UNKNOWN';
  }
  return 'PASS';
}

export function evaluateRegulations(
  input: RegulatoryEvaluationInput,
): RegulatoryEvaluationReport {
  const profile = input.zoneCode === 'พ.5-3' ? P5_3_PROFILE : null;

  const planning = evaluatePlanningBudget(
    input.plotAreaM2,
    input.floorAreasM2,
    input.uncoveredGroundM2,
    input.permeablePlantingM2,
    profile,
    input.zoneProvenance,
  );

  const largestFloor =
    input.floorAreasM2 && input.floorAreasM2.length > 0
      ? Math.max(...input.floorAreasM2.filter((v) => isValidPositive(v)))
      : null;

  const openSpace = evaluateBuildingControlOpenSpace(
    input.buildingType,
    input.plotAreaM2,
    Number.isFinite(largestFloor) && largestFloor !== null && largestFloor > 0
      ? largestFloor
      : null,
    planning.requiredZoningOpenSpace,
    input.uncoveredGroundM2,
  );

  const roadHeight = evaluateRoadAndHeight(
    input.roadWidthM,
    input.roadWidthRangeM,
    input.roadWidthProvenance,
    input.legalAdjacency,
    input.frontageLengthM,
    input.externalPerimeterM,
    input.frontageDistanceM,
    input.proposedFrontSetbackM,
  );

  const parkingRule = evaluateParking(
    input.buildingType,
    input.workingRoomAreaM2,
    planning.actualGFA,
    input.unitAreasM2,
    input.proposedParkingSpaces,
  );

  const fireRule = evaluateFireEscape(
    input.storeys,
    input.roofDeckAreaM2,
    input.fireEscapeProvided,
  );

  const rules: RuleResult[] = [
    ...planning.rules,
    ...openSpace.rules,
    ...roadHeight.rules,
    parkingRule,
    fireRule,
  ];

  const missingSet = new Set<string>();
  for (const r of rules) {
    for (const m of r.missingInfo) {
      missingSet.add(m);
    }
  }

  return {
    overallStatus: aggregateRuleStatuses(rules),
    profile,
    zoneProvenance: input.zoneProvenance,
    planningBudget: {
      maximumZoningGFA: planning.maximumZoningGFA,
      actualGFA: planning.actualGFA,
      actualFAR: planning.actualFAR,
      requiredZoningOpenSpace: planning.requiredZoningOpenSpace,
      requiredPermeablePlanting: planning.requiredPermeablePlanting,
    },
    openSpaceBudget: {
      requiredBmaOpenSpace: openSpace.requiredBmaOpenSpace,
      requiredNationalOpenSpace: openSpace.requiredNationalOpenSpace,
      governingOpenSpaceMinimum: openSpace.governingOpenSpaceMinimum,
    },
    roadSetbackM: roadHeight.roadSetbackM,
    conservativeHeight16mAt2m: roadHeight.conservativeHeight16mAt2m,
    rules,
    missingInformation: [...missingSet],
  };
}
