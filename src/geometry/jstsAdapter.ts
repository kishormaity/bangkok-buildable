import GeometryFactory from 'jsts/org/locationtech/jts/geom/GeometryFactory';
import Coordinate from 'jsts/org/locationtech/jts/geom/Coordinate';
import {
  metricPoint,
  type MetricGeometry,
  type MetricMultiPolygon,
  type MetricPoint,
  type MetricPolygon,
  type MetricRing,
} from './types';

export const geometryFactory = new GeometryFactory();

function ringToJtsLinearRing(ring: MetricRing) {
  const coords = ring.map((pt) => new Coordinate(pt[0], pt[1]));
  return geometryFactory.createLinearRing(coords);
}

export function metricPolygonToJts(poly: MetricPolygon) {
  const [shell, ...holes] = poly.coordinates;
  if (!shell) {
    return geometryFactory.createPolygon();
  }
  const jtsShell = ringToJtsLinearRing(shell);
  const jtsHoles = holes.map(ringToJtsLinearRing);
  return geometryFactory.createPolygon(jtsShell, jtsHoles);
}

export function metricMultiPolygonToJts(mp: MetricMultiPolygon) {
  const polys = mp.coordinates.map((coords) =>
    metricPolygonToJts({ type: 'Polygon', coordinates: coords }),
  );
  return geometryFactory.createMultiPolygon(polys);
}

export function metricGeometryToJts(geom: MetricGeometry) {
  return geom.type === 'Polygon'
    ? metricPolygonToJts(geom)
    : metricMultiPolygonToJts(geom);
}

function jtsRingToMetric(ring: { getCoordinates(): Array<{ x: number; y: number }> }): MetricRing {
  return ring.getCoordinates().map((c) => metricPoint(c.x, c.y));
}

export function jtsToMetricGeometry(geom: ReturnType<typeof metricGeometryToJts>): MetricGeometry | null {
  if (geom.isEmpty()) {
    return null;
  }
  const geomType = geom.getGeometryType();
  if (geomType === 'Polygon') {
    const rings: MetricRing[] = [jtsRingToMetric(geom.getExteriorRing())];
    const numHoles = geom.getNumInteriorRing();
    for (let i = 0; i < numHoles; i++) {
      rings.push(jtsRingToMetric(geom.getInteriorRingN(i)));
    }
    return { type: 'Polygon', coordinates: rings };
  }
  if (geomType === 'MultiPolygon') {
    const polys: MetricRing[][] = [];
    const n = geom.getNumGeometries();
    for (let i = 0; i < n; i++) {
      const sub = geom.getGeometryN(i);
      const rings: MetricRing[] = [jtsRingToMetric(sub.getExteriorRing())];
      const numHoles = sub.getNumInteriorRing();
      for (let h = 0; h < numHoles; h++) {
        rings.push(jtsRingToMetric(sub.getInteriorRingN(h)));
      }
      polys.push(rings);
    }
    return { type: 'MultiPolygon', coordinates: polys };
  }
  return null;
}

export function metricPointToJtsCoordinate(pt: MetricPoint) {
  return new Coordinate(pt[0], pt[1]);
}
