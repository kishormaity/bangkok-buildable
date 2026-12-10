import type { BuildingType } from '../scenario/types';
import { isValidNonNegative, isValidPositive } from './planning';
import { REGULATORY_SOURCES } from './sources';
import type { RuleResult } from './types';

export function evaluateParking(
  buildingType: BuildingType,
  workingRoomAreaM2: number | null | undefined,
  regulatedBuildingAreaM2: number | null | undefined,
  unitAreasM2: readonly number[] | null | undefined,
  proposedParkingSpaces?: number | null,
): RuleResult {
  if (buildingType === 'office') {
    if (!isValidNonNegative(workingRoomAreaM2)) {
      return {
        ruleId: 'PARKING_COUNT',
        label: 'Required Parking Spaces (Office)',
        status: 'UNKNOWN',
        applicable: true,
        requiredValue: null,
        actualValue: null,
        unit: 'spaces',
        formula: 'If workingRoomArea >= 300 m²: ceil(regulatedBuildingArea / 60)',
        sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
        clause: 'Clauses 83–85',
        assumptions: [],
        missingInfo: ['Working-room area (m²)'],
        provenance: 'building-design',
      };
    }

    if (workingRoomAreaM2 < 300) {
      return {
        ruleId: 'PARKING_COUNT',
        label: 'Required Parking Spaces (Office)',
        status: 'NOT_APPLICABLE',
        applicable: false,
        requiredValue: 0,
        actualValue: null,
        unit: 'spaces',
        formula: 'Working-room area < 300 m²: office trigger not applicable',
        sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
        clause: 'Clauses 83–85',
        assumptions: ['Working-room area below 300 m² threshold'],
        missingInfo: [],
        provenance: 'building-design',
      };
    }

    const req = isValidPositive(regulatedBuildingAreaM2)
      ? Math.ceil(regulatedBuildingAreaM2 / 60)
      : null;
    const hasProposed = isValidNonNegative(proposedParkingSpaces) && Number.isSafeInteger(proposedParkingSpaces);

    return {
      ruleId: 'PARKING_COUNT',
      label: 'Required Parking Spaces (Office)',
      status:
        req === null || !hasProposed
          ? 'UNKNOWN'
          : proposedParkingSpaces >= req
            ? 'PASS'
            : 'FAIL',
      applicable: true,
      requiredValue: req,
      actualValue: hasProposed ? proposedParkingSpaces : null,
      unit: 'spaces',
      formula: 'ceil(regulatedBuildingArea / 60)',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clauses 83–85',
      assumptions: ['Count calculation only; stall/aisle geometry separate'],
      missingInfo: req === null ? ['Regulated building area (m²)'] : [],
      provenance: 'building-design',
    };
  }

  // Residential condominium
  if (!unitAreasM2 || unitAreasM2.length === 0) {
    return {
      ruleId: 'PARKING_COUNT',
      label: 'Required Parking Spaces (Condominium)',
      status: 'UNKNOWN',
      applicable: true,
      requiredValue: null,
      actualValue: null,
      unit: 'spaces',
      formula: '1 space per unit when all units >= 60 m²',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clauses 83–85',
      assumptions: [],
      missingInfo: ['Condominium unit area schedule'],
      provenance: 'building-design',
    };
  }

  const allGe60 = unitAreasM2.every((u) => isValidPositive(u) && u >= 60);
  if (!allGe60) {
    return {
      ruleId: 'PARKING_COUNT',
      label: 'Required Parking Spaces (Condominium)',
      status: 'UNKNOWN',
      applicable: true,
      requiredValue: null,
      actualValue: null,
      unit: 'spaces',
      formula: 'Unit < 60 m² outside simplified supported scope',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clauses 83–85',
      assumptions: [],
      missingInfo: ['Mixed/small unit parking rule'],
      provenance: 'building-design',
    };
  }

  const hasProposed = isValidNonNegative(proposedParkingSpaces) && Number.isSafeInteger(proposedParkingSpaces);
  return {
    ruleId: 'PARKING_COUNT',
    label: 'Required Parking Spaces (Condominium)',
    status: !hasProposed
      ? 'UNKNOWN'
      : proposedParkingSpaces >= unitAreasM2.length
        ? 'PASS'
        : 'FAIL',
    applicable: true,
    requiredValue: unitAreasM2.length,
    actualValue: hasProposed ? proposedParkingSpaces : null,
    unit: 'spaces',
    formula: 'numberOfUnits (all units >= 60 m²)',
    sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
    clause: 'Clauses 83–85',
    assumptions: ['Count calculation only; stall/aisle geometry separate'],
    missingInfo: [],
    provenance: 'building-design',
  };
}

