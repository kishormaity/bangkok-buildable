import {
  COORDINATE_TOLERANCE_M,
  metricPoint,
  type MetricPoint,
  type MetricPolygon,
  type MetricRing,
} from '../geometry';
import type { FrontageFrame } from './types';

function pointInRing(pt: MetricPoint, ring: MetricRing): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(pt: MetricPoint, poly: MetricPolygon): boolean {
  const outer = poly.coordinates[0];
  if (!outer || !pointInRing(pt, outer)) return false;
  for (let i = 1; i < poly.coordinates.length; i++) {
    if (pointInRing(pt, poly.coordinates[i]!)) return false;
  }
  return true;
}

/**
 * Builds a winding-independent FrontageFrame for `edgeIndex` of `metricPlot`.
 * Uses local interior point-in-polygon checks rather than centroid.
 */
export function buildFrontageFrame(
  metricPlot: MetricPolygon,
  edgeIndex: number,
): FrontageFrame | null {
  const outer = metricPlot.coordinates[0];
  if (!outer || edgeIndex < 0 || edgeIndex >= outer.length - 1) {
    return null;
  }

  const start = outer[edgeIndex]!;
  const end = outer[edgeIndex + 1]!;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthM = Math.hypot(dx, dy);

  if (!Number.isFinite(lengthM) || lengthM <= COORDINATE_TOLERANCE_M) {
    return null;
  }

  const tx = dx / lengthM;
  const ty = dy / lengthM;
  const unitTangent = metricPoint(tx, ty);

  const midX = (start[0] + end[0]) / 2;
  const midY = (start[1] + end[1]) / 2;

  // Test both candidate normals with a small inward step
  const nLeft = metricPoint(-ty, tx);
  const nRight = metricPoint(ty, -tx);
  const step = Math.min(0.05, lengthM * 0.1);

  const leftInside = pointInPolygon(
    metricPoint(midX + nLeft[0] * step, midY + nLeft[1] * step),
    metricPlot,
  );
  const rightInside = pointInPolygon(
    metricPoint(midX + nRight[0] * step, midY + nRight[1] * step),
    metricPlot,
  );
  if (!leftInside && !rightInside) {
    return null;
  }
  const unitInwardNormal = leftInside ? nLeft : nRight;

  const signedInwardDistance = (pt: MetricPoint): number =>
    (pt[0] - start[0]) * unitInwardNormal[0] +
    (pt[1] - start[1]) * unitInwardNormal[1];

  return {
    edgeIndex,
    start,
    end,
    lengthM,
    unitTangent,
    unitInwardNormal,
    signedInwardDistance,
  };
}
