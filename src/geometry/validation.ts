import IsValidOp from 'jsts/org/locationtech/jts/operation/valid/IsValidOp';
import { metricMultiPolygonToJts, metricPolygonToJts } from './jstsAdapter';
import {
  COORDINATE_TOLERANCE_M,
  metricPoint,
  type GeometryResult,
  type MetricMultiPolygon,
  type MetricPoint,
  type MetricPolygon,
  type MetricRing,
} from './types';

function signedRingArea(ring: MetricRing): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function pointsEqual(a: MetricPoint, b: MetricPoint, tol = 1e-9): boolean {
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
}

/**
 * Normalizes a ring: removes consecutive duplicates, ensures closure,
 * and enforces CCW (outer) or CW (hole) winding.
 */
export function normalizeRing(
  ring: MetricRing,
  isHole: boolean,
): GeometryResult<MetricRing> {
  if (!ring || ring.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Ring has no coordinates.' },
    };
  }

  for (const pt of ring) {
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
      return {
        ok: false,
        error: {
          code: 'NON_FINITE_COORDINATE',
          message: 'Ring contains NaN or Infinite coordinate.',
          details: { point: pt },
        },
      };
    }
  }

  // Remove consecutive duplicates
  const deduped: MetricPoint[] = [];
  for (const pt of ring) {
    const prev = deduped[deduped.length - 1];
    if (!prev || !pointsEqual(prev, pt)) {
      deduped.push(metricPoint(pt[0], pt[1]));
    }
  }

  // Remove trailing point if it duplicates the first point before re-closing
  if (deduped.length > 1 && pointsEqual(deduped[0]!, deduped[deduped.length - 1]!)) {
    deduped.pop();
  }

  if (deduped.length < 3) {
    return {
      ok: false,
      error: {
        code: 'INSUFFICIENT_VERTICES',
        message: `Ring requires at least 3 distinct vertices, found ${deduped.length}.`,
        details: { distinctVertices: deduped.length },
      },
    };
  }

  // Close ring
  const closed: MetricPoint[] = [...deduped, deduped[0]!];
  const area = signedRingArea(closed);

  // Enforce CCW for outer ring (area > 0), CW for hole (area < 0)
  const needsReverse = isHole ? area > 0 : area < 0;
  const normalized = needsReverse ? [...closed].reverse() : closed;

  return { ok: true, value: normalized };
}

export function validateMetricPolygon(
  poly: MetricPolygon,
): GeometryResult<MetricPolygon> {
  if (!poly || !poly.coordinates || poly.coordinates.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Polygon has no rings.' },
    };
  }

  const normalizedRings: MetricRing[] = [];
  for (let i = 0; i < poly.coordinates.length; i++) {
    const ringRes = normalizeRing(poly.coordinates[i]!, i > 0);
    if (!ringRes.ok) {
      return ringRes;
    }
    normalizedRings.push(ringRes.value);
  }

  const normalizedPoly: MetricPolygon = {
    type: 'Polygon',
    coordinates: normalizedRings,
  };

  try {
    const jtsPoly = metricPolygonToJts(normalizedPoly);
    const validOp = new IsValidOp(jtsPoly);
    if (!validOp.isValid()) {
      const err = validOp.getValidationError();
      const msg = err ? err.getMessage() : 'Invalid polygon geometry.';
      const isHoleError = msg.toLowerCase().includes('hole');
      return {
        ok: false,
        error: {
          code: isHoleError ? 'INVALID_HOLE' : 'SELF_INTERSECTION',
          message: msg,
          details: err?.getCoordinate()
            ? { coordinate: err.getCoordinate() }
            : undefined,
        },
      };
    }
    const area = jtsPoly.getArea();
    if (area <= COORDINATE_TOLERANCE_M * COORDINATE_TOLERANCE_M) {
      return {
        ok: false,
        error: {
          code: 'ZERO_AREA',
          message: 'Polygon has zero or near-zero area.',
          details: { area },
        },
      };
    }
    return { ok: true, value: normalizedPoly };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'Topology validation failed.',
      },
    };
  }
}

export function validateMetricMultiPolygon(
  mp: MetricMultiPolygon,
): GeometryResult<MetricMultiPolygon> {
  if (!mp || !mp.coordinates || mp.coordinates.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'MultiPolygon has no polygons.' },
    };
  }

  const normalizedPolys: MetricRing[][] = [];
  for (const polyCoords of mp.coordinates) {
    const res = validateMetricPolygon({ type: 'Polygon', coordinates: polyCoords });
    if (!res.ok) {
      return res;
    }
    normalizedPolys.push([...res.value.coordinates]);
  }

  const normalizedMp: MetricMultiPolygon = {
    type: 'MultiPolygon',
    coordinates: normalizedPolys,
  };

  try {
    const jtsMp = metricMultiPolygonToJts(normalizedMp);
    const validOp = new IsValidOp(jtsMp);
    if (!validOp.isValid()) {
      const err = validOp.getValidationError();
      return {
        ok: false,
        error: {
          code: 'INVALID_MULTIPOLYGON',
          message: err ? err.getMessage() : 'Invalid MultiPolygon configuration.',
        },
      };
    }
    return { ok: true, value: normalizedMp };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'TOPOLOGY_ERROR',
        message: e instanceof Error ? e.message : 'MultiPolygon validation failed.',
      },
    };
  }
}