export function evaluateFireEscape(
  storeys: number | null | undefined,
  roofDeckAreaM2: number | null | undefined,
  fireEscapeProvided?: boolean | null,
): RuleResult {
  if (!isValidPositive(storeys)) {
    return {
      ruleId: 'MR55_CLAUSE_27_FIRE',
      label: 'MR55 Clause 27 Additional Fire Escape',
      status: 'UNKNOWN',
      applicable: true,
      requiredValue: null,
      actualValue: null,
      unit: 'trigger',
      formula: 'Triggered if storeys >= 4 OR (storeys == 3 AND roofDeckArea > 16 m²)',
      sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
      clause: 'Clause 27',
      assumptions: [],
      missingInfo: ['Proposed storey count'],
      provenance: 'building-design',
    };
  }

  if (storeys >= 4) {
    return {
      ruleId: 'MR55_CLAUSE_27_FIRE',
      label: 'MR55 Clause 27 Additional Fire Escape',
      status:
        fireEscapeProvided === true
          ? 'PASS'
          : fireEscapeProvided === false
            ? 'FAIL'
            : 'UNKNOWN',
      applicable: true,
      requiredValue: 'Required',
      actualValue:
        fireEscapeProvided === true
          ? 'Provided'
          : fireEscapeProvided === false
            ? 'Absent'
            : `${storeys} storeys (provision unknown)`,
      unit: 'trigger',
      formula: 'storeys >= 4 triggers Clause 27',
      sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
      clause: 'Clause 27',
      assumptions: [],
      missingInfo: [],
      provenance: 'building-design',
    };
  }

  if (storeys === 3) {
    if (!isValidNonNegative(roofDeckAreaM2)) {
      return {
        ruleId: 'MR55_CLAUSE_27_FIRE',
        label: 'MR55 Clause 27 Additional Fire Escape',
        status: 'UNKNOWN',
        applicable: true,
        requiredValue: null,
        actualValue: '3 storeys, unknown roof deck',
        unit: 'trigger',
        formula: '3 storeys with roof deck > 16 m² triggers Clause 27',
        sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
        clause: 'Clause 27',
        assumptions: [],
        missingInfo: ['Roof deck area (m²)'],
        provenance: 'building-design',
      };
    }

    const triggered = roofDeckAreaM2 > 16;
    const trigStatus = !triggered
      ? 'NOT_APPLICABLE'
      : fireEscapeProvided === true
        ? 'PASS'
        : fireEscapeProvided === false
          ? 'FAIL'
          : 'UNKNOWN';
    return {
      ruleId: 'MR55_CLAUSE_27_FIRE',
      label: 'MR55 Clause 27 Additional Fire Escape',
      status: trigStatus,
      applicable: triggered,
      requiredValue: triggered ? 'Required' : 'Not triggered',
      actualValue: `3 storeys, roof deck ${roofDeckAreaM2} m²`,
      unit: 'trigger',
      formula: 'roofDeckArea > 16 m²',
      sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
      clause: 'Clause 27',
      assumptions: [],
      missingInfo: [],
      provenance: 'building-design',
    };
  }

  return {
    ruleId: 'MR55_CLAUSE_27_FIRE',
    label: 'MR55 Clause 27 Additional Fire Escape',
    status: 'NOT_APPLICABLE',
    applicable: false,
    requiredValue: 'Not triggered',
    actualValue: `${storeys} storeys`,
    unit: 'trigger',
    formula: 'storeys < 3',
    sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
    clause: 'Clause 27',
    assumptions: [],
    missingInfo: [],
    provenance: 'building-design',
  };
}

export interface ParkingClause90Input {
  readonly proposedParkingSpaces: number | null | undefined;
  readonly isPublicRoad: boolean | null | undefined;
  readonly accessRoadWidthM: number | null | undefined;
  readonly continuousToWiderPublicWay: boolean | null | undefined;
}

