import polygonClipping from 'polygon-clipping';
import {
  metricPoint,
  type MetricGeometry,
  type MetricPolygon,
  type MetricRing,
} from './types';

type PcRing = [number, number][];
type PcPolygon = PcRing[];
type PcMultiPolygon = PcPolygon[];

function snapCoord(v: number): number {
  return Math.round(v * 1e9) / 1e9;
}

function ringToPc(ring: MetricRing): PcRing {
  return ring.map(([x, y]) => [snapCoord(x), snapCoord(y)]);
}

export function metricPolygonToPc(poly: MetricPolygon): PcPolygon {
  return poly.coordinates.map(ringToPc);
}

export function pcMultiPolygonToMetric(
  mp: PcMultiPolygon,
): MetricGeometry | null {
  if (!mp || mp.length === 0) return null;
  if (mp.length === 1) {
    return {
      type: 'Polygon',
      coordinates: mp[0]!.map((ring) =>
        ring.map(([x, y]) => metricPoint(x, y)),
      ),
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: mp.map((poly) =>
      poly.map((ring) => ring.map(([x, y]) => metricPoint(x, y))),
    ),
  };
}

export function pcDifference(
  subject: MetricPolygon,
  clips: readonly MetricPolygon[],
): MetricGeometry | null {
  const subjPc = metricPolygonToPc(subject);
  const clipPcs = clips.map(metricPolygonToPc);
  const res = polygonClipping.difference(subjPc, ...clipPcs);
  return pcMultiPolygonToMetric(res as PcMultiPolygon);
}
