import {
  geoPoint,
  geoToMetricPolygon,
  polygonArea,
  type GeoPolygon,
} from '../geometry';

export interface DemoPlotFeature {
  readonly type: 'Feature';
  readonly properties: {
    readonly id: string;
    readonly name: string;
    readonly zone: string;
    readonly boundaryType: 'illustrative';
    readonly frontageRoad: string;
  };
  readonly geometry: {
    readonly type: 'Polygon';
    readonly coordinates: readonly (readonly [number, number][])[];
  };
}

export const ASOK_DEMO_PLOT: DemoPlotFeature = {
  type: 'Feature',
  properties: {
    id: 'asok-demo-01',
    name: 'Asok Montri Demonstration Plot',
    zone: 'พ.5-3',
    boundaryType: 'illustrative',
    frontageRoad: 'Asok Montri Road',
  },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [100.56174632, 13.73800301],
        [100.56204189, 13.73795486],
        [100.56207884, 13.73817157],
        [100.56178326, 13.73821972],
        [100.56174632, 13.73800301],
      ],
    ],
  },
};

export const INITIAL_CAMERA = {
  center: [100.56191, 13.73809] as [number, number],
  zoom: 17.8,
  pitch: 54,
  bearing: -18,
};

export function computeDemoPlotAreaM2(): number {
  const ring = ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [];
  const geoPoly: GeoPolygon = {
    type: 'Polygon',
    coordinates: [ring.map(([lon, lat]) => geoPoint(lon, lat))],
  };
  const metricPoly = geoToMetricPolygon(geoPoly);
  return polygonArea(metricPoly);
}
