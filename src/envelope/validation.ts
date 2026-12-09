import {
  extractMultiPolygonComponents,
  isEmptyGeometry,
  metricPoint,
  pointToSegmentDistance,
  polygonArea,
  polygonContains,
  polygonDifference,
  validateMetricMultiPolygon,
  validateMetricPolygon,
  type GeometryError,
  type MetricGeometry,
  type MetricPoint,
  type MetricPolygon,
  type MetricRing,
} from '../geometry';
import { minimumInwardDistanceForHeight } from '../regulations';
import type { FloorEnvelope, FrontageFrame } from './types';

export const VALIDATION_TOLERANCE_M = 1e-5;

function isContainedWithTolerance(outer: MetricGeometry, inner: MetricGeometry): boolean {
  try {
    if (polygonContains(outer, inner)) return true;
  } catch {
    // Fall through to difference check
  }
  const diff = polygonDifference(inner, outer);
  return diff.ok && (!diff.value || polygonArea(diff.value) < 1e-3);
}

function sampleRingPoints(ring: MetricRing): MetricPoint[] {
  const pts: MetricPoint[] = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    pts.push(a);
    pts.push(metricPoint((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  }
  return pts;
}

export function validateEnvelopeGeometry(
  metricPlot: MetricPolygon,
  buildableFootprint: MetricGeometry | null,
  floors: readonly FloorEnvelope[],
  frontageFrame?: FrontageFrame | null,
  frontSetbackM?: number | null,
  privateSetbackM?: number | null,
  heightModelWidthM?: number | null,
): GeometryError | null {
  if (!buildableFootprint || isEmptyGeometry(buildableFootprint)) {
    return null;
  }

  const validRes =
    buildableFootprint.type === 'Polygon'
      ? validateMetricPolygon(buildableFootprint)
      : validateMetricMultiPolygon(buildableFootprint);

  if (!validRes.ok) {
    return validRes.error;
  }

  if (polygonArea(buildableFootprint) < 0) {
    return { code: 'ZERO_AREA', message: 'Buildable footprint has negative area.' };
  }

  if (!isContainedWithTolerance(metricPlot, buildableFootprint)) {
    return {
      code: 'TOPOLOGY_ERROR',
      message: 'Buildable footprint is not contained within the plot.',
    };
  }

  // Independent boundary-segment clearance check
  if (
    typeof frontSetbackM === 'number' &&
    typeof privateSetbackM === 'number'
  ) {
    const comps = extractMultiPolygonComponents(buildableFootprint);
    const outer = metricPlot.coordinates[0];
    const frontageIdx = frontageFrame?.edgeIndex ?? null;

    for (const comp of comps) {
      for (const ring of comp.coordinates) {
        const pts = sampleRingPoints(ring);
        for (const pt of pts) {
          if (outer) {
            for (let i = 0; i < outer.length - 1; i++) {
              const req =
                frontageIdx !== null && i === frontageIdx
                  ? frontSetbackM
                  : privateSetbackM;
              const d = pointToSegmentDistance(pt, outer[i]!, outer[i + 1]!);
              if (d < req - VALIDATION_TOLERANCE_M) {
                return {
                  code: 'TOPOLOGY_ERROR',
                  message: `Retained footprint violates boundary #${i + 1} clearance (${d.toFixed(5)} m < ${req} m).`,
                };
              }
            }
          }
          for (let h = 1; h < metricPlot.coordinates.length; h++) {
            const hole = metricPlot.coordinates[h]!;
            for (let i = 0; i < hole.length - 1; i++) {
              const d = pointToSegmentDistance(pt, hole[i]!, hole[i + 1]!);
              if (d < privateSetbackM - VALIDATION_TOLERANCE_M) {
                return {
                  code: 'TOPOLOGY_ERROR',
                  message: `Retained footprint violates hole #${h} clearance (${d.toFixed(5)} m < ${privateSetbackM} m).`,
                };
              }
            }
          }
        }
      }
    }
  }

  for (let i = 0; i < floors.length; i++) {
    const f = floors[i]!;
    if (!f.geometry || isEmptyGeometry(f.geometry)) continue;
    if (!isContainedWithTolerance(buildableFootprint, f.geometry)) {
      return {
        code: 'TOPOLOGY_ERROR',
        message: `Floor ${f.floorNumber} is not contained within the horizontal buildable footprint.`,
      };
    }
    if (
      i > 0 &&
      floors[i - 1]!.geometry &&
      !isEmptyGeometry(floors[i - 1]!.geometry)
    ) {
      if (!isContainedWithTolerance(floors[i - 1]!.geometry!, f.geometry)) {
        return {
          code: 'TOPOLOGY_ERROR',
          message: `Floor ${f.floorNumber} is not contained within Floor ${i}.`,
        };
      }
    }
    if (frontageFrame && typeof heightModelWidthM === 'number') {
      const reqDist = minimumInwardDistanceForHeight(heightModelWidthM, f.topM);
      if (reqDist > 0) {
        for (const comp of extractMultiPolygonComponents(f.geometry)) {
          for (const pt of comp.coordinates[0] ?? []) {
            const d = frontageFrame.signedInwardDistance(pt);
            if (d < reqDist - VALIDATION_TOLERANCE_M) {
              return {
                code: 'TOPOLOGY_ERROR',
                message: `Floor ${f.floorNumber} violates road-height plane (${d.toFixed(5)} m < ${reqDist} m).`,
              };
            }
          }
        }
      }
    }
  }

  return null;
}