export function evaluateParkingClause90(input: ParkingClause90Input): RuleResult {
  const { proposedParkingSpaces, isPublicRoad, accessRoadWidthM, continuousToWiderPublicWay } =
    input;

  if (
    proposedParkingSpaces === null ||
    proposedParkingSpaces === undefined ||
    !Number.isFinite(proposedParkingSpaces) ||
    !Number.isSafeInteger(proposedParkingSpaces) ||
    proposedParkingSpaces < 0
  ) {
    return {
      ruleId: 'PARKING_ACCESS_CLAUSE_90',
      label: 'Clause 90 Parking Access Road (>= 15 spaces)',
      status: 'UNKNOWN',
      applicable: true,
      requiredValue: 'Public road >= 6.0 m continuous to wider public way',
      actualValue: null,
      unit: 'm',
      formula: 'If providedSpaces >= 15: publicRoad && width >= 6.0 m && continuousToWiderPublicWay',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clause 90',
      assumptions: [],
      missingInfo: ['Valid non-negative integer proposed parking spaces'],
      provenance: 'building-design',
    };
  }

  if (proposedParkingSpaces < 15) {
    return {
      ruleId: 'PARKING_ACCESS_CLAUSE_90',
      label: 'Clause 90 Parking Access Road (>= 15 spaces)',
      status: 'NOT_APPLICABLE',
      applicable: false,
      requiredValue: 'Not triggered (< 15 provided spaces)',
      actualValue: proposedParkingSpaces,
      unit: 'spaces',
      formula: 'providedSpaces < 15: Clause 90 not applicable',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clause 90',
      assumptions: [],
      missingInfo: [],
      provenance: 'building-design',
    };
  }

  const missingInfo: string[] = [];
  let violated = false;

  if (isPublicRoad === false) {
    violated = true;
  } else if (isPublicRoad !== true) {
    missingInfo.push('Parking access road legal public status');
  }

  if (isValidPositive(accessRoadWidthM)) {
    if (accessRoadWidthM < 6) {
      violated = true;
    }
  } else {
    missingInfo.push('Parking access road legal width (m)');
  }

  if (continuousToWiderPublicWay === false) {
    violated = true;
  } else if (continuousToWiderPublicWay !== true) {
    missingInfo.push('Continuity of parking access road to a wider public way');
  }

  const status = violated ? 'FAIL' : missingInfo.length > 0 ? 'UNKNOWN' : 'PASS';

  return {
    ruleId: 'PARKING_ACCESS_CLAUSE_90',
    label: 'Clause 90 Parking Access Road (>= 15 spaces)',
    status,
    applicable: true,
    requiredValue: 'Public road >= 6.0 m continuous to wider public way',
    actualValue: isValidPositive(accessRoadWidthM) ? accessRoadWidthM : null,
    unit: 'm',
    formula: 'providedSpaces >= 15 -> publicRoad && width >= 6.0 m && continuousToWiderPublicWay',
    sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
    clause: 'Clause 90',
    assumptions: [],
    missingInfo,
    provenance: 'building-design',
  };
}

export function evaluateParkingLayout(
  proposedParkingSpaces: number | null | undefined,
  layoutVerified?: boolean | null,
): RuleResult {
  if (
    proposedParkingSpaces !== null &&
    proposedParkingSpaces !== undefined &&
    Number.isFinite(proposedParkingSpaces) &&
    proposedParkingSpaces === 0
  ) {
    return {
      ruleId: 'PARKING_LAYOUT',
      label: 'Parking Stall, Aisle, Driveway & Turning Layout',
      status: 'NOT_APPLICABLE',
      applicable: false,
      requiredValue: 'Not applicable (0 proposed spaces)',
      actualValue: 0,
      unit: 'layout',
      formula: 'Stall, aisle, driveway, turning, and junction geometry',
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clauses 86–89',
      assumptions: [],
      missingInfo: [],
      provenance: 'building-design',
    };
  }

  const status =
    layoutVerified === true ? 'PASS' : layoutVerified === false ? 'FAIL' : 'UNKNOWN';

  return {
    ruleId: 'PARKING_LAYOUT',
    label: 'Parking Stall, Aisle, Driveway & Turning Layout',
    status,
    applicable: true,
    requiredValue: 'Compliant stall, aisle, driveway, turning & junction geometry',
    actualValue: layoutVerified === true ? 'Verified' : null,
    unit: 'layout',
    formula: 'Stall dimensions, aisle width, driveway, turning, and junction geometry',
    sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
    clause: 'Clauses 86–89',
    assumptions: [],
    missingInfo:
      status === 'UNKNOWN'
        ? [
            'Stall angle, marking and dimensions: perpendicular 2.40 × 5.00 m, parallel or <30° 2.40 × 6.00 m, other angled 2.40 × 5.50 m',
            'Off-site parking conditions where applicable and turning feasibility',
            'Entrance width: ≥3.50 m one-way, ≥6.00 m otherwise',
            'Aisle width: ≥3.50 m at <30°, ≥5.50 m at 30–60°, ≥6.00 m above 60°',
            'Clause 89: ≥20 m from entrance centreline to the start of the public intersection edge curve or corner. An OSM node cannot supply this measurement.',
          ]
        : [],
    provenance: 'building-design',
  };
}
