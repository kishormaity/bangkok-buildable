import {
  extractMultiPolygonComponents,
  inwardMitredSetback,
  isEmptyGeometry,
  polygonArea,
  polygonIntersection,
  type MetricPolygon,
} from '../geometry';
import {
  evaluateRegulations,
  P5_3_PROFILE,
} from '../regulations';
import { assessDesignCandidate } from './assessment';
import { evaluateDesignDiversity } from './diversity';
import { measureDesignCandidate } from './measurements';
import type {
  DesignAlternative,
  DesignFloor,
  DesignGenerationInput,
  DesignGenerationResult,
} from './types';
import { validateDesignCandidate } from './validateDesign';

function largestComponent(geom: MetricPolygon | ReturnType<typeof extractMultiPolygonComponents>[number] | null): MetricPolygon | null {
  if (!geom) return null;
  const comps = extractMultiPolygonComponents(geom);
  if (comps.length === 0) return null;
  return comps.reduce((best, cur) =>
    polygonArea(cur) > polygonArea(best) ? cur : best,
  );
}

/**
 * Shrinks `poly` inward by a deterministic bounded binary search so its area <= `targetAreaM2`.
 */
function shrinkToTargetArea(
  poly: MetricPolygon,
  targetAreaM2: number,
  minAreaM2 = 25,
): MetricPolygon | null {
  const curArea = polygonArea(poly);
  if (curArea <= targetAreaM2) {
    return curArea >= minAreaM2 ? poly : null;
  }

  let lo = 0;
  let hi = 100;
  let best: MetricPolygon | null = null;

  for (let iter = 0; iter < 18; iter++) {
    const mid = (lo + hi) / 2;
    const res = inwardMitredSetback(poly, mid);
    if (!res.ok || !res.value || isEmptyGeometry(res.value)) {
      hi = mid;
      continue;
    }
    const comp = largestComponent(res.value as MetricPolygon);
    if (!comp) {
      hi = mid;
      continue;
    }
    const a = polygonArea(comp);
    if (a <= targetAreaM2) {
      best = comp;
      hi = mid;
    } else {
      lo = mid;
    }
  }

  if (!best || polygonArea(best) < minAreaM2) {
    return null;
  }
  return best;
}

export function generateDesignAlternatives(
  input: DesignGenerationInput,
): DesignGenerationResult {
  try {
    return _generateDesignAlternativesImpl(input);
  } catch (err) {
    return {
      status: 'ERROR',
      alternatives: [],
      diversity: null,
      missingInfo: [],
      warnings: [
        err instanceof Error
          ? err.message
          : 'Design generation failed due to a geometry error.',
      ],
    };
  }
}

