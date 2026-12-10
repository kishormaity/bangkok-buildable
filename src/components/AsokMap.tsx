import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { INITIAL_CAMERA } from '../data/demoSite';
import type { BuildingProperties, LoadedSiteData } from '../data/siteData';
import { metricGeometryToGeoJson, type EnvelopeResult } from '../envelope';
import type { DesignAlternative } from '../design';
import type { InteractionMode, LogicalRoadGroup } from '../scenario';

export interface AsokMapProps {
  siteData: LoadedSiteData;
  roadGroups: readonly LogicalRoadGroup[];
  plot: GeoJSON.Polygon | null;
  envelope: EnvelopeResult;
  activeDesign: DesignAlternative | null;
  displayMode: 'envelope' | 'design-a' | 'design-b';
  mode: InteractionMode;
  selectedRoadId: string | null;
  selectedEdgeIndex: number | null;
  viewMode: '3d' | '2d';
  contextVisible: boolean;
  setbacksVisible: boolean;
  envelopeVisible: boolean;
  onCommitPlot: (plot: GeoJSON.Polygon) => void;
  onCancelDraw: () => void;
  onSelectBuilding: (building: BuildingProperties | null) => void;
  mapRefOut: React.MutableRefObject<maplibregl.Map | null>;
}

export const DESIGN_COLORS = {
  'broad-block': '#c33468',
  'compact-stepped': '#94a3b8',
} as const;

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export function AsokMap({
  siteData,
  roadGroups,
  plot,
  envelope,
  activeDesign,
  displayMode,
  mode,
  selectedRoadId,
  selectedEdgeIndex,
  viewMode,
  contextVisible,
  setbacksVisible,
  envelopeVisible,
  onCommitPlot,
  onCancelDraw,
  onSelectBuilding,
  mapRefOut,
}: AsokMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [styleReady, setStyleReady] = useState(false);

  const onCommitPlotRef = useRef(onCommitPlot);
  onCommitPlotRef.current = onCommitPlot;
  const onCancelDrawRef = useRef(onCancelDraw);
  onCancelDrawRef.current = onCancelDraw;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const prevModeRef = useRef<InteractionMode>('view');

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

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, showZoom: false }),
      'bottom-left',
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }),
      'bottom-left',
    );

    map.on('error', (e: maplibregl.ErrorEvent) => {
      if (e.error) {
        setMapError(`Map rendering error: ${e.error.message}`);
      }
    });

    map.on('load', () => {
      if (!map) return;

      map.addSource('roads', { type: 'geojson', data: siteData.roads });
      map.addSource('buildings', { type: 'geojson', data: siteData.buildings });
      map.addSource('active-plot', { type: 'geojson', data: EMPTY_FC });
      map.addSource('active-plot-corners', { type: 'geojson', data: EMPTY_FC });
      map.addSource('selected-frontage-edge', { type: 'geojson', data: EMPTY_FC });
      map.addSource('setback-exclusion', { type: 'geojson', data: EMPTY_FC });
      map.addSource('buildable-footprint', { type: 'geojson', data: EMPTY_FC });
      map.addSource('envelope-3d', { type: 'geojson', data: EMPTY_FC });
      map.addSource('design-3d', { type: 'geojson', data: EMPTY_FC });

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
          'line-color': '#bdb7ac',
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

      map.addLayer({
        id: 'roads-selected-highlight',
        type: 'line',
        source: 'roads',
        filter: ['in', ['get', 'id'], ['literal', []]],
        paint: {
          'line-color': '#0284c7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 5, 18, 10],
          'line-opacity': 0.85,
        },
      });

      // Ground plot layers (below 3D buildings so ground polygon never floats over facades)
      map.addLayer({
        id: 'active-plot-fill',
        type: 'fill',
        source: 'active-plot',
        paint: {
          'fill-color': '#0d9488',
          'fill-opacity': 0.28,
        },
      });

      map.addLayer({
        id: 'active-plot-outline',
        type: 'line',
        source: 'active-plot',
        paint: {
          'line-color': '#0f766e',
          'line-width': 3,
        },
      });

      map.addLayer({
        id: 'selected-frontage-edge-line',
        type: 'line',
        source: 'selected-frontage-edge',
        paint: {
          'line-color': '#f59e0b',
          'line-width': 5,
        },
      });

      map.addLayer({
        id: 'active-plot-corners',
        type: 'circle',
        source: 'active-plot-corners',
        paint: {
          'circle-radius': 4.5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#0f766e',
          'circle-stroke-width': 2,
        },
      });

      map.addLayer({
        id: 'setback-exclusion-fill',
        type: 'fill',
        source: 'setback-exclusion',
        paint: {
          'fill-color': '#f59e0b',
          'fill-opacity': 0.2,
        },
      });

      map.addLayer({
        id: 'buildable-footprint-fill',
        type: 'fill',
        source: 'buildable-footprint',
        paint: {
          'fill-color': '#0284c7',
          'fill-opacity': 0.28,
        },
      });

      map.addLayer({
        id: 'buildable-footprint-outline',
        type: 'line',
        source: 'buildable-footprint',
        paint: {
          'line-color': '#0369a1',
          'line-width': 2,
        },
      });

      map.addLayer({
        id: 'envelope-3d-extrusion',
        type: 'fill-extrusion',
        source: 'envelope-3d',
        paint: {
          'fill-extrusion-color': '#0284c7',
          'fill-extrusion-height': ['get', 'topM'],
          'fill-extrusion-base': ['get', 'baseM'],
          'fill-extrusion-opacity': 0.42,
        },
      });

      map.addLayer({
        id: 'design-3d-extrusion',
        type: 'fill-extrusion',
        source: 'design-3d',
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'topM'],
          'fill-extrusion-base': ['get', 'baseM'],
          'fill-extrusion-opacity': 0.92,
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

      // Initialize Terra Draw
      try {
        const draw = new TerraDraw({
          adapter: new TerraDrawMapLibreGLAdapter({ map }),
          modes: [
            new TerraDrawPolygonMode(),
            new TerraDrawSelectMode({
              flags: {
                polygon: {
                  feature: {
                    draggable: true,
                    coordinates: {
                      midpoints: true,
                      draggable: true,
                      deletable: true,
                    },
                  },
                },
              },
            }),
          ],
        });
        draw.start();
        draw.on('finish', (id) => {
          const snapshot = draw.getSnapshot();
          const feat = snapshot.find((f) => f.id === id);
          if (feat && feat.geometry.type === 'Polygon') {
            onCommitPlotRef.current(feat.geometry as GeoJSON.Polygon);
          }
        });
        draw.on('change', (ids, type) => {
          if (type === 'update' && modeRef.current === 'edit') {
            const snapshot = draw.getSnapshot();
            const feat = snapshot.find((f) => ids.includes(f.id as string));
            if (feat && feat.geometry.type === 'Polygon') {
              onCommitPlotRef.current(feat.geometry as GeoJSON.Polygon);
            }
          }
        });
        drawRef.current = draw;
      } catch (err) {
        setMapError(
          err instanceof Error
            ? `Terra Draw initialization failed: ${err.message}`
            : 'Terra Draw initialization failed.',
        );
      }

      setStyleReady(true);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancelDrawRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const ro = new ResizeObserver(() => {
      map?.resize();
    });
    ro.observe(container);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      ro.disconnect();
      drawRef.current?.stop();
      drawRef.current = null;
      mapRefOut.current = null;
      setStyleReady(false);
      map?.remove();
    };
  }, [siteData, mapRefOut, onSelectBuilding]);

  // Sync active plot GeoJSON to MapLibre source
  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady) return;
    const plotSrc = map.getSource('active-plot') as
      | maplibregl.GeoJSONSource
      | undefined;
    const cornerSrc = map.getSource('active-plot-corners') as
      | maplibregl.GeoJSONSource
      | undefined;
    const edgeSrc = map.getSource('selected-frontage-edge') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!plotSrc || !cornerSrc || !edgeSrc) return;

    if (!plot || mode !== 'view') {
      plotSrc.setData(EMPTY_FC);
      cornerSrc.setData(EMPTY_FC);
      edgeSrc.setData(EMPTY_FC);
      return;
    }

    const ring = plot.coordinates[0] ?? [];
    if (
      selectedEdgeIndex !== null &&
      selectedEdgeIndex >= 0 &&
      selectedEdgeIndex < ring.length - 1
    ) {
      edgeSrc.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [ring[selectedEdgeIndex]!, ring[selectedEdgeIndex + 1]!],
        },
      });
    } else {
      edgeSrc.setData(EMPTY_FC);
    }

    plotSrc.setData({
      type: 'Feature',
      properties: {},
      geometry: plot,
    });
    cornerSrc.setData({
      type: 'FeatureCollection',
      features: (plot.coordinates[0] ?? []).slice(0, -1).map((coord, idx) => ({
        type: 'Feature',
        properties: { index: idx + 1 },
        geometry: { type: 'Point', coordinates: [...coord] },
      })),
    });
  }, [plot, mode, selectedEdgeIndex, styleReady, mapRefOut]);

  // Sync Terra Draw mode (only re-seed when transitioning into draw/edit/view)
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw || !styleReady) return;
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (mode === 'draw') {
      if (prevMode !== 'draw') {
        draw.clear();
        draw.setMode('polygon');
      }
    } else if (mode === 'edit' && plot) {
      if (prevMode !== 'edit') {
        draw.clear();
        const added = draw.addFeatures([
          {
            type: 'Feature',
            geometry: plot,
            properties: { mode: 'polygon' },
          },
        ]);
        draw.setMode('select');
        const firstId = added[0]?.id;
        if (firstId) {
          draw.selectFeature(firstId);
        }
      }
    } else {
      draw.clear();
      draw.setMode('static');
    }
  }, [mode, plot, styleReady]);

  // Sync selected road highlight
  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady || !map.getLayer('roads-selected-highlight')) return;
    const group = roadGroups.find((g) => g.logicalId === selectedRoadId);
    const wayIds = group ? [...group.wayIds] : [];
    map.setFilter('roads-selected-highlight', ['in', ['get', 'id'], ['literal', wayIds]]);
  }, [selectedRoadId, roadGroups, styleReady, mapRefOut]);

  // Sync envelope & setback GeoJSON sources
  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady) return;
    const setbackSrc = map.getSource('setback-exclusion') as
      | maplibregl.GeoJSONSource
      | undefined;
    const footprintSrc = map.getSource('buildable-footprint') as
      | maplibregl.GeoJSONSource
      | undefined;
    const env3dSrc = map.getSource('envelope-3d') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!setbackSrc || !footprintSrc || !env3dSrc) return;

    if (
      mode !== 'view' ||
      (envelope.status !== 'READY' && envelope.status !== 'ASSUMPTION_REQUIRED')
    ) {
      setbackSrc.setData(EMPTY_FC);
      footprintSrc.setData(EMPTY_FC);
      env3dSrc.setData(EMPTY_FC);
      return;
    }

    const exclGeo = metricGeometryToGeoJson(envelope.setbackExclusion);
    setbackSrc.setData(
      exclGeo
        ? { type: 'Feature', properties: {}, geometry: exclGeo }
        : EMPTY_FC,
    );

    const fpGeo = metricGeometryToGeoJson(envelope.buildableFootprint);
    footprintSrc.setData(
      fpGeo ? { type: 'Feature', properties: {}, geometry: fpGeo } : EMPTY_FC,
    );

    const floorFeatures: GeoJSON.Feature[] = [];
    for (const f of envelope.floors) {
      const g = metricGeometryToGeoJson(f.geometry);
      if (g) {
        floorFeatures.push({
          type: 'Feature',
          properties: { baseM: f.baseM, topM: f.topM, floor: f.floorNumber },
          geometry: g,
        });
      }
    }
    env3dSrc.setData({ type: 'FeatureCollection', features: floorFeatures });
  }, [envelope, mode, styleReady, mapRefOut]);

  // Sync Design A/B 3D GeoJSON source
  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady) return;
    const designSrc = map.getSource('design-3d') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!designSrc) return;

    if (mode !== 'view' || displayMode === 'envelope' || !activeDesign) {
      designSrc.setData(EMPTY_FC);
      return;
    }

    const color = DESIGN_COLORS[activeDesign.strategy];
    const features: GeoJSON.Feature[] = [];
    for (const f of activeDesign.floors) {
      const g = metricGeometryToGeoJson(f.polygon);
      if (g) {
        features.push({
          type: 'Feature',
          properties: { baseM: f.baseM, topM: f.topM, floor: f.floorNumber, color },
          geometry: g,
        });
      }
    }
    designSrc.setData({ type: 'FeatureCollection', features });
  }, [activeDesign, displayMode, mode, styleReady, mapRefOut]);

  // Sync 3D buildings, setbacks, envelope visibility & 2D/3D camera
  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady) return;
    if (map.getLayer('setback-exclusion-fill')) {
      map.setLayoutProperty(
        'setback-exclusion-fill',
        'visibility',
        setbacksVisible && mode === 'view' ? 'visible' : 'none',
      );
    }
    if (map.getLayer('buildable-footprint-fill')) {
      map.setLayoutProperty(
        'buildable-footprint-fill',
        'visibility',
        envelopeVisible && mode === 'view' ? 'visible' : 'none',
      );
      map.setLayoutProperty(
        'buildable-footprint-outline',
        'visibility',
        envelopeVisible && mode === 'view' ? 'visible' : 'none',
      );
    }
    if (map.getLayer('envelope-3d-extrusion')) {
      map.setLayoutProperty(
        'envelope-3d-extrusion',
        'visibility',
        envelopeVisible &&
          displayMode === 'envelope' &&
          viewMode === '3d' &&
          mode === 'view'
          ? 'visible'
          : 'none',
      );
    }
    if (map.getLayer('design-3d-extrusion')) {
      map.setLayoutProperty(
        'design-3d-extrusion',
        'visibility',
        displayMode !== 'envelope' && activeDesign && mode === 'view'
          ? 'visible'
          : 'none',
      );
    }
    if (map.getLayer('buildings-3d')) {
      map.setLayoutProperty(
        'buildings-3d',
        'visibility',
        contextVisible ? 'visible' : 'none',
      );
      map.setPaintProperty(
        'buildings-3d',
        'fill-extrusion-height',
        viewMode === '3d' ? ['get', 'heightM'] : 0,
      );
      map.setPaintProperty(
        'buildings-3d',
        'fill-extrusion-base',
        viewMode === '3d' ? ['get', 'baseHeightM'] : 0,
      );
      if (viewMode === '2d') {
        map.moveLayer('active-plot-fill');
        map.moveLayer('setback-exclusion-fill');
        map.moveLayer('buildable-footprint-fill');
        map.moveLayer('buildable-footprint-outline');
        map.moveLayer('active-plot-outline');
        map.moveLayer('selected-frontage-edge-line');
        map.moveLayer('active-plot-corners');
      } else {
        map.moveLayer('buildings-3d');
        map.moveLayer('envelope-3d-extrusion');
        map.moveLayer('design-3d-extrusion');
      }
    }
  }, [
    contextVisible,
    setbacksVisible,
    envelopeVisible,
    displayMode,
    activeDesign,
    viewMode,
    mode,
    styleReady,
    mapRefOut,
  ]);

  useEffect(() => {
    const map = mapRefOut.current;
    if (!map || !styleReady) return;
    map.easeTo({
      pitch: viewMode === '3d' ? INITIAL_CAMERA.pitch : 0,
      bearing: viewMode === '3d' ? INITIAL_CAMERA.bearing : 0,
      duration: 400,
    });
  }, [viewMode, styleReady, mapRefOut]);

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
