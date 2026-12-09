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
import type {
  GeometryResult,
  MetricGeometry,
  MetricMultiPolygon,
  MetricPoint,
  MetricPolygon,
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