function _generateDesignAlternativesImpl(
  input: DesignGenerationInput,
): DesignGenerationResult {
  const { envelope, metricPlot, frontageFrame } = input;

  if (
    !metricPlot ||
    !envelope.isUsableForDesignGeneration ||
    !envelope.buildableFootprint ||
    envelope.floors.length === 0
  ) {
    return {
      status: envelope.status === 'INFEASIBLE' ? 'INFEASIBLE' : 'BLOCKED',
      alternatives: [],
      diversity: null,
      missingInfo: envelope.missingInfo,
      warnings: envelope.warnings,
    };
  }

  if (
    input.frontSetbackM === null ||
    input.heightModelWidthM === null ||
    !input.zoneCode
  ) {
    return {
      status: 'BLOCKED',
      alternatives: [],
      diversity: null,
      missingInfo: ['Zone profile, frontage, and road width'],
      warnings: [],
    };
  }

  const plotAreaM2 = polygonArea(metricPlot);
  const bmaMinOS =
    (input.buildingType === 'office' ? 0.1 : 0.3) * plotAreaM2;
  const maxAllowedFootprintFromOS = Math.max(0, plotAreaM2 - bmaMinOS);
  const maxGFA = Math.min(
    P5_3_PROFILE.productLimits.maxGfaM2,
    P5_3_PROFILE.maxFAR * plotAreaM2,
  );

  const f1 = envelope.floors[0]?.geometry
    ? largestComponent(envelope.floors[0].geometry as MetricPolygon)
    : null;
  if (!f1) {
    return {
      status: 'INFEASIBLE',
      alternatives: [],
      diversity: null,
      missingInfo: [],
      warnings: ['No usable ground-floor envelope component.'],
    };
  }

  const alternatives: DesignAlternative[] = [];

  // --- Design A: Broad Low-Rise Block (2 storeys, 7.0 m) ---
  const f2Env = envelope.floors[1]?.geometry;
  let broadBase: MetricPolygon | null = f1;
  if (f2Env) {
    const inter = polygonIntersection(f1, f2Env);
    if (inter.ok && inter.value && !isEmptyGeometry(inter.value)) {
      broadBase = largestComponent(inter.value as MetricPolygon);
    }
  }
  if (broadBase) {
    const targetPlateA = Math.min(maxGFA / 2, maxAllowedFootprintFromOS);
    const plateA = shrinkToTargetArea(broadBase, targetPlateA);
    if (plateA) {
      const floorsA: DesignFloor[] = [
        { floorNumber: 1, baseM: 0, topM: 3.5, polygon: plateA, areaM2: polygonArea(plateA) },
        { floorNumber: 2, baseM: 3.5, topM: 7.0, polygon: plateA, areaM2: polygonArea(plateA) },
      ];
      const metricsA = measureDesignCandidate(metricPlot, frontageFrame, floorsA);
      const valA = validateDesignCandidate(
        metricPlot,
        envelope,
        frontageFrame,
        floorsA,
        input.frontSetbackM,
        input.privateSetbackM,
        input.heightModelWidthM,
      );
      if (valA.valid) {
        const regA = evaluateRegulations({
          plotAreaM2,
          zoneCode: input.zoneCode,
          zoneProvenance: input.zoneProvenance,
          buildingType: input.buildingType,
          roadWidthM: input.roadWidthM,
          roadWidthRangeM: input.roadWidthRangeM,
          roadWidthProvenance: input.roadWidthProvenance,
          legalAdjacency: input.legalAdjacency,
          floorAreasM2: metricsA.floorAreasM2,
          uncoveredGroundM2: metricsA.uncoveredGroundM2,
          storeys: metricsA.storeys,
          proposedHeightM: metricsA.heightM,
          roofDeckAreaM2: 0, // Proposed massing has no roof deck.
          proposedFrontSetbackM: metricsA.minFrontClearanceM,
          externalPerimeterM: metricsA.externalPerimeterM,
        });
        const assessA = assessDesignCandidate(
          metricPlot,
          envelope,
          frontageFrame,
          floorsA,
          metricsA,
          regA,
          input.frontSetbackM,
          input.privateSetbackM,
          input.heightModelWidthM,
        );
        if (assessA.modeledStatus !== 'FAIL') {
          alternatives.push({
            id: 'design-a-broad-block',
            strategy: 'broad-block',
            title: 'Design A — Broad Low-Rise Block',
            buildingType: input.buildingType,
            floors: floorsA,
            metrics: metricsA,
            regulatoryReport: regA,
            assessment: assessA,
            explanation:
              'Two-storey broad massing maximizing efficient stacked floor plates within the 1,000 m² product cap.',
            assumptions: [
              `Zone: ${input.zoneCode} (${input.zoneProvenance})`,
              `Road width provenance: ${input.roadWidthProvenance}`,
            ],
          });
        }
      }
    }
  }

  // --- Design B: Compact Stepped Building (3 storeys, 10.5 m) ---
  const f3Env = envelope.floors[2]?.geometry;
  if (f2Env && f3Env) {
    const targetGroundB = Math.min(
      (maxGFA / 2.55) * 0.85,
      maxAllowedFootprintFromOS * 0.78,
    );
    const groundB = shrinkToTargetArea(f1, targetGroundB);
    if (groundB) {
      const areaB1 = polygonArea(groundB);
      const plateB2 = shrinkToTargetArea(groundB, areaB1 * 0.85, 20);
      const plateB3 = plateB2 ? shrinkToTargetArea(plateB2, areaB1 * 0.7, 16) : null;
      if (plateB2 && plateB3) {
        const floorsB: DesignFloor[] = [
          { floorNumber: 1, baseM: 0, topM: 3.5, polygon: groundB, areaM2: areaB1 },
          { floorNumber: 2, baseM: 3.5, topM: 7.0, polygon: plateB2, areaM2: polygonArea(plateB2) },
          { floorNumber: 3, baseM: 7.0, topM: 10.5, polygon: plateB3, areaM2: polygonArea(plateB3) },
        ];
        const metricsB = measureDesignCandidate(metricPlot, frontageFrame, floorsB);
        const valB = validateDesignCandidate(
          metricPlot,
          envelope,
          frontageFrame,
          floorsB,
          input.frontSetbackM,
          input.privateSetbackM,
          input.heightModelWidthM,
        );
        if (valB.valid) {
          const regB = evaluateRegulations({
            plotAreaM2,
            zoneCode: input.zoneCode,
            zoneProvenance: input.zoneProvenance,
            buildingType: input.buildingType,
            roadWidthM: input.roadWidthM,
            roadWidthRangeM: input.roadWidthRangeM,
            roadWidthProvenance: input.roadWidthProvenance,
            legalAdjacency: input.legalAdjacency,
            floorAreasM2: metricsB.floorAreasM2,
            uncoveredGroundM2: metricsB.uncoveredGroundM2,
            storeys: metricsB.storeys,
            proposedHeightM: metricsB.heightM,
            roofDeckAreaM2: 0, // Proposed massing has no roof deck.
            proposedFrontSetbackM: metricsB.minFrontClearanceM,
            externalPerimeterM: metricsB.externalPerimeterM,
          });
          const assessB = assessDesignCandidate(
            metricPlot,
            envelope,
            frontageFrame,
            floorsB,
            metricsB,
            regB,
            input.frontSetbackM,
            input.privateSetbackM,
            input.heightModelWidthM,
          );
          if (assessB.modeledStatus !== 'FAIL') {
            alternatives.push({
              id: 'design-b-compact-stepped',
              strategy: 'compact-stepped',
              title: 'Design B — Compact Stepped Building',
              buildingType: input.buildingType,
              floors: floorsB,
              metrics: metricsB,
              regulatoryReport: regB,
              assessment: assessB,
              explanation:
                'Three-storey stepped massing with reduced ground coverage and progressive upper-level setbacks.',
              assumptions: [
                `Zone: ${input.zoneCode} (${input.zoneProvenance})`,
                `Road width provenance: ${input.roadWidthProvenance}`,
              ],
            });
          }
        }
      }
    }
  }

  if (alternatives.length === 0) {
    return {
      status: 'INFEASIBLE',
      alternatives: [],
      diversity: null,
      missingInfo: [],
      warnings: ['No valid building alternative fits within envelope and open-space constraints.'],
    };
  }

  const diversity =
    alternatives.length >= 2
      ? evaluateDesignDiversity(alternatives[0]!, alternatives[1]!)
      : null;

  const finalAlternatives =
    diversity && !diversity.isDiverse ? [alternatives[0]!] : alternatives;

  return {
    status: 'READY',
    alternatives: finalAlternatives,
    diversity,
    missingInfo: [],
    warnings:
      finalAlternatives.length === 1
        ? [
            diversity && !diversity.isDiverse
              ? 'Second alternative omitted because it was not sufficiently distinct.'
              : 'Only one distinct building alternative could be generated for this site.',
          ]
        : [],
  };
}
