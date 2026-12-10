import { isValidNonNegative, isValidPositive } from './planning';
import { REGULATORY_SOURCES } from './sources';
import type { RegulatoryEvaluationInput, RuleResult, RuleStatus } from './types';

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

  return { roadSetbackM, conservativeHeight16mAt2m };
}

function minimumCheck(actual: number | null | undefined, minimum: number): RuleStatus {
  return !isValidNonNegative(actual) ? 'UNKNOWN' : actual >= minimum ? 'PASS' : 'FAIL';
}

function condition(value: boolean | undefined): RuleStatus {
  return value === undefined ? 'UNKNOWN' : value ? 'PASS' : 'FAIL';
}

function necessaryConditions(...checks: RuleStatus[]): RuleStatus {
  if (checks.includes('FAIL')) return 'FAIL';
  return checks.includes('UNKNOWN') ? 'UNKNOWN' : 'PASS';
}

export function evaluateFrontageObligation(input: RegulatoryEvaluationInput): RuleResult {
  const { storeys, proposedHeightM, externalPerimeterM, frontageLengthM, frontageDistanceM, ordinaryFrontage, legalAdjacency } = input;
  const validStoreys = isValidPositive(storeys) && Number.isInteger(storeys);
  const inScope = validStoreys && storeys <= 3;
  const exempt = inScope && input.buildingType === 'condominium';
  const applicable = !exempt && inScope && isValidPositive(proposedHeightM) && input.buildingType === 'office';
  const adjacency = legalAdjacency === 'unknown'
    ? 'UNKNOWN'
    : legalAdjacency === 'assumed-not-adjoining' ? 'FAIL' : 'PASS';
  const validPerimeter = isValidPositive(externalPerimeterM);
  const pathA = necessaryConditions(
    adjacency,
    validPerimeter && isValidNonNegative(frontageLengthM)
      ? condition(frontageLengthM > externalPerimeterM / 8) : 'UNKNOWN',
    isValidNonNegative(frontageDistanceM) ? condition(frontageDistanceM <= 20) : 'UNKNOWN',
  );
  const pathB = necessaryConditions(
    minimumCheck(ordinaryFrontage?.frontSpaceWidthM, 6),
    validPerimeter ? minimumCheck(ordinaryFrontage?.continuousLengthM, externalPerimeterM / 6) : 'UNKNOWN',
    minimumCheck(ordinaryFrontage?.internalRoadWidthM, 6),
    condition(ordinaryFrontage?.connectsToPublicWay),
    ordinaryFrontage?.underBuilding === false ? 'PASS'
      : ordinaryFrontage?.underBuilding === true ? minimumCheck(ordinaryFrontage.headroomM, 5) : 'UNKNOWN',
  );
  const status = exempt ? 'NOT_APPLICABLE' : !applicable ? 'UNKNOWN'
    : pathA === 'PASS' || pathB === 'PASS' ? 'PASS'
      : pathA === 'FAIL' && pathB === 'FAIL' ? 'FAIL' : 'UNKNOWN';
  return {
    ruleId: 'BMA_FRONTAGE_52_53',
    label: 'BMA Frontage and Public-Way Access',
    status,
    applicable: !exempt,
    requiredValue: 'Establish either Clause 53 exemption or Clause 52(6) ordinary compliance',
    actualValue: exempt ? 'Pure residential condominium of up to three storeys' : 'Clause 53: ' + pathA + ' · Clause 52(6): ' + pathB,
    unit: '',
    formula: 'Clause 53: public-way adjacency, face > P/8 and distance ≤20 m. Clause 52(6): front space ≥6 m wide, continuous length ≥P/6 (including connected qualifying side space), internal road ≥6 m to a public way and headroom ≥5 m where it passes under the building.',
    sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
    clause: 'Clauses 52(6) and 53',
    assumptions: ['Building use: ' + input.buildingType, 'Public-way adjacency: ' + legalAdjacency],
    missingInfo: status !== 'UNKNOWN' ? [] : [
      ...(!applicable ? ['Supported storeys, height and legal building-use classification'] : []),
      ...(pathA === 'UNKNOWN' ? ['Clause 53 public-way adjacency and qualifying building face length and distance'] : []),
      ...(pathB === 'UNKNOWN' ? ['Clause 52(6) qualifying continuous front space, internal access and underpass evidence'] : []),
    ],
    provenance: legalAdjacency,
  };
}

