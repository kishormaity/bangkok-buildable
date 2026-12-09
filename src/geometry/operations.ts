import BufferOp from 'jsts/org/locationtech/jts/operation/buffer/BufferOp';
import BufferParameters from 'jsts/org/locationtech/jts/operation/buffer/BufferParameters';
import OverlayOp from 'jsts/org/locationtech/jts/operation/overlay/OverlayOp';
import RelateOp from 'jsts/org/locationtech/jts/operation/relate/RelateOp';
import {
  geometryFactory,
  jtsToMetricGeometry,
  metricGeometryToJts,
  metricPointToJtsCoordinate,
} from './jstsAdapter';
import {
  metricPoint,
  type GeometryResult,
  type MetricGeometry,
  type MetricMultiPolygon,
  type MetricPoint,
  type MetricPolygon,
} from './types';

export function polygonArea(geom: MetricGeometry): number {
  return metricGeometryToJts(geom).getArea();
}

export function polygonPerimeter(geom: MetricGeometry): number {
  return metricGeometryToJts(geom).getLength();
}

export function pointToSegmentDistance(
  pt: MetricPoint,
  segStart: MetricPoint,
  segEnd: MetricPoint,
): number {
  const dx = segEnd[0] - segStart[0];
  const dy = segEnd[1] - segStart[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(pt[0] - segStart[0], pt[1] - segStart[1]);
  }
  const t = Math.max(
    0,
    Math.min(1, ((pt[0] - segStart[0]) * dx + (pt[1] - segStart[1]) * dy) / lenSq),
  );
  const projX = segStart[0] + t * dx;
  const projY = segStart[1] + t * dy;
  return Math.hypot(pt[0] - projX, pt[1] - projY);
}

export function pointDistanceToGeometry(
  pt: MetricPoint,
  geom: MetricGeometry,
): number {
  const jtsPt = geometryFactory.createPoint(metricPointToJtsCoordinate(pt));
  return metricGeometryToJts(geom).distance(jtsPt);
}

export function polygonContains(
  outer: MetricGeometry,
  inner: MetricGeometry,
): boolean {
  return RelateOp.contains(metricGeometryToJts(outer), metricGeometryToJts(inner));
}

export function polygonIntersection(
  a: MetricGeometry,
  b: MetricGeometry,
): GeometryResult<MetricGeometry | null> {
  try {
    const res = OverlayOp.overlayOp(
      metricGeometryToJts(a),
      metricGeometryToJts(b),
      OverlayOp.INTERSECTION,
    );
    return { ok: true, value: jtsToMetricGeometry(res) };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Intersection failed.',
      },
    };
  }
}

export function polygonDifference(
  a: MetricGeometry,
  b: MetricGeometry,
): GeometryResult<MetricGeometry | null> {
  try {
    const res = OverlayOp.overlayOp(
      metricGeometryToJts(a),
      metricGeometryToJts(b),
      OverlayOp.DIFFERENCE,
    );
    return { ok: true, value: jtsToMetricGeometry(res) };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Difference failed.',
      },
    };
  }
}

export function inwardMitredSetback(
  geom: MetricGeometry,
  distanceMetres: number,
  mitreLimit = 5.0,
): GeometryResult<MetricGeometry | null> {
  if (!Number.isFinite(distanceMetres) || distanceMetres < 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PARAMETER',
        message: 'Setback distance must be a finite non-negative number.',
        details: { distanceMetres },
      },
    };
  }
  if (distanceMetres === 0) {
    return { ok: true, value: geom };
  }

  try {
    const params = new BufferParameters();
    params.setEndCapStyle(BufferParameters.CAP_FLAT);
    params.setJoinStyle(BufferParameters.JOIN_MITRE);
    params.setMitreLimit(mitreLimit);

    const buffered = BufferOp.bufferOp(
      metricGeometryToJts(geom),
      -distanceMetres,
      params,
    );
    return { ok: true, value: jtsToMetricGeometry(buffered) };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Inward setback failed.',
      },
    };
  }
}

export function isEmptyGeometry(geom: MetricGeometry | null): boolean {
  if (!geom) return true;
  return metricGeometryToJts(geom).isEmpty();
}

export function extractMultiPolygonComponents(
  geom: MetricGeometry | null,
): MetricPolygon[] {
  if (!geom) return [];
  if (geom.type === 'Polygon') {
    return [geom];
  }
  return (geom as MetricMultiPolygon).coordinates.map((coords) => ({
    type: 'Polygon',
    coordinates: coords,
  }));
}

export function pointToLineDistance(
  pt: MetricPoint,
  lineA: MetricPoint,
  lineB: MetricPoint,
): number {
  const dx = lineB[0] - lineA[0];
  const dy = lineB[1] - lineA[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return Math.hypot(pt[0] - lineA[0], pt[1] - lineA[1]);
  }
  return Math.abs(dy * pt[0] - dx * pt[1] + lineB[0] * lineA[1] - lineB[1] * lineA[0]) / len;
}

