import {
  PRIVATE_BOUNDARY_DESIGN_POLICY_M,
  type RegulatoryEvaluationReport,
} from '../regulations';
import type { EnvelopeResult } from '../envelope';
import type { SiteScenarioState } from '../scenario/types';
import { generateDesignAlternatives } from './generation';
import type { DesignGenerationResult } from './types';

export function generateScenarioDesigns(
  scenario: SiteScenarioState,
  regReport: RegulatoryEvaluationReport,
  envelope: EnvelopeResult,
): DesignGenerationResult {
  const zoneCode = scenario.isDemoPlot ? 'พ.5-3' : scenario.assumedZoneCode;
  const zoneProvenance = scenario.isDemoPlot
    ? 'demo-scenario'
    : scenario.assumedZoneCode
      ? 'user-assumed'
      : 'unresolved';

  return generateDesignAlternatives({
    metricPlot: scenario.metricPlot,
    envelope,
    buildingType: scenario.buildingType,
    zoneCode,
    zoneProvenance,
    roadWidthM: scenario.roadWidthM,
    roadWidthRangeM: scenario.roadWidthRangeM,
    roadWidthProvenance: scenario.roadWidthProvenance,
    legalAdjacency: scenario.legalAdjacency,
    frontSetbackM: regReport.roadSetbackM,
    privateSetbackM: PRIVATE_BOUNDARY_DESIGN_POLICY_M,
    heightModelWidthM: envelope.heightModelWidthM,
    frontageFrame: envelope.frontageFrame,
  });
}
