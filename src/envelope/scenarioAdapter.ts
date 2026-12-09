import {
  metricToGeoMultiPolygon,
  metricToGeoPolygon,
  type MetricGeometry,
} from '../geometry';
import {
  PRIVATE_BOUNDARY_DESIGN_POLICY_M,
  type RegulatoryEvaluationReport,
} from '../regulations';
import type { SiteScenarioState } from '../scenario/types';
import { computeBuildableEnvelope } from './computeEnvelope';
import type { EnvelopeResult } from './types';

export function metricGeometryToGeoJson(
  geom: MetricGeometry | null,
): GeoJSON.Geometry | null {
  if (!geom) return null;
  return geom.type === 'Polygon'
    ? (metricToGeoPolygon(geom) as unknown as GeoJSON.Polygon)
    : (metricToGeoMultiPolygon(geom) as unknown as GeoJSON.MultiPolygon);
}

export function computeScenarioEnvelope(
  scenario: SiteScenarioState,
  regReport: RegulatoryEvaluationReport,
): EnvelopeResult {
  if (scenario.roadWidthError) {
    return {
      status: 'ASSUMPTION_REQUIRED',
      isUsableForDesignGeneration: false,
      evidenceStatus: 'UNKNOWN',
      plotAreaM2: scenario.validation.areaM2,
      frontageFrame: null,
      frontSetbackM: null,
      privateSetbackM: PRIVATE_BOUNDARY_DESIGN_POLICY_M,
      heightModelWidthM: null,
      buildableFootprint: null,
      buildableAreaM2: 0,
      excludedAreaM2: scenario.validation.areaM2 ?? 0,
      coverageRatio: 0,
      setbackExclusion: null,
      floors: [],
      componentCount: 0,
      componentAreasM2: [],
      geometricFloorAreaPotentialM2: 0,
      warnings: [scenario.roadWidthError],
      missingInfo: ['Valid road width'],
      error: null,
    };
  }

  if (scenario.legalAdjacency === 'assumed-not-adjoining') {
    return {
      status: 'UNSUPPORTED',
      isUsableForDesignGeneration: false,
      evidenceStatus: 'UNKNOWN',
      plotAreaM2: scenario.validation.areaM2,
      frontageFrame: null,
      frontSetbackM: null,
      privateSetbackM: PRIVATE_BOUNDARY_DESIGN_POLICY_M,
      heightModelWidthM: null,
      buildableFootprint: null,
      buildableAreaM2: 0,
      excludedAreaM2: scenario.validation.areaM2 ?? 0,
      coverageRatio: 0,
      setbackExclusion: null,
      floors: [],
      componentCount: 0,
      componentAreasM2: [],
      geometricFloorAreaPotentialM2: 0,
      warnings: [
        'Separate access/open-space model for non-adjoining frontage is not established.',
      ],
      missingInfo: ['Adjoining public-road access'],
      error: null,
    };
  }

  const selectedRoad = scenario.roadCandidates.find(
    (c) => c.logicalId === scenario.selectedRoadId,
  );

  const isAsokRange =
    scenario.roadWidthRangeM !== null &&
    scenario.roadWidthRangeM[0] === 16 &&
    scenario.roadWidthRangeM[1] === 29.99;

  const heightModelWidthM =
    scenario.roadWidthM !== null
      ? scenario.roadWidthM
      : isAsokRange
        ? 16
        : null;

  // Illustrative demo and user-drawn plots never elevate to independently VERIFIED
  const hasAssumptions = true;

  const env = computeBuildableEnvelope({
    metricPlot: scenario.metricPlot,
    isPlotValid: scenario.validation.isValid,
    frontageEdgeIndex: selectedRoad ? selectedRoad.closestEdgeIndex : null,
    frontSetbackM: regReport.roadSetbackM,
    privateSetbackM: PRIVATE_BOUNDARY_DESIGN_POLICY_M,
    heightModelWidthM,
    buildingType: scenario.buildingType,
    hasAssumptions,
  });

  if (scenario.legalAdjacency === 'unknown') {
    return {
      ...env,
      isUsableForDesignGeneration: false,
      missingInfo: [...env.missingInfo, 'Explicit legal road adjacency assumption'],
    };
  }
  return env;
}
