import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { AsokMap } from './components/AsokMap';
import { computeDemoPlotAreaM2, INITIAL_CAMERA } from './data/demoSite';
import {
  loadProcessedSiteData,
  type BuildingProperties,
  type LoadedSiteData,
} from './data/siteData';

export function App() {
  const [siteData, setSiteData] = useState<LoadedSiteData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [contextVisible, setContextVisible] = useState(true);
  const [showProvenance, setShowProvenance] = useState(true);
  const [selectedBuilding, setSelectedBuilding] =
    useState<BuildingProperties | null>(null);

  const mapRef = useRef<maplibregl.Map | null>(null);

  const plotAreaM2 = useMemo(() => computeDemoPlotAreaM2(), []);

  useEffect(() => {
    let active = true;
    loadProcessedSiteData()
      .then((data) => {
        if (active) setSiteData(data);
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load site data.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleResetCamera = useCallback(() => {
    mapRef.current?.easeTo({
      center: INITIAL_CAMERA.center,
      zoom: INITIAL_CAMERA.zoom,
      pitch: viewMode === '3d' ? INITIAL_CAMERA.pitch : 0,
      bearing: viewMode === '3d' ? INITIAL_CAMERA.bearing : 0,
      duration: 500,
    });
  }, [viewMode]);

  if (loadError) {
    return (
      <div className="app-error" role="alert">
        <h1>Unable to Load Site Data</h1>
        <p>{loadError}</p>
        <p>Run <code>npm run data:prepare</code> and reload the page.</p>
      </div>
    );
  }

  if (!siteData) {
    return (
      <div className="app-loading">
        <p>Loading Asok Montri 3D site context…</p>
      </div>
    );
  }

  const hp = siteData.metadata.buildingStats.heightProvenance;

  return (
    <div className="workspace">
      <header className="top-bar">
        <div className="top-bar-title">
          <strong>Bangkok Buildable</strong>
          <span>Asok Montri Road · Watthana, Bangkok</span>
        </div>
        <button type="button" className="btn" onClick={handleResetCamera}>
          Reset View
        </button>
      </header>

      <AsokMap
        siteData={siteData}
        viewMode={viewMode}
        contextVisible={contextVisible}
        onSelectBuilding={setSelectedBuilding}
        mapRefOut={mapRef}
      />

      <aside className="site-panel" aria-label="Selected demonstration site">
        <h2>Asok Montri Demo Plot</h2>
        <p className="site-subtitle">Watthana, Bangkok · Scenario พ.5-3</p>
        <dl className="kv-list">
          <dt>Calculated Area</dt>
          <dd data-testid="plot-area">{plotAreaM2.toFixed(2)} m²</dd>
          <dt>Zone</dt>
          <dd>พ.5-3</dd>
          <dt>Frontage Road</dt>
          <dd>Asok Montri Road</dd>
          <dt>Road Width</dt>
          <dd>16.00–29.99 m (statutory)</dd>
        </dl>
        <span className="badge">Illustrative boundary (not surveyed)</span>
      </aside>

      <div className="map-controls" aria-label="Map controls">
        <button
          type="button"
          className="btn"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          className={`btn ${viewMode === '3d' ? 'active' : ''}`}
          onClick={() => setViewMode((m) => (m === '3d' ? '2d' : '3d'))}
        >
          {viewMode === '3d' ? '3D' : '2D'}
        </button>
        <button
          type="button"
          className={`btn ${contextVisible ? 'active' : ''}`}
          onClick={() => setContextVisible((v) => !v)}
        >
          {contextVisible ? 'Context: On' : 'Context: Off'}
        </button>
        <button
          type="button"
          className={`btn ${showProvenance ? 'active' : ''}`}
          onClick={() => setShowProvenance((v) => !v)}
        >
          Heights
        </button>
      </div>

      {showProvenance && (
        <section
          className="provenance-panel"
          aria-label="Building height provenance"
        >
          <h3>Surrounding Height Provenance</h3>
          <dl className="kv-list">
            <dt>OSM Tagged</dt>
            <dd>{hp.tagged}</dd>
            <dt>From Levels (3.2 m/lvl)</dt>
            <dd>{hp.levels}</dd>
            <dt>Fallback (9.0 m)</dt>
            <dd>{hp.estimated}</dd>
          </dl>
          <p className="provenance-note">
            Footprints from OpenStreetMap. Surrounding heights are illustrative
            context only.
          </p>
          {selectedBuilding && (
            <div className="selected-bldg">
              <strong>
                {selectedBuilding.nameEn ||
                  selectedBuilding.name ||
                  selectedBuilding.id}
              </strong>
              <div>
                Type: {selectedBuilding.buildingType} · Height:{' '}
                {selectedBuilding.heightM} m ({selectedBuilding.heightSource})
              </div>
            </div>
          )}
        </section>
      )}

      <div className="legend">
        <div className="legend-item">
          <span
            className="swatch"
            style={{ background: '#0d9488', border: '1px solid #0f766e' }}
          />
          <span>Demo Plot</span>
        </div>
        <div className="legend-item">
          <span
            className="swatch"
            style={{ background: '#d5d8dc', border: '1px solid #a8a29e' }}
          />
          <span>Existing Buildings</span>
        </div>
      </div>

      <div className="attribution">
        © OpenStreetMap contributors ·{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          ODbL
        </a>
      </div>
    </div>
  );
}
