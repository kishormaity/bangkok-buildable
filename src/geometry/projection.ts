import proj4 from 'proj4';
import {
  geoPoint,
  metricPoint,
  type GeoMultiPolygon,
  type GeoPoint,
  type GeoPolygon,
  type GeoRing,
  type MetricMultiPolygon,
  type MetricPoint,
  type MetricPolygon,
  type MetricRing,
} from './types';

const EPSG_4326 = 'EPSG:4326';
const EPSG_32647 = '+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs +type=crs';

proj4.defs('EPSG:32647', EPSG_32647);

const toMetric = proj4(EPSG_4326, 'EPSG:32647');

export function geoToMetricPoint(pt: GeoPoint): MetricPoint {
  const [x, y] = toMetric.forward([pt[0], pt[1]]);
  return metricPoint(x, y);
}

export function metricToGeoPoint(pt: MetricPoint): GeoPoint {
  const [lon, lat] = toMetric.inverse([pt[0], pt[1]]);
  return geoPoint(lon, lat);
}

function geoRingToMetric(ring: GeoRing): MetricRing {
  return ring.map(geoToMetricPoint);
}

function metricRingToGeo(ring: MetricRing): GeoRing {
  return ring.map(metricToGeoPoint);
}

export function geoToMetricPolygon(poly: GeoPolygon): MetricPolygon {
  return {
    type: 'Polygon',
    coordinates: poly.coordinates.map(geoRingToMetric),
  };
}

export function metricToGeoPolygon(poly: MetricPolygon): GeoPolygon {
  return {
    type: 'Polygon',
    coordinates: poly.coordinates.map(metricRingToGeo),
  };
}

export function geoToMetricMultiPolygon(mp: GeoMultiPolygon): MetricMultiPolygon {
  return {
    type: 'MultiPolygon',
    coordinates: mp.coordinates.map((poly) => poly.map(geoRingToMetric)),
  };
}

export function metricToGeoMultiPolygon(mp: MetricMultiPolygon): GeoMultiPolygon {
  return {
    type: 'MultiPolygon',
    coordinates: mp.coordinates.map((poly) => poly.map(metricRingToGeo)),
  };
}
