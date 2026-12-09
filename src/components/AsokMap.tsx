import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { ASOK_DEMO_PLOT, INITIAL_CAMERA } from '../data/demoSite';
import type { BuildingProperties, LoadedSiteData } from '../data/siteData';

export interface AsokMapProps {
  siteData: LoadedSiteData;
  viewMode: '3d' | '2d';
  contextVisible: boolean;
  onSelectBuilding: (building: BuildingProperties | null) => void;
  mapRefOut: React.MutableRefObject<maplibregl.Map | null>;
}

const DEMO_CORNERS_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: (ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [])
    .slice(0, -1)
    .map((coord, idx) => ({
      type: 'Feature',
      properties: { index: idx + 1 },
      geometry: { type: 'Point', coordinates: [...coord] },
    })),
};

export function AsokMap({
  siteData,
  viewMode,
  contextVisible,
  onSelectBuilding,
  mapRefOut,
}: AsokMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map | null = null;
    try {
      maplibregl.setWorkerUrl(workerUrl);
      map = new maplibregl.Map({
        container,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: 'background',
              type: 'background',
              paint: { 'background-color': '#f2f1ed' },
            },
          ],
        },
        center: INITIAL_CAMERA.center,
        zoom: INITIAL_CAMERA.zoom,
        pitch: INITIAL_CAMERA.pitch,
        bearing: INITIAL_CAMERA.bearing,
        maxBounds: [
          [100.557, 13.734],
          [100.565, 13.742],
        ],
        attributionControl: false,
      });
    } catch (err) {
      setMapError(
        err instanceof Error
          ? `Map initialization failed (WebGL may be unavailable): ${err.message}`
          : 'Map initialization failed.',
      );
      return;
    }

    mapRefOut.current = map;

    map.on('error', (e: maplibregl.ErrorEvent) => {
      if (e.error) {
        setMapError(`Map rendering error: ${e.error.message}`);
      }
    });

    map.on('load', () => {
      if (!map) return;

      map.addSource('roads', {
        type: 'geojson',
        data: siteData.roads,
      });

      map.addSource('buildings', {
        type: 'geojson',
        data: siteData.buildings,
      });

      map.addSource('demo-plot', {
        type: 'geojson',
        data: ASOK_DEMO_PLOT as unknown as GeoJSON.Feature,
      });

      map.addSource('demo-plot-corners', {
        type: 'geojson',
        data: DEMO_CORNERS_FC,
      });

      // Road hierarchy
      map.addLayer({
        id: 'roads-pedestrian',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'category'], 'pedestrian'],
        paint: {
          'line-color': '#d6d3cd',
          'line-width': 1.5,
          'line-dasharray': [2, 2],
        },
      });

      map.addLayer({
        id: 'roads-service',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'category'], 'service'],
        paint: {
          'line-color': '#e2dfd9',
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2, 18, 5],
        },
      });

      map.addLayer({
        id: 'roads-vehicular-casing',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'category'], 'vehicular'],
        paint: {
          'line-color': '#c9c4ba',
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 6, 18, 16],
        },
      });

      map.addLayer({
        id: 'roads-vehicular',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'category'], 'vehicular'],
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4, 18, 13],
        },
      });

      // Surrounding 3D buildings
      map.addLayer({
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'buildings',
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'heightSource'],
            'tagged',
            '#d5d8dc',
            'levels',
            '#e1e3e6',
            '#ebeae6',
          ],
          'fill-extrusion-height': ['get', 'heightM'],
          'fill-extrusion-base': ['get', 'baseHeightM'],
          'fill-extrusion-opacity': 0.92,
        },
      });

      // Demo plot fill & outline
      map.addLayer({
        id: 'demo-plot-fill',
        type: 'fill',
        source: 'demo-plot',
        paint: {
          'fill-color': '#0d9488',
          'fill-opacity': 0.24,
        },
      });

      map.addLayer({
        id: 'demo-plot-outline',
        type: 'line',
        source: 'demo-plot',
        paint: {
          'line-color': '#0f766e',
          'line-width': 3,
        },
      });

      map.addLayer({
        id: 'demo-plot-corners',
        type: 'circle',
        source: 'demo-plot-corners',
        paint: {
          'circle-radius': 4.5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#0f766e',
          'circle-stroke-width': 2,
        },
      });

      map.on('click', 'buildings-3d', (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        if (feat?.properties) {
          onSelectBuilding(feat.properties as unknown as BuildingProperties);
        }
      });

      map.on('mouseenter', 'buildings-3d', () => {
        map!.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'buildings-3d', () => {
        map!.getCanvas().style.cursor = '';
      });
    });

    const ro = new ResizeObserver(() => {
      map?.resize();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      mapRefOut.current = null;
      map?.remove();
    };
  }, [siteData, mapRefOut, onSelectBuilding]);

  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getLayer('buildings-3d')) {
      map.setLayoutProperty(
        'buildings-3d',
        'visibility',
        contextVisible ? 'visible' : 'none',
      );
    }
  }, [contextVisible, mapRefOut]);

  useEffect(() => {
    const map = mapRefOut.current;
    if (!map) return;
    map.easeTo({
      pitch: viewMode === '3d' ? INITIAL_CAMERA.pitch : 0,
      bearing: viewMode === '3d' ? INITIAL_CAMERA.bearing : 0,
      duration: 450,
    });
  }, [viewMode, mapRefOut]);

  if (mapError) {
    return (
      <div className="map-error" role="alert">
        <h2>Map Unavailable</h2>
        <p>{mapError}</p>
      </div>
    );
  }

  return <div ref={containerRef} className="map-canvas" data-testid="map-canvas" />;
}
