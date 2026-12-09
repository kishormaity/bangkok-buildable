/**
 * Coordinate tolerance in metres (EPSG:32647).
 */
export const COORDINATE_TOLERANCE_M = 0.01;

/**
 * Geographic point in WGS84 (EPSG:4326), GeoJSON order: [longitude, latitude].
 */
export type GeoPoint = readonly [lon: number, lat: number] & {
  readonly __brand?: 'GeoPoint';
};

/**
 * Metric point in WGS84 / UTM Zone 47N (EPSG:32647), units: [x_metres, y_metres].
 */
export type MetricPoint = readonly [x: number, y: number] & {
  readonly __brand?: 'MetricPoint';
};

export type GeoRing = readonly GeoPoint[];
export type MetricRing = readonly MetricPoint[];

export interface GeoPolygon {
  readonly type: 'Polygon';
  readonly coordinates: readonly GeoRing[];
}

export interface MetricPolygon {
  readonly type: 'Polygon';
  readonly coordinates: readonly MetricRing[];
}

export interface GeoMultiPolygon {
  readonly type: 'MultiPolygon';
  readonly coordinates: readonly (readonly GeoRing[])[];
}

export interface MetricMultiPolygon {
  readonly type: 'MultiPolygon';
  readonly coordinates: readonly (readonly MetricRing[])[];
}

export type MetricGeometry = MetricPolygon | MetricMultiPolygon;

export type GeometryErrorCode =
  | 'EMPTY_INPUT'
  | 'NON_FINITE_COORDINATE'
  | 'INSUFFICIENT_VERTICES'
  | 'DEGENERATE_RING'
  | 'ZERO_AREA'
  | 'SELF_INTERSECTION'
  | 'INVALID_HOLE'
  | 'INVALID_MULTIPOLYGON'
  | 'TOPOLOGY_ERROR'
  | 'INVALID_PARAMETER';

export interface GeometryError {
  readonly code: GeometryErrorCode;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export type GeometryResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: GeometryError };

export function geoPoint(lon: number, lat: number): GeoPoint {
  return [lon, lat] as unknown as GeoPoint;
}

export function metricPoint(x: number, y: number): MetricPoint {
  return [x, y] as unknown as MetricPoint;
}
