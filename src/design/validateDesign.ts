import {
  polygonArea,
  polygonContains,
  polygonDifference,
  validateMetricPolygon,
  type MetricGeometry,
  type MetricPolygon,
} from '../geometry';
import { maximumHeightAtPoint, P5_3_PROFILE } from '../regulations';
import type { EnvelopeResult, FrontageFrame } from '../envelope';
import { measureDesignCandidate } from './measurements';
import type { DesignFloor } from './types';

const TOL = 1e-4;

function isContained(outer: MetricGeometry, inner: MetricGeometry): boolean {
  try {
    if (polygonContains(outer, inner)) return true;
  } catch {
    // fall through
  }
  const diff = polygonDifference(inner, outer);
  return diff.ok && (!diff.value || polygonArea(diff.value) < TOL);
}

export interface DesignValidationResult {
  readonly valid: boolean;
  readonly reasons: readonly string[];
}

export function validateDesignCandidate(
  metricPlot: MetricPolygon,
  envelope: EnvelopeResult,
  frontageFrame: FrontageFrame | null,
  floors: readonly DesignFloor[],
  frontSetbackM: number | null,
  privateSetbackM: number,
  heightModelWidthM: number | null,
): DesignValidationResult {
  const reasons: string[] = [];

  if (floors.length === 0) {
    reasons.push('Design has no floors.');
    return { valid: false, reasons };
  }

  if (floors.length > P5_3_PROFILE.productLimits.maxStoreys) {
    reasons.push(
      `Storey count (${floors.length}) exceeds ${P5_3_PROFILE.productLimits.maxStoreys} storey limit.`,
    );
  }

  // Validate floor sequence & elevations
  for (let i = 0; i < floors.length; i++) {
    const f = floors[i]!;
    if (f.floorNumber !== i + 1) {
      reasons.push(
        `Invalid floor numbering: expected ${i + 1}, got ${f.floorNumber}.`,
      );
    }
    if (!Number.isFinite(f.baseM) || !Number.isFinite(f.topM)) {
      reasons.push(`Floor ${f.floorNumber} has non-finite elevation.`);
    } else {
      if (i === 0 && Math.abs(f.baseM) > TOL) {
        reasons.push(`Ground floor base (${f.baseM} m) must be 0.`);
      }
      if (f.topM <= f.baseM + TOL) {
        reasons.push(`Floor ${f.floorNumber} top (${f.topM}) must exceed base (${f.baseM}).`);
      }
      if (i > 0 && Math.abs(f.baseM - floors[i - 1]!.topM) > TOL) {
        reasons.push(
          `Floor ${f.floorNumber} base (${f.baseM}) does not match Floor ${i} top (${floors[i - 1]!.topM}).`,
        );
      }
    }
  }

  // Validate individual floor polygons before calling measureDesignCandidate
  for (let i = 0; i < floors.length; i++) {
    const f = floors[i]!;
    const v = validateMetricPolygon(f.polygon);
    if (!v.ok) {
      reasons.push(`Floor ${f.floorNumber} polygon is invalid: ${v.error.message}`);
    }
  }
  if (reasons.length > 0) {
    return { valid: false, reasons };
  }

  // Recompute metrics directly from floor polygons (never trust supplied metrics)
  const metrics = measureDesignCandidate(metricPlot, frontageFrame, floors);

  if (metrics.totalGfaM2 > P5_3_PROFILE.productLimits.maxGfaM2 + TOL) {
    reasons.push(
      `Total GFA (${metrics.totalGfaM2.toFixed(2)} m²) exceeds 1,000 m² product limit.`,
    );
  }

  if (metrics.heightM > P5_3_PROFILE.productLimits.maxHeightM + TOL) {
    reasons.push(
      `Building height (${metrics.heightM.toFixed(2)} m) exceeds 10.5 m product limit.`,
    );
  }

  if (
    frontSetbackM !== null &&
    metrics.minFrontClearanceM < frontSetbackM - 1e-3
  ) {
    reasons.push(
      `Front clearance (${metrics.minFrontClearanceM.toFixed(3)} m) violates ${frontSetbackM} m.`,
    );
  }

  if (metrics.minPrivateClearanceM < privateSetbackM - 1e-3) {
    reasons.push(
      `Private clearance (${metrics.minPrivateClearanceM.toFixed(3)} m) violates ${privateSetbackM} m.`,
    );
  }

  if (
    metrics.minHoleClearanceM !== null &&
    metrics.minHoleClearanceM < privateSetbackM - 1e-3
  ) {
    reasons.push(
      `Hole clearance (${metrics.minHoleClearanceM.toFixed(3)} m) violates ${privateSetbackM} m.`,
    );
  }

  for (let i = 0; i < floors.length; i++) {
    const f = floors[i]!;
    const vRes = validateMetricPolygon(f.polygon);
    if (!vRes.ok) {
      reasons.push(`Floor ${f.floorNumber} invalid: ${vRes.error.message}`);
      continue;
    }

    if (!isContained(metricPlot, f.polygon)) {
      reasons.push(`Floor ${f.floorNumber} extends outside plot.`);
    }

    const envFloor = envelope.floors.find((ef) => ef.floorNumber === f.floorNumber);
    if (!envFloor?.geometry || !isContained(envFloor.geometry, f.polygon)) {
      reasons.push(
        `Floor ${f.floorNumber} extends outside its floor-specific envelope.`,
      );
    }

    if (i > 0 && !isContained(floors[i - 1]!.polygon, f.polygon)) {
      reasons.push(`Floor ${f.floorNumber} overhangs supporting Floor ${i}.`);
    }

    if (frontageFrame && heightModelWidthM !== null) {
      for (const pt of f.polygon.coordinates[0] ?? []) {
        const d = frontageFrame.signedInwardDistance(pt);
        if (d < -0.05) {
          reasons.push(
            `Floor ${f.floorNumber} extends behind straight-road frontage line (${d.toFixed(2)} m).`,
          );
          break;
        }
        const maxH = maximumHeightAtPoint(heightModelWidthM, Math.max(0, d));
        if (f.topM > maxH + 1e-3) {
          reasons.push(
            `Floor ${f.floorNumber} top (${f.topM} m) exceeds road-height limit (${maxH.toFixed(2)} m).`,
          );
          break;
        }
      }
    }
  }

  return { valid: reasons.length === 0, reasons };
}
