import { evaluateBuildingControlOpenSpace } from './openSpace';
import { evaluateParking, evaluateFireEscape, evaluateParkingClause90, evaluateParkingLayout } from './parkingAndFire';
import { evaluatePlanningBudget, isValidPositive } from './planning';
import { evaluateRoadAndHeight, evaluateFrontageObligation, evaluateStatutorySetbacks } from './roadAndHeight';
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

  const geometricGround = input.uncoveredGroundM2;
  const groundCap = isValidPositive(input.plotAreaM2) ? input.plotAreaM2 : null;
  function boundedArea(value: number | null | undefined, cap: number | null | undefined) {
    if (value == null) return null;
    if (!Number.isFinite(value) || value < 0 || (cap != null && (!Number.isFinite(cap) || value > cap))) return NaN;
    return cap == null ? null : value;
  }
  const ground = boundedArea(geometricGround, groundCap);
  const eligiblePlanting = boundedArea(input.eligiblePlantingGroundM2, ground);
  const planting = input.permeablePlantingM2 != null && input.plantingOverlapsParking === true
    ? NaN
    : Number.isNaN(boundedArea(input.permeablePlantingM2, ground))
      ? NaN : boundedArea(input.permeablePlantingM2, eligiblePlanting);

  const planning = evaluatePlanningBudget(
    input.plotAreaM2,
    input.floorAreasM2,
    boundedArea(input.qualifyingZoningOpenSpaceM2, ground),
    planting,
    profile,
    input.zoneProvenance,
  );

  const largestFloor =
    input.floorAreasM2 && input.floorAreasM2.length > 0 && input.floorAreasM2.every(isValidPositive)
      ? Math.max(...input.floorAreasM2)
      : null;

  const openSpace = evaluateBuildingControlOpenSpace(
    input.buildingType,
    input.plotAreaM2,
    Number.isFinite(largestFloor) && largestFloor !== null && largestFloor > 0
      ? largestFloor
      : null,
    planning.requiredZoningOpenSpace,
    boundedArea(input.qualifyingBmaOpenSpaceM2, ground),
    boundedArea(input.qualifyingNationalOpenSpaceM2, ground),
  );

  const roadHeight = evaluateRoadAndHeight(
    input.roadWidthM,
    input.roadWidthRangeM,
  );

  const parkingRule = evaluateParking(
    input.buildingType,
    input.workingRoomAreaM2,
    input.regulatedParkingAreaM2,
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
    ...evaluateStatutorySetbacks(input),
    evaluateFrontageObligation(input),
    parkingRule,
    evaluateParkingLayout(input.proposedParkingSpaces),
    evaluateParkingClause90({
      proposedParkingSpaces: input.proposedParkingSpaces,
      isPublicRoad: input.parkingAccess?.isPublicRoad,
      accessRoadWidthM: input.parkingAccess?.accessRoadWidthM,
      continuousToWiderPublicWay: input.parkingAccess?.continuousToWiderPublicWay,
    }),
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
