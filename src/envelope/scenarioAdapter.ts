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

  const hasAssumptions =
    scenario.roadWidthM === null ||
    scenario.legalAdjacency !== 'user-reported-confirmed' ||
    !scenario.isDemoPlot;

  return computeBuildableEnvelope({
    metricPlot: scenario.metricPlot,
    isPlotValid: scenario.validation.isValid,
    frontageEdgeIndex: selectedRoad ? selectedRoad.closestEdgeIndex : null,
    frontSetbackM: regReport.roadSetbackM,
    privateSetbackM: PRIVATE_BOUNDARY_DESIGN_POLICY_M,
    heightModelWidthM,
    buildingType: scenario.buildingType,
    hasAssumptions,
  });
}
