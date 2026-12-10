import { describe, expect, it } from 'vitest';
import { evaluateRegulations } from '../evaluate';
import type { RegulatoryEvaluationInput } from '../types';

const base = {
  plotAreaM2: 787.6803,
  zoneCode: 'พ.5-3',
  zoneProvenance: 'demo-scenario',
  buildingType: 'office',
  roadWidthM: 5,
  roadWidthRangeM: null,
  roadWidthProvenance: 'scenario',
  legalAdjacency: 'assumed-adjoining',
  storeys: 2,
  proposedHeightM: 8,
  floorAreasM2: [320, 320, 320],
  uncoveredGroundM2: 467.6803,
} as const satisfies RegulatoryEvaluationInput;

function rules(input: Partial<RegulatoryEvaluationInput> = {}) {
  return Object.fromEntries(evaluateRegulations({ ...base, ...input }).rules.map((rule) => [rule.ruleId, rule]));
}

describe('Phase 6B parking evidence', () => {
  const access = { isPublicRoad: true, accessRoadWidthM: 6, continuousToWiderPublicWay: true };
  it.each([
    [14, 6, 'NOT_APPLICABLE'], [15, 5.99, 'FAIL'], [15, 6, 'PASS'], [16, 6, 'PASS'],
    [undefined, 6, 'UNKNOWN'], [-1, 6, 'UNKNOWN'], [15.5, 6, 'UNKNOWN'], [Infinity, 6, 'UNKNOWN'],
  ])('provided %s spaces with %s m access yields %s', (proposedParkingSpaces, accessRoadWidthM, status) => {
    expect(rules({ proposedParkingSpaces, parkingAccess: { ...access, accessRoadWidthM } }).PARKING_ACCESS_CLAUSE_90?.status).toBe(status);
  });
  it.each([{ isPublicRoad: null }, { continuousToWiderPublicWay: null }])('requires evidence of public status and onward connection', (missing) => {
    expect(rules({ proposedParkingSpaces: 15, parkingAccess: { ...access, ...missing } }).PARKING_ACCESS_CLAUSE_90?.status).toBe('UNKNOWN');
  });
  it('assesses count, layout and access separately', () => {
    const insufficient = rules({ workingRoomAreaM2: 300, regulatedParkingAreaM2: 960, proposedParkingSpaces: 14 });
    expect(insufficient.PARKING_COUNT?.status).toBe('FAIL');
    expect(insufficient.PARKING_ACCESS_CLAUSE_90?.status).toBe('NOT_APPLICABLE');
    const enough = rules({ workingRoomAreaM2: 300, regulatedParkingAreaM2: 750, proposedParkingSpaces: 15, parkingAccess: { ...access, isPublicRoad: false } });
    expect(enough.PARKING_COUNT?.status).toBe('PASS');
    expect(enough.PARKING_LAYOUT?.status).toBe('UNKNOWN');
    expect(enough.PARKING_ACCESS_CLAUSE_90?.status).toBe('FAIL');
    expect(rules({ workingRoomAreaM2: 300, regulatedParkingAreaM2: 750, proposedParkingSpaces: 15.5 }).PARKING_COUNT?.status).toBe('UNKNOWN');
  });
});

describe('Phase 6B combined frontage paths', () => {
  const ordinaryFrontage = {
    frontSpaceWidthM: 6, continuousLengthM: 80 / 6, internalRoadWidthM: 6,
    connectsToPublicWay: true, underBuilding: true, headroomM: 5,
  };
  const frontage = { externalPerimeterM: 80, frontageLengthM: 10.01, frontageDistanceM: 20 };
  it.each([
    [10, 20, 'UNKNOWN'], [10.01, 20, 'PASS'], [10.01, 20.01, 'UNKNOWN'],
  ])('tests the facade %s m at %s m', (frontageLengthM, frontageDistanceM, status) => {
    expect(rules({ ...frontage, frontageLengthM, frontageDistanceM }).BMA_FRONTAGE_52_53?.status).toBe(status);
  });
  it('requires adjacency and exempts the supported pure residential case', () => {
    expect(rules({ ...frontage, legalAdjacency: 'unknown' }).BMA_FRONTAGE_52_53?.status).toBe('UNKNOWN');
    expect(rules({ buildingType: 'condominium', storeys: 3 }).BMA_FRONTAGE_52_53?.status).toBe('NOT_APPLICABLE');
  });
  it('passes by the ordinary route when the exemption fails', () => {
    expect(rules({ ...frontage, frontageLengthM: 10, ordinaryFrontage }).BMA_FRONTAGE_52_53?.status).toBe('PASS');
  });
  it.each([{ frontSpaceWidthM: 5.99 }, { continuousLengthM: 80 / 6 - 0.001 }, { headroomM: 4.99 }])('fails when both paths are ruled out', (violation) => {
    expect(rules({ ...frontage, frontageLengthM: 10, ordinaryFrontage: { ...ordinaryFrontage, ...violation } }).BMA_FRONTAGE_52_53?.status).toBe('FAIL');
  });
});

