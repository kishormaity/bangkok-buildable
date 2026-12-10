import { REGULATORY_SOURCES } from './sources';
import type { RuleResult, ZoningProfile } from './types';

export function isValidPositive(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

export function isValidNonNegative(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

export interface PlanningBudgetResult {
  readonly maximumZoningGFA: number | null;
  readonly actualGFA: number | null;
  readonly actualFAR: number | null;
  readonly requiredZoningOpenSpace: number | null;
  readonly requiredPermeablePlanting: number | null;
  readonly rules: readonly RuleResult[];
}

export function evaluatePlanningBudget(
  plotAreaM2: number | null,
  floorAreasM2: readonly number[] | null | undefined,
  uncoveredGroundM2: number | null | undefined,
  permeablePlantingM2: number | null | undefined,
  profile: ZoningProfile | null,
  zoneProvenance: string,
): PlanningBudgetResult {
  const validArea = isValidPositive(plotAreaM2);
  const maximumZoningGFA = validArea && profile ? profile.maxFAR * plotAreaM2 : null;

  let actualGFA: number | null = null;
  if (floorAreasM2 && floorAreasM2.length > 0) {
    const allValid = floorAreasM2.every((a) => isValidNonNegative(a));
    if (allValid) {
      const sum = floorAreasM2.reduce((total, area) => total + area, 0);
      actualGFA = Number.isFinite(sum) ? sum : null;
    }
  }

  const actualFAR =
    validArea && actualGFA !== null ? actualGFA / plotAreaM2 : null;
  const requiredZoningOpenSpace =
    profile && actualGFA !== null ? profile.minOSR * actualGFA : null;
  const requiredPermeablePlanting =
    profile && requiredZoningOpenSpace !== null
      ? profile.plantingFractionOfOSR * requiredZoningOpenSpace
      : null;

  const rules: RuleResult[] = [];

  // 1. FAR rule
  const farMissing: string[] = [];
  if (!validArea) farMissing.push('Valid positive plot area');
  if (!profile) farMissing.push('Supported zoning profile');
  if (actualGFA === null) farMissing.push('Proposed floor areas (GFA)');

  rules.push({
    ruleId: 'PLAN_FAR',
    label: 'Maximum Floor Area Ratio (FAR)',
    status:
      !validArea || !profile || actualFAR === null
        ? 'UNKNOWN'
        : actualFAR <= profile.maxFAR
          ? 'PASS'
          : 'FAIL',
    applicable: true,
    requiredValue: profile ? profile.maxFAR : null,
    actualValue: actualFAR,
    unit: 'ratio',
    formula: 'G / A <= 10 (maximumZoningGFA = 10 * A)',
    sourceInstrument: REGULATORY_SOURCES.bangkokPlan2556!.instrument,
    clause: 'Clauses 4 and 22',
    assumptions: [`Zone provenance: ${zoneProvenance}`],
    missingInfo: farMissing,
    provenance: zoneProvenance,
  });

  // 2. Zoning OSR rule
  const osrMissing: string[] = [];
  if (!profile) osrMissing.push('Supported zoning profile');
  if (requiredZoningOpenSpace === null) osrMissing.push('Proposed GFA');
  if (!isValidNonNegative(uncoveredGroundM2)) {
    osrMissing.push('Zoning open-space eligibility and area within geometric uncovered ground');
  }

  rules.push({
    ruleId: 'PLAN_OSR',
    label: 'Minimum Zoning Open Space Ratio (OSR)',
    status:
      Number.isNaN(uncoveredGroundM2) ? 'FAIL' :
      requiredZoningOpenSpace === null || !isValidNonNegative(uncoveredGroundM2)
        ? 'UNKNOWN'
        : uncoveredGroundM2 >= requiredZoningOpenSpace
          ? 'PASS'
          : 'FAIL',
    applicable: true,
    requiredValue: requiredZoningOpenSpace,
    actualValue: isValidNonNegative(uncoveredGroundM2) ? uncoveredGroundM2 : null,
    unit: 'm²',
    formula: 'U >= 0.03 * G',
    sourceInstrument: REGULATORY_SOURCES.bangkokPlan2556!.instrument,
    clause: 'Clauses 4 and 22',
    assumptions: ['OSR = 3% of regulated GFA'],
    missingInfo: osrMissing,
    provenance: zoneProvenance,
  });

  // 3. Permeable planting rule (0.50 * requiredZoningOpenSpace = 0.015 * G)
  const plantMissing: string[] = [];
  if (requiredPermeablePlanting === null) plantMissing.push('Proposed GFA');
  if (!isValidNonNegative(permeablePlantingM2)) {
    plantMissing.push('Eligible permeable planting ground, including paving, parking, overhang and underground conditions');
  }

  rules.push({
    ruleId: 'PLAN_PLANTING',
    label: 'Minimum Permeable Planting Area',
    status:
      Number.isNaN(permeablePlantingM2) ? 'FAIL' :
      requiredPermeablePlanting === null ||
      !isValidNonNegative(permeablePlantingM2)
        ? 'UNKNOWN'
        : permeablePlantingM2 >= requiredPermeablePlanting
          ? 'PASS'
          : 'FAIL',
    applicable: true,
    requiredValue: requiredPermeablePlanting,
    actualValue: isValidNonNegative(permeablePlantingM2)
      ? permeablePlantingM2
      : null,
    unit: 'm²',
    formula: 'P >= 0.50 * requiredZoningOpenSpace (0.015 * G)',
    sourceInstrument: REGULATORY_SOURCES.bmaPlantingExample!.instrument,
    clause: 'Page 81',
    assumptions: ['50% of required zoning OSR must be permeable planting'],
    missingInfo: plantMissing,
    provenance: zoneProvenance,
  });

  return {
    maximumZoningGFA,
    actualGFA,
    actualFAR,
    requiredZoningOpenSpace,
    requiredPermeablePlanting,
    rules,
  };
}
