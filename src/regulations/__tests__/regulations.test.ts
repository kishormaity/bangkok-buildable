import { describe, expect, it } from 'vitest';
import {
  aggregateRuleStatuses,
  computeGeneralRoadSetback,
  computeQualifyingRoadSetback,
  evaluateClause53Frontage,
  evaluateFireEscape,
  evaluateParking,
  evaluateRegulations,
  evaluateScenarioRegulations,
  maximumHeightAtPoint,
  minimumInwardDistanceForHeight,
} from '../index';
import { createInitialScenario, createScenarioReducer } from '../../scenario';

function ruleById(
  rules: ReturnType<typeof evaluateRegulations>['rules'],
  id: string,
) {
  return rules.find((r) => r.ruleId === id);
}

describe('Phase 3A Regulatory Engine Regression Fixtures (A–N)', () => {
  it('Fixture A — Approved demonstration plot (A = 787.68)', () => {
    const rep = evaluateRegulations({
      plotAreaM2: 787.68,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'demo-scenario',
      buildingType: 'office',
      roadWidthM: null,
      roadWidthRangeM: [16, 29.99],
      roadWidthProvenance: 'statutory-range',
      legalAdjacency: 'assumed-adjoining',
    });
    expect(rep.planningBudget.maximumZoningGFA).toBeCloseTo(7876.8, 2);
    expect(rep.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(78.768, 3);

    const condoRep = evaluateRegulations({
      plotAreaM2: 787.68,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'demo-scenario',
      buildingType: 'condominium',
      roadWidthM: null,
      roadWidthRangeM: [16, 29.99],
      roadWidthProvenance: 'statutory-range',
      legalAdjacency: 'assumed-adjoining',
    });
    expect(condoRep.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(236.304, 3);
  });

  it('Fixture B — Office (A=800, G=900, F=300, U=500)', () => {
    const rep = evaluateRegulations({
      plotAreaM2: 800,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed',
      buildingType: 'office',
      roadWidthM: 16,
      roadWidthRangeM: [16, 29.99],
      roadWidthProvenance: 'scenario',
      legalAdjacency: 'assumed-adjoining',
      floorAreasM2: [300, 300, 300],
      uncoveredGroundM2: 500,
    });
    expect(rep.planningBudget.actualFAR).toBeCloseTo(1.125, 6);
    expect(rep.planningBudget.maximumZoningGFA).toBeCloseTo(8000, 6);
    expect(rep.planningBudget.requiredZoningOpenSpace).toBeCloseTo(27, 6);
    expect(rep.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(80, 6);
    expect(rep.openSpaceBudget.requiredNationalOpenSpace).toBeCloseTo(30, 6);
    expect(rep.planningBudget.requiredPermeablePlanting).toBeCloseTo(13.5, 6);
    expect(rep.openSpaceBudget.governingOpenSpaceMinimum).toBeCloseTo(80, 6);
  });

  it('Fixture C — Condominium (same areas as Fixture B)', () => {
    const rep = evaluateRegulations({
      plotAreaM2: 800,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed',
      buildingType: 'condominium',
      roadWidthM: 16,
      roadWidthRangeM: [16, 29.99],
      roadWidthProvenance: 'scenario',
      legalAdjacency: 'assumed-adjoining',
      floorAreasM2: [300, 300, 300],
      uncoveredGroundM2: 500,
    });
    expect(rep.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(240, 6);
    expect(rep.openSpaceBudget.requiredNationalOpenSpace).toBeCloseTo(90, 6);
    expect(rep.openSpaceBudget.governingOpenSpaceMinimum).toBeCloseTo(240, 6);
    expect(rep.planningBudget.requiredPermeablePlanting).toBeCloseTo(13.5, 6);
  });

  it('Fixture D — Planting interpretation (G=1000, U=300)', () => {
    const base = {
      plotAreaM2: 500,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed' as const,
      buildingType: 'office' as const,
      roadWidthM: 16,
      roadWidthRangeM: null,
      roadWidthProvenance: 'scenario' as const,
      legalAdjacency: 'assumed-adjoining' as const,
      floorAreasM2: [400, 300, 300],
      uncoveredGroundM2: 300,
      eligiblePlantingGroundM2: 100,
    };

    const failRep = evaluateRegulations({ ...base, permeablePlantingM2: 14.99 });
    expect(failRep.planningBudget.requiredZoningOpenSpace).toBeCloseTo(30, 6);
    expect(failRep.planningBudget.requiredPermeablePlanting).toBeCloseTo(15, 6);
    expect(ruleById(failRep.rules, 'PLAN_PLANTING')?.status).toBe('FAIL');

    const passRep = evaluateRegulations({ ...base, permeablePlantingM2: 15 });
    expect(ruleById(passRep.rules, 'PLAN_PLANTING')?.status).toBe('PASS');

    const unkRep = evaluateRegulations({ ...base, permeablePlantingM2: null });
    expect(ruleById(unkRep.rules, 'PLAN_PLANTING')?.status).toBe('UNKNOWN');
  });

  it('Fixture E & F — Qualifying vs General road setback', () => {
    expect(computeQualifyingRoadSetback(4)).toBeCloseTo(4, 6);
    expect(computeQualifyingRoadSetback(5.99)).toBeCloseTo(3.005, 3);
    expect(computeQualifyingRoadSetback(6)).toBeCloseTo(3, 6);
    expect(computeQualifyingRoadSetback(8)).toBeCloseTo(2, 6);
    expect(computeQualifyingRoadSetback(10)).toBeCloseTo(1, 6);
    expect(computeQualifyingRoadSetback(16)).toBeCloseTo(1.6, 6);
    expect(computeQualifyingRoadSetback(20)).toBeCloseTo(2, 6);
    expect(computeQualifyingRoadSetback(20.01)).toBeCloseTo(2, 6);
    expect(computeQualifyingRoadSetback(24)).toBeCloseTo(2, 6);

    // General vs Qualifying at W = 4
    expect(computeGeneralRoadSetback(4)).toBeCloseTo(1, 6);
    expect(
      Math.max(computeGeneralRoadSetback(4), computeQualifyingRoadSetback(4)),
    ).toBeCloseTo(4, 6);
  });

  it('Fixture G — Point-dependent height & minimum inward distance', () => {
    expect(maximumHeightAtPoint(4, 0)).toBeCloseTo(8, 6);
    expect(maximumHeightAtPoint(4, 2)).toBeCloseTo(12, 6);
    expect(maximumHeightAtPoint(4, 5)).toBeCloseTo(18, 6);
    expect(minimumInwardDistanceForHeight(4, 10.5)).toBeCloseTo(1.25, 6);
    expect(maximumHeightAtPoint(16, 2)).toBeCloseTo(36, 6);
  });

  it('Fixture H — Parking (Office & Condominium)', () => {
    const offUnkProp = evaluateParking('office', 300, 601, null);
    expect(offUnkProp.requiredValue).toBe(11);
    expect(offUnkProp.status).toBe('UNKNOWN');

    const offFail = evaluateParking('office', 300, 601, null, 10);
    expect(offFail.status).toBe('FAIL');

    const offPass = evaluateParking('office', 300, 601, null, 11);
    expect(offPass.status).toBe('PASS');

    const offNa = evaluateParking('office', 299.99, 601, null);
    expect(offNa.status).toBe('NOT_APPLICABLE');

    const offUnk = evaluateParking('office', null, 601, null);
    expect(offUnk.status).toBe('UNKNOWN');

    const condoUnkProp = evaluateParking('condominium', null, null, [60, 65, 70]);
    expect(condoUnkProp.requiredValue).toBe(3);
    expect(condoUnkProp.status).toBe('UNKNOWN');

    const condoPass = evaluateParking('condominium', null, null, [60, 65, 70], 3);
    expect(condoPass.status).toBe('PASS');

    const condoUnk = evaluateParking('condominium', null, null, [55, 65, 70]);
    expect(condoUnk.status).toBe('UNKNOWN');
  });

  it('Fixture I — FAR threshold (A=100)', () => {
    const passRep = evaluateRegulations({
      plotAreaM2: 100,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed',
      buildingType: 'office',
      roadWidthM: 16,
      roadWidthRangeM: null,
      roadWidthProvenance: 'scenario',
      legalAdjacency: 'assumed-adjoining',
      floorAreasM2: [1000],
    });
    expect(ruleById(passRep.rules, 'PLAN_FAR')?.status).toBe('PASS');

    const failRep = evaluateRegulations({
      plotAreaM2: 100,
      zoneCode: 'พ.5-3',
      zoneProvenance: 'user-assumed',
      buildingType: 'office',
      roadWidthM: 16,
      roadWidthRangeM: null,
      roadWidthProvenance: 'scenario',
      legalAdjacency: 'assumed-adjoining',
      floorAreasM2: [1000.01],
    });
    expect(ruleById(failRep.rules, 'PLAN_FAR')?.status).toBe('FAIL');
  });

  it('Fixture J — Frontage threshold (perimeter=80)', () => {
    const failLen = evaluateClause53Frontage(10, 80, 10);
    expect(failLen).toBe(false);
    const passLen = evaluateClause53Frontage(10.01, 80, 20);
    expect(passLen).toBe(true);
    const failDist = evaluateClause53Frontage(10.01, 80, 20.01);
    expect(failDist).toBe(false);
  });

  it('Fixture K — Fire-escape trigger (MR55 Clause 27)', () => {
    expect(evaluateFireEscape(3, 16).status).toBe('NOT_APPLICABLE');
    expect(evaluateFireEscape(3, 16.01).status).toBe('UNKNOWN');
    expect(evaluateFireEscape(3, 16.01, false).status).toBe('FAIL');
    expect(evaluateFireEscape(3, 16.01, true).status).toBe('PASS');
    expect(evaluateFireEscape(4, 0).status).toBe('UNKNOWN');
    expect(evaluateFireEscape(4, 0, true).status).toBe('PASS');
  });

  it('Fixture L — Unknown propagation & aggregation precedence', () => {
    const rep = evaluateRegulations({
      plotAreaM2: null,
      zoneCode: null,
      zoneProvenance: 'unresolved',
      buildingType: 'office',
      roadWidthM: null,
      roadWidthRangeM: null,
      roadWidthProvenance: 'unknown',
      legalAdjacency: 'unknown',
    });
    expect(rep.overallStatus).toBe('UNKNOWN');

    // FAIL takes precedence over UNKNOWN
    const failAndUnk = aggregateRuleStatuses([
      {
        ruleId: 'R1',
        label: 'R1',
        status: 'FAIL',
        applicable: true,
        requiredValue: 1,
        actualValue: 2,
        unit: 'm',
        formula: '',
        sourceInstrument: '',
        clause: '',
        assumptions: [],
        missingInfo: [],
        provenance: '',
      },
      {
        ruleId: 'R2',
        label: 'R2',
        status: 'UNKNOWN',
        applicable: true,
        requiredValue: null,
        actualValue: null,
        unit: 'm',
        formula: '',
        sourceInstrument: '',
        clause: '',
        assumptions: [],
        missingInfo: ['x'],
        provenance: '',
      },
    ]);
    expect(failAndUnk).toBe('FAIL');

    // All NOT_APPLICABLE must not produce PASS
    const allNa = aggregateRuleStatuses([
      {
        ruleId: 'R3',
        label: 'R3',
        status: 'NOT_APPLICABLE',
        applicable: false,
        requiredValue: 0,
        actualValue: 0,
        unit: 'm',
        formula: '',
        sourceInstrument: '',
        clause: '',
        assumptions: [],
        missingInfo: [],
        provenance: '',
      },
    ]);
    expect(allNa).toBe('UNKNOWN');
  });

  it('Fixture M & N — Road state reset & geometry-independent building-type update', () => {
    const reducer = createScenarioReducer([]);
    let state = createInitialScenario([]);
    const initialArea = state.validation.areaM2;

    state = reducer(state, { type: 'SET_BUILDING_TYPE', buildingType: 'condominium' });
    expect(state.validation.areaM2).toBe(initialArea);
    const condoReg = evaluateScenarioRegulations(state);
    expect(condoReg.openSpaceBudget.requiredBmaOpenSpace).toBeCloseTo(
      0.3 * (initialArea ?? 0),
      2,
    );

    state = reducer(state, { type: 'SET_ROAD_WIDTH', rawValue: '20' });
    expect(state.roadWidthM).toBe(20);
    state = reducer(state, { type: 'SELECT_ROAD', logicalId: null });
    expect(state.roadWidthM).toBeNull();
    expect(state.roadWidthProvenance).toBe('unknown');
    const noRoadReg = evaluateScenarioRegulations(state);
    expect(noRoadReg.roadSetbackM).toBeNull();
  });
});