describe('Phase 6B setback measurement origins', () => {
  it('evaluates national and Bangkok residential criteria independently', () => {
    const input = { buildingType: 'condominium', symmetricAdjoiningRoadModeled: true, proposedFrontSetbackM: 0.5 } as const;
    const small = rules(input);
    expect(small.MR55_ROAD_SETBACK).toMatchObject({ requiredValue: 3, actualValue: 3, status: 'PASS' });
    expect(small.BMA_ROAD_SETBACK?.status).toBe('UNKNOWN');
    expect(rules({ ...input, bmaResidentialAreaExceptionEstablished: true }).BMA_ROAD_SETBACK?.status).toBe('PASS');
    expect(rules({ ...input, storeys: 3, proposedHeightM: 9 }).MR55_ROAD_SETBACK).toMatchObject({ requiredValue: 6, status: 'FAIL' });
    expect(evaluateRegulations({ ...base, ...input }).roadSetbackM).toBe(3.5);
  });
  it.each([[9.99, 6], [10, 1], [20, 2], [20.01, 2]])('uses the correct threshold at %s m', (roadWidthM, requiredValue) => {
    expect(rules({ roadWidthM, proposedFrontSetbackM: 2, symmetricAdjoiningRoadModeled: true }).MR55_ROAD_SETBACK?.requiredValue).toBe(requiredValue);
  });
  it('requires a modeled or measured origin and honors the general 6 m cutoff', () => {
    expect(rules({ proposedFrontSetbackM: 3.5 }).MR55_ROAD_SETBACK?.status).toBe('UNKNOWN');
    expect(rules({ buildingType: 'condominium', roadWidthM: 5.99 }).MR55_ROAD_SETBACK?.requiredValue).toBe(3);
    expect(rules({ buildingType: 'condominium', roadWidthM: 6 }).MR55_ROAD_SETBACK?.status).toBe('NOT_APPLICABLE');
  });
});

describe.each(['MR55_ROAD_SETBACK', 'BMA_ROAD_SETBACK'])('%s centreline evidence', (ruleId) => {
  const officeRoad = {
    buildingType: 'office',
    roadWidthM: 5,
    roadWidthProvenance: 'scenario',
    roadBoundaryDistanceM: 3.5,
  } as const;

  it.each(['unknown', 'assumed-not-adjoining'] as const)('requires adjoining evidence when adjacency is %s', (legalAdjacency) => {
    expect(rules({ ...officeRoad, legalAdjacency, symmetricAdjoiningRoadModeled: true })[ruleId]).toMatchObject({
      status: 'UNKNOWN',
      actualValue: null,
      missingInfo: ['Distance to legal road centreline'],
      assumptions: [],
    });
  });

  it('requires modeled symmetry even when the road adjoins the plot', () => {
    expect(rules({ ...officeRoad, legalAdjacency: 'assumed-adjoining', symmetricAdjoiningRoadModeled: false })[ruleId]).toMatchObject({
      status: 'UNKNOWN',
      actualValue: null,
      missingInfo: ['Distance to legal road centreline'],
      assumptions: [],
    });
  });

  it('derives a 6 m clearance from an explicitly modeled symmetric adjoining road', () => {
    expect(rules({ ...officeRoad, legalAdjacency: 'assumed-adjoining', symmetricAdjoiningRoadModeled: true })[ruleId]).toMatchObject({
      status: 'PASS',
      actualValue: 6,
      missingInfo: [],
      assumptions: ['Modeled symmetric right-of-way adjoining the plot'],
    });
  });

  it('uses a direct measurement in preference to a conflicting derived clearance', () => {
    expect(rules({
      ...officeRoad,
      legalAdjacency: 'assumed-adjoining',
      symmetricAdjoiningRoadModeled: true,
      roadCentrelineDistanceM: 5,
    })[ruleId]).toMatchObject({
      status: 'FAIL',
      actualValue: 5,
      missingInfo: [],
      assumptions: [],
    });
  });
});

