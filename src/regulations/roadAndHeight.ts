import type { LegalAdjacency, RoadWidthProvenance } from '../scenario/types';
import { isValidNonNegative, isValidPositive } from './planning';
import { REGULATORY_SOURCES } from './sources';
import type { RuleResult } from './types';

export function computeGeneralRoadSetback(roadWidthM: number): number {
  if (roadWidthM < 6) {
    return Math.max(0, 3 - roadWidthM / 2);
  }
  return 0;
}

export function computeQualifyingRoadSetback(roadWidthM: number): number {
  if (roadWidthM < 10) {
    return Math.max(0, 6 - roadWidthM / 2);
  }
  if (roadWidthM <= 20) {
    return 0.1 * roadWidthM;
  }
  return 2;
}

export function maximumHeightAtPoint(
  roadWidthM: number,
  inwardDistanceM: number,
): number {
  return 2 * (roadWidthM + inwardDistanceM);
}

export function minimumInwardDistanceForHeight(
  roadWidthM: number,
  heightM: number,
): number {
  return Math.max(0, heightM / 2 - roadWidthM);
}

export interface RoadAndHeightResult {
  readonly roadSetbackM: number | null;
  readonly conservativeHeight16mAt2m: number | null;
  readonly rules: readonly RuleResult[];
}

export function evaluateClause53Frontage(
  frontageLengthM: number,
  externalPerimeterM: number,
  frontageDistanceM: number,
): boolean {
  return frontageLengthM > externalPerimeterM / 8 && frontageDistanceM <= 20;
}

export function evaluateRoadAndHeight(
  roadWidthM: number | null,
  roadWidthRangeM: readonly [number, number] | null,
  roadWidthProvenance: RoadWidthProvenance,
  legalAdjacency: LegalAdjacency,
  frontageLengthM?: number | null,
  externalPerimeterM?: number | null,
  frontageDistanceM?: number | null,
  proposedFrontSetbackM?: number | null,
): RoadAndHeightResult {
  let roadSetbackM: number | null = null;
  let conservativeHeight16mAt2m: number | null = null;
  const isAsokRange =
    roadWidthRangeM !== null &&
    roadWidthRangeM[0] === 16 &&
    roadWidthRangeM[1] === 29.99;

  if (isValidPositive(roadWidthM)) {
    roadSetbackM = computeQualifyingRoadSetback(roadWidthM);
    conservativeHeight16mAt2m = maximumHeightAtPoint(roadWidthM, roadSetbackM);
  } else if (isAsokRange) {
    // Explicit conservative modeling policy for Asok 16.00–29.99 m range
    roadSetbackM = 2;
    conservativeHeight16mAt2m = maximumHeightAtPoint(16, 2);
  }

  const adjacencyConfirmed =
    legalAdjacency === 'assumed-adjoining' ||
    legalAdjacency === 'user-reported-confirmed';

  const hasProposedSetback = isValidNonNegative(proposedFrontSetbackM);
  const setbackStatus =
    roadSetbackM === null || !adjacencyConfirmed || !hasProposedSetback
      ? 'UNKNOWN'
      : proposedFrontSetbackM >= roadSetbackM - 1e-5
        ? 'PASS'
        : 'FAIL';

  const rules: RuleResult[] = [
    {
      ruleId: 'ROAD_SETBACK',
      label: 'Road-Dependent Front Setback',
      status: setbackStatus,
      applicable: true,
      requiredValue: roadSetbackM,
      actualValue: hasProposedSetback ? proposedFrontSetbackM : null,
      unit: 'm',
      formula:
        'W<10: max(0, 6-W/2); 10<=W<=20: 0.1*W; W>20: 2 (qualifying building)',
      sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
      clause: 'Clause 41',
      assumptions: isAsokRange && !isValidPositive(roadWidthM)
        ? ['Conservative 2 m setback for 16.00–29.99 m planning range']
        : [`Road width provenance: ${roadWidthProvenance}`],
      missingInfo: [
        ...(roadSetbackM === null ? ['Legal road width (W)'] : []),
        ...(!adjacencyConfirmed ? ['Legal public-road adjacency'] : []),
      ],
      provenance: roadWidthProvenance,
    },
  ];

  // Clause 53 frontage check
  const hasFrontageInputs =
    isValidNonNegative(frontageLengthM) &&
    isValidPositive(externalPerimeterM) &&
    isValidNonNegative(frontageDistanceM);

  const clause53Pass =
    hasFrontageInputs &&
    frontageLengthM > externalPerimeterM / 8 &&
    frontageDistanceM <= 20;

  rules.push({
    ruleId: 'BMA_CLAUSE_53_FRONTAGE',
    label: 'BMA Clause 53 Frontage Length & Distance',
    status: !hasFrontageInputs ? 'UNKNOWN' : clause53Pass ? 'PASS' : 'FAIL',
    applicable: true,
    requiredValue: isValidPositive(externalPerimeterM)
      ? `>${(externalPerimeterM / 8).toFixed(2)} m & <=20 m`
      : null,
    actualValue: hasFrontageInputs
      ? `${frontageLengthM} m @ ${frontageDistanceM} m`
      : null,
    unit: 'm',
    formula: 'frontageLength > externalPerimeter / 8 AND frontageDistance <= 20',
    sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
    clause: 'Clause 53',
    assumptions: [],
    missingInfo: hasFrontageInputs
      ? []
      : ['Building facade frontage length, perimeter, and distance'],
    provenance: 'building-geometry',
  });

  return {
    roadSetbackM,
    conservativeHeight16mAt2m,
    rules,
  };
}