export function evaluateStatutorySetbacks(input: RegulatoryEvaluationInput): RuleResult[] {
  const { buildingType, storeys, proposedHeightM, roadWidthM, proposedFrontSetbackM, legalAdjacency } = input;
  const office = buildingType === 'office';
  const hasStoreys = isValidPositive(storeys) && Number.isInteger(storeys);
  const hasHeight = isValidPositive(proposedHeightM);
  const nationalQualifying = office || (hasStoreys && storeys > 2) || (hasHeight && proposedHeightM > 8)
    ? true : hasStoreys && hasHeight ? false : undefined;
  const bmaSizeException = (hasStoreys && storeys <= 2) || (hasHeight && proposedHeightM <= 8)
    ? true : hasStoreys && hasHeight ? false : undefined;
  const bmaAreaException = input.bmaResidentialAreaExceptionEstablished;
  const bmaQualifying = office || bmaSizeException === false || bmaAreaException === false
    ? true : bmaSizeException === true && bmaAreaException === true ? false : undefined;
  const adjoining = legalAdjacency === 'assumed-adjoining' || legalAdjacency === 'user-reported-confirmed';
  const hasWidth = isValidPositive(roadWidthM) && input.roadWidthProvenance !== 'unknown';
  const modeledSymmetricAdjoiningRoad = adjoining && input.symmetricAdjoiningRoadModeled === true;
  const modeledBoundaryOffset = modeledSymmetricAdjoiningRoad ? proposedFrontSetbackM : undefined;
  const boundaryOffset = input.roadBoundaryDistanceM ?? modeledBoundaryOffset;

  return [nationalQualifying, bmaQualifying].map((qualifying, i) => {
    const usesCentreline = hasWidth && roadWidthM < (qualifying ? 10 : 6);
    const required = !hasWidth || qualifying === undefined ? null
      : usesCentreline ? (qualifying ? 6 : 3)
        : qualifying ? computeQualifyingRoadSetback(roadWidthM) : null;
    const exempt = qualifying === false && hasWidth && roadWidthM >= 6;
    const derivedCentreline = usesCentreline && input.roadCentrelineDistanceM == null &&
      modeledSymmetricAdjoiningRoad && isValidNonNegative(boundaryOffset)
      ? boundaryOffset + roadWidthM / 2 : undefined;
    const actual = usesCentreline ? input.roadCentrelineDistanceM ?? derivedCentreline : boundaryOffset;
    const usesModeledBoundary = input.roadBoundaryDistanceM == null &&
      isValidNonNegative(modeledBoundaryOffset) && (!usesCentreline || derivedCentreline !== undefined);
    const status = exempt ? 'NOT_APPLICABLE' : required === null ? 'UNKNOWN' : minimumCheck(actual, required - 1e-5);

    return {
      ruleId: i === 0 ? 'MR55_ROAD_SETBACK' : 'BMA_ROAD_SETBACK',
      label: i === 0 ? 'National Road Setback' : 'Bangkok Road Setback',
      status,
      applicable: !exempt,
      requiredValue: required,
      actualValue: isValidNonNegative(actual) ? actual : null,
      unit: 'm',
      formula: usesCentreline ? 'Measured from legal road centreline'
        : 'Boundary distances start at the legal road boundary. Narrow-road centreline distances require separate evidence.',
      sourceInstrument: REGULATORY_SOURCES[i === 0 ? 'mr55' : 'bmaOrdinance2544']!.instrument,
      clause: i === 0 ? 'Clause 41' : 'Clause 50',
      assumptions: [
        ...(derivedCentreline !== undefined ? ['Modeled symmetric right-of-way adjoining the plot'] : []),
        ...(usesModeledBoundary ? ['Modeled plot frontage treated as the legal road boundary'] : []),
      ],
      missingInfo: status !== 'UNKNOWN' ? [] : [
        ...(!hasWidth ? ['Legal right-of-way width'] : []),
        ...(qualifying === undefined ? [i === 0 ? 'Building storeys and height' : 'Bangkok residential storey, height and area exception evidence'] : []),
        ...(required !== null && !isValidNonNegative(actual) ? [usesCentreline ? 'Distance to legal road centreline' : 'Distance to legal road boundary'] : []),
      ],
      provenance: input.roadWidthProvenance + ' / ' + legalAdjacency,
    };
  });
}
