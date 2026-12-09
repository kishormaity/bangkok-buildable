import type { SiteScenarioState } from '../scenario/types';
import { evaluateRegulations } from './evaluate';
import type { RegulatoryEvaluationReport } from './types';

export function evaluateScenarioRegulations(
  scenario: SiteScenarioState,
): RegulatoryEvaluationReport {
  const zoneCode = scenario.isDemoPlot
    ? 'พ.5-3'
    : scenario.assumedZoneCode;

  const zoneProvenance = scenario.isDemoPlot
    ? 'demo-scenario'
    : scenario.assumedZoneCode
      ? 'user-assumed'
      : 'unresolved';

  return evaluateRegulations({
    plotAreaM2: scenario.validation.isValid ? scenario.validation.areaM2 : null,
    zoneCode,
    zoneProvenance,
    buildingType: scenario.buildingType,
    roadWidthM: scenario.roadWidthM,
    roadWidthRangeM: scenario.roadWidthRangeM,
    roadWidthProvenance: scenario.roadWidthProvenance,
    legalAdjacency: scenario.legalAdjacency,
  });
}