export function polygonUnion(
  a: MetricGeometry,
  b: MetricGeometry,
): GeometryResult<MetricGeometry | null> {
  try {
    const res = OverlayOp.overlayOp(
      metricGeometryToJts(a),
      metricGeometryToJts(b),
      OverlayOp.UNION,
    );
    return { ok: true, value: jtsToMetricGeometry(res) };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Union failed.',
      },
    };
  }
}

export function polygonSymmetricDifference(
  a: MetricGeometry,
  b: MetricGeometry,
): GeometryResult<MetricGeometry | null> {
  try {
    const res = OverlayOp.overlayOp(
      metricGeometryToJts(a),
      metricGeometryToJts(b),
      OverlayOp.SYMDIFFERENCE,
    );
    return { ok: true, value: jtsToMetricGeometry(res) };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Symmetric difference failed.',
      },
    };
  }
}

export function minDistanceToSegment(
  geom: MetricGeometry,
  segStart: MetricPoint,
  segEnd: MetricPoint,
): number {
  const coords = metricGeometryToJts(geom).getCoordinates();
  let minDist = Infinity;
  for (const c of coords) {
    const d = pointToSegmentDistance(metricPoint(c.x, c.y), segStart, segEnd);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function orient2d(a: MetricPoint, b: MetricPoint, c: MetricPoint): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(p: MetricPoint, a: MetricPoint, b: MetricPoint): boolean {
  return (
    p[0] >= Math.min(a[0], b[0]) - 1e-12 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-12 &&
    p[1] <= Math.max(a[1], b[1]) + 1e-12
  );
}

function segmentsIntersect2d(
  a1: MetricPoint,
  a2: MetricPoint,
  b1: MetricPoint,
  b2: MetricPoint,
): boolean {
  const o1 = orient2d(a1, a2, b1);
  const o2 = orient2d(a1, a2, b2);
  const o3 = orient2d(b1, b2, a1);
  const o4 = orient2d(b1, b2, a2);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (Math.abs(o1) <= 1e-12 && onSegment(b1, a1, a2)) return true;
  if (Math.abs(o2) <= 1e-12 && onSegment(b2, a1, a2)) return true;
  if (Math.abs(o3) <= 1e-12 && onSegment(a1, b1, b2)) return true;
  if (Math.abs(o4) <= 1e-12 && onSegment(a2, b1, b2)) return true;
  return false;
}

export function segmentToSegmentDistance(
  a1: MetricPoint,
  a2: MetricPoint,
  b1: MetricPoint,
  b2: MetricPoint,
): number {
  if (segmentsIntersect2d(a1, a2, b1, b2)) {
    return 0;
  }
  return Math.min(
    pointToSegmentDistance(a1, b1, b2),
    pointToSegmentDistance(a2, b1, b2),
    pointToSegmentDistance(b1, a1, a2),
    pointToSegmentDistance(b2, a1, a2),
  );
}

/**
 * Retains the portion of `geom` satisfying dot(p - refPoint, inwardNormal) >= minimumDistance.
 * Constructs a finite clipping rectangle from the input bounds + safe margin.
 */
export function halfPlaneClip(
  geom: MetricGeometry,
  refPoint: MetricPoint,
  inwardNormal: MetricPoint,
  minimumDistance: number,
): GeometryResult<MetricGeometry | null> {
  const nLen = Math.hypot(inwardNormal[0], inwardNormal[1]);
  if (!Number.isFinite(nLen) || nLen < 1e-12) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PARAMETER',
        message: 'Inward normal must be a non-zero finite vector.',
      },
    };
  }
  if (!Number.isFinite(minimumDistance)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PARAMETER',
        message: 'minimumDistance must be finite.',
      },
    };
  }

  const nx = inwardNormal[0] / nLen;
  const ny = inwardNormal[1] / nLen;
  const tx = -ny;
  const ty = nx;

  const jtsGeom = metricGeometryToJts(geom);
  const coords = jtsGeom.getCoordinates();
  if (coords.length === 0) {
    return { ok: true, value: null };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of coords) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }

  const span = Math.max(maxX - minX, maxY - minY, 10) + Math.abs(minimumDistance) + 100;
  const ox = refPoint[0] + nx * minimumDistance;
  const oy = refPoint[1] + ny * minimumDistance;

  const p1 = metricPoint(ox - tx * span, oy - ty * span);
  const p2 = metricPoint(ox + tx * span, oy + ty * span);
  const p3 = metricPoint(ox + tx * span + nx * span, oy + ty * span + ny * span);
  const p4 = metricPoint(ox - tx * span + nx * span, oy - ty * span + ny * span);

  const clipPoly: MetricPolygon = {
    type: 'Polygon',
    coordinates: [[p1, p2, p3, p4, p1]],
  };

  return polygonIntersection(geom, clipPoly);
}