describe('Phase 6B independent area evidence', () => {
  it.each([[14.39, 'FAIL'], [14.4, 'PASS'], [21, 'FAIL'], [-1, 'FAIL'], [Infinity, 'FAIL']])('assesses planting of %s m²', (permeablePlantingM2, status) => {
    expect(rules({ permeablePlantingM2, eligiblePlantingGroundM2: 20 }).PLAN_PLANTING?.status).toBe(status);
  });
  it('rejects overlap and impossible areas and preserves unknown eligibility', () => {
    expect(rules({ permeablePlantingM2: 15 }).PLAN_PLANTING?.status).toBe('UNKNOWN');
    expect(rules({ permeablePlantingM2: 15, eligiblePlantingGroundM2: 20, plantingOverlapsParking: true }).PLAN_PLANTING?.status).toBe('FAIL');
    expect(rules({ qualifyingBmaOpenSpaceM2: 500 }).BMA_OPEN_SPACE?.status).toBe('FAIL');
    expect(rules({ qualifyingZoningOpenSpaceM2: 100 }).MR55_OPEN_SPACE?.status).toBe('UNKNOWN');
  });
});

const conditionalFixtures: [
  name: string, buildingType: RegulatoryEvaluationInput['buildingType'], plotAreaM2: number,
  floor: number, far: number, uncovered: number, osr: number, zoning: number, planting: number,
  bma: number, national: number, parking: number | null, unitAreasM2: number[] | undefined,
][] = [
  ['A', 'office', 787.6803, 320, 1.2188, 467.6803, 48.7167, 28.8, 14.4, 78.7680, 32, 16, undefined],
  ['B', 'condominium', 787.6803, 300, 1.1426, 487.6803, 54.1867, 27, 13.5, 236.3041, 90, 12, Array<number>(12).fill(60)],
  ['C', 'office', 400, 250, 1.875, 150, 20, 22.5, 11.25, 40, 25, 13, undefined],
  ['D', 'condominium', 787.6803, 300, 1.1426, 487.6803, 54.1867, 27, 13.5, 236.3041, 90, null, Array<number>(18).fill(50)],
];

it.each(conditionalFixtures)('Phase 6B conditional fixture %s', (_name, buildingType, plotAreaM2, floor, far, uncovered, osr, zoning, planting, bma, national, parking, unitAreasM2) => {
  const gfa = floor * 3;
  const report = evaluateRegulations({
    ...base, buildingType, plotAreaM2, floorAreasM2: [floor, floor, floor],
    uncoveredGroundM2: uncovered, workingRoomAreaM2: 300, regulatedParkingAreaM2: gfa, unitAreasM2,
  });
  expect(report.planningBudget.actualFAR).toBeCloseTo(far, 4);
  expect(plotAreaM2 - floor).toBeCloseTo(uncovered, 4);
  expect(uncovered / gfa * 100).toBeCloseTo(osr, 4);
  expect(report.planningBudget.requiredZoningOpenSpace).toBeCloseTo(zoning, 4);
  expect(report.planningBudget.requiredPermeablePlanting).toBeCloseTo(planting, 4);
  expect(report.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(bma, 4);
  expect(report.openSpaceBudget.requiredNationalOpenSpace).toBeCloseTo(national, 4);
  expect(report.rules.find((rule) => rule.ruleId === 'PARKING_COUNT')).toMatchObject({ requiredValue: parking, status: 'UNKNOWN' });
  expect(report.rules.find((rule) => rule.ruleId === 'PARKING_ACCESS_CLAUSE_90')?.status).toBe('UNKNOWN');
});
