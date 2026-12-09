import {
  extractMultiPolygonComponents,
  isEmptyGeometry,
  polygonArea,
} from '../geometry';
import { buildFrontageFrame } from './frontageFrame';
import { computeFloorEnvelopes } from './heightEnvelope';
import { computeEdgeSpecificSetbacks } from './setbacks';
import type { EnvelopeInput, EnvelopeResult } from './types';
import { validateEnvelopeGeometry } from './validation';

function emptyResult(
  status: EnvelopeResult['status'],
  input: EnvelopeInput,
  plotAreaM2: number | null,
  missingInfo: string[],
  warnings: string[] = [],
  error: EnvelopeResult['error'] = null,
): EnvelopeResult {
  return {
    status,
    isUsableForDesignGeneration: false,
    evidenceStatus: 'UNKNOWN',
    plotAreaM2,
    frontageFrame: null,
    frontSetbackM: input.frontSetbackM,
    privateSetbackM: input.privateSetbackM,
    heightModelWidthM: input.heightModelWidthM,
    buildableFootprint: null,
    buildableAreaM2: 0,
    excludedAreaM2: status === 'INFEASIBLE' ? plotAreaM2 : null,
    coverageRatio: 0,
    setbackExclusion: null,
    floors: [],
    componentCount: 0,
    componentAreasM2: [],
    geometricFloorAreaPotentialM2: 0,
    warnings,
    missingInfo,
    error,
  };
}

export function computeBuildableEnvelope(input: EnvelopeInput): EnvelopeResult {
  if (!input.metricPlot || !input.isPlotValid) {
    return emptyResult('INVALID_PLOT', input, null, ['Valid plot polygon']);
  }

  const plotAreaM2 = polygonArea(input.metricPlot);
  if (!Number.isFinite(plotAreaM2) || plotAreaM2 <= 0) {
    return emptyResult('INVALID_PLOT', input, null, ['Non-zero plot area']);
  }

  if (input.frontageEdgeIndex === null) {
    return emptyResult('MISSING_FRONTAGE', input, plotAreaM2, [
      'Selected frontage road and plot edge',
    ]);
  }

  const frame = buildFrontageFrame(input.metricPlot, input.frontageEdgeIndex);
  if (!frame) {
    return emptyResult('MISSING_FRONTAGE', input, plotAreaM2, [
      'Valid non-degenerate frontage edge',
    ]);
  }

  if (input.frontSetbackM === null || input.heightModelWidthM === null) {
    return emptyResult('ASSUMPTION_REQUIRED', input, plotAreaM2, [
      'Legal road width or documented planning range',
    ]);
  }

  try {
    const { buildableFootprint, setbackExclusion } = computeEdgeSpecificSetbacks(
      input.metricPlot,
      frame.edgeIndex,
      input.frontSetbackM,
      input.privateSetbackM,
    );

    if (!buildableFootprint || isEmptyGeometry(buildableFootprint)) {
      return {
        ...emptyResult('INFEASIBLE', input, plotAreaM2, [], [
          'No buildable footprint remains after applying setbacks.',
        ]),
        frontageFrame: frame,
        setbackExclusion,
      };
    }

    const floors = computeFloorEnvelopes(
      buildableFootprint,
      frame,
      input.heightModelWidthM,
      input.floorHeightM ?? 3.5,
      input.maxFloors ?? 3,
    );

    const validationError = validateEnvelopeGeometry(
      input.metricPlot,
      buildableFootprint,
      floors,
      frame,
      input.frontSetbackM,
      input.privateSetbackM,
      input.heightModelWidthM,
    );
    if (validationError) {
      return emptyResult(
        'GEOMETRY_ERROR',
        input,
        plotAreaM2,
        [],
        [],
        validationError,
      );
    }

    const buildableAreaM2 = polygonArea(buildableFootprint);
    const excludedAreaM2 = Math.max(0, plotAreaM2 - buildableAreaM2);
    const coverageRatio = buildableAreaM2 / plotAreaM2;
    const comps = extractMultiPolygonComponents(buildableFootprint);
    const componentAreasM2 = comps.map((c) => polygonArea(c));
    const geometricFloorAreaPotentialM2 = floors.reduce(
      (sum, f) => sum + f.areaM2,
      0,
    );

    return {
      status: input.hasAssumptions ? 'ASSUMPTION_REQUIRED' : 'READY',
      isUsableForDesignGeneration: true,
      evidenceStatus: input.hasAssumptions ? 'ASSUMED' : 'VERIFIED',
      plotAreaM2,
      frontageFrame: frame,
      frontSetbackM: input.frontSetbackM,
      privateSetbackM: input.privateSetbackM,
      heightModelWidthM: input.heightModelWidthM,
      buildableFootprint,
      buildableAreaM2,
      excludedAreaM2,
      coverageRatio,
      setbackExclusion,
      floors,
      componentCount: comps.length,
      componentAreasM2,
      geometricFloorAreaPotentialM2,
      warnings: [],
      missingInfo: [],
      error: null,
    };
  } catch (err) {
    return emptyResult('GEOMETRY_ERROR', input, plotAreaM2, [], [], {
      code: 'TOPOLOGY_ERROR',
      message: err instanceof Error ? err.message : 'Envelope computation failed.',
    });
  }
}
