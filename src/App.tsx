import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type * as maplibregl from 'maplibre-gl';
import { AsokMap } from './components/AsokMap';
import { ComplianceChecklist } from './components/ComplianceChecklist';
import { CompareDesigns } from './components/CompareDesigns';
import { INITIAL_CAMERA } from './data/demoSite';
import {
  loadProcessedSiteData,
  type BuildingProperties,
  type LoadedSiteData,
} from './data/siteData';
import {
  createInitialScenario,
  createScenarioReducer,
  groupLogicalRoads,
  type BuildingType,
  type LegalAdjacency,
  type LogicalRoadGroup,
} from './scenario';
import {
  evaluateScenarioRegulations,
  PRIVATE_BOUNDARY_DESIGN_POLICY_M,
} from './regulations';
import { computeScenarioEnvelope } from './envelope';
import { generateScenarioDesigns } from './design';

function Workspace({
  siteData,
  roadGroups,
}: {
  siteData: LoadedSiteData;
  roadGroups: readonly LogicalRoadGroup[];
}) {
  const reducer = useMemo(() => createScenarioReducer(roadGroups), [roadGroups]);
  const [scenario, dispatch] = useReducer(
    reducer,
    roadGroups,
    createInitialScenario,
  );
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [contextVisible, setContextVisible] = useState(true);
  const [setbacksVisible, setSetbacksVisible] = useState(true);
  const [envelopeVisible, setEnvelopeVisible] = useState(true);
  const [selectedDesignId, setSelectedDesignId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'site' | 'designs' | 'compliance'>('site');
  const [showCompare, setShowCompare] = useState(false);
  const [showProvenance, setShowProvenance] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true,
  );
  const [selectedBuilding, setSelectedBuilding] =
    useState<BuildingProperties | null>(null);
  const prevSelectedDesignRef = useRef<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showCompare) {
        setShowCompare(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showCompare]);

  const mapRef = useRef<maplibregl.Map | null>(null);

  const handleEnterDraw = useCallback(() => {
    setViewMode('2d');
    dispatch({ type: 'SET_MODE', mode: 'draw' });
  }, []);

  const handleEnterEdit = useCallback(() => {
    if (!scenario.plot) return;
    setViewMode('2d');
    dispatch({ type: 'SET_MODE', mode: 'edit' });
  }, [scenario.plot]);

  const handleCancelDraw = useCallback(() => {
    dispatch({ type: 'SET_MODE', mode: 'view' });
  }, []);

  const handleCommitPlot = useCallback(
    (plot: GeoJSON.Polygon) => {
      dispatch({ type: 'COMMIT_PLOT', plot, isDemo: false });
      if (scenario.mode === 'draw') {
        dispatch({ type: 'SET_MODE', mode: 'view' });
      }
    },
    [scenario.mode],
  );

  const handleResetSite = useCallback(() => {
    dispatch({ type: 'RESET_SITE' });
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

  const hp = siteData.metadata.buildingStats.heightProvenance;
  const selectedRoad = scenario.roadCandidates.find(
    (c) => c.logicalId === scenario.selectedRoadId,
  );
  const regReport = useMemo(
    () => evaluateScenarioRegulations(scenario),
    [scenario],
  );
  const envelope = useMemo(
    () => computeScenarioEnvelope(scenario, regReport),
    [scenario, regReport],
  );
  const designResult = useMemo(
    () => generateScenarioDesigns(scenario, regReport, envelope),
    [scenario, regReport, envelope],
  );
  const designA =
    designResult.alternatives.find((a) => a.id === 'design-a-broad-block') ??
    null;
  const designB =
    designResult.alternatives.find((a) => a.id === 'design-b-compact-stepped') ??
    null;
  const activeDesign =
    designResult.alternatives.find((a) => a.id === selectedDesignId) ?? null;
  const displayMode: 'envelope' | 'design-a' | 'design-b' =
    activeDesign?.strategy === 'broad-block'
      ? 'design-a'
      : activeDesign?.strategy === 'compact-stepped'
        ? 'design-b'
        : 'envelope';

  useEffect(() => {
    if (selectedDesignId && !activeDesign) {
      setSelectedDesignId(null);
    }
  }, [selectedDesignId, activeDesign]);

  const handleFitToPlot = useCallback(() => {
    const ring = scenario.plot?.coordinates[0];
    if (!ring || ring.length === 0 || !mapRef.current) return;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of ring) {
      if (lon! < minLon) minLon = lon!;
      if (lat! < minLat) minLat = lat!;
      if (lon! > maxLon) maxLon = lon!;
      if (lat! > maxLat) maxLat = lat!;
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1366;
    const leftPad = vw > 768 && drawerOpen ? Math.min(360, Math.floor(vw * 0.35)) : 24;
    const rightPad = vw > 768 ? 90 : 24;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    mapRef.current.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      {
        padding: { top: 80, bottom: 60, left: leftPad, right: rightPad },
        maxZoom: 18.6,
        duration: reduced ? 0 : 450,
      },
    );
  }, [scenario.plot, drawerOpen]);

  useEffect(() => {
    const prev = prevSelectedDesignRef.current;
    prevSelectedDesignRef.current = selectedDesignId;
    if (prev === null && selectedDesignId !== null) {
      handleFitToPlot();
    }
  }, [selectedDesignId, handleFitToPlot]);

  const zoningLabel =
    scenario.zoningStatus === 'demo-scenario-p5-3'
      ? 'พ.5-3 (illustrative demo scenario)'
      : scenario.zoningStatus === 'unresolved-in-context'
        ? 'Unresolved (within OSM context)'
        : scenario.zoningStatus === 'outside-context'
          ? 'Unresolved (outside OSM context)'
          : 'No plot defined';

  return (
    <div className="workspace">
      <header className="top-bar">
        <div className="top-bar-brand">
          <div className="brand-mark" aria-hidden="true">B</div>
          <div className="top-bar-title">
            <strong>Bangkok Buildable</strong>
            <span>Asok Montri, Bangkok</span>
          </div>
        </div>
        <div className="top-bar-context">
          <span>{scenario.isDemoPlot ? 'พ.5-3 · Commercial (Assumed Demo)' : scenario.assumedZoneCode ? 'พ.5-3 · Commercial (User Assumed)' : 'Zoning Unresolved'}</span>
        </div>
        <div className="top-bar-actions">
          <button
            type="button"
            className="btn mobile-drawer-toggle"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            {drawerOpen ? 'Hide Panel' : 'Show Panel'}
          </button>
          <button
            type="button"
            className={`btn primary ${scenario.mode === 'draw' ? 'active' : ''}`}
            onClick={handleEnterDraw}
          >
            Draw Plot
          </button>
          <button
            type="button"
            className={`btn ${scenario.mode === 'edit' ? 'active' : ''}`}
            onClick={handleEnterEdit}
            disabled={!scenario.plot}
          >
            Edit Plot
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: 'DELETE_PLOT' })}
            disabled={!scenario.plot}
          >
            Delete Plot
          </button>
          <button type="button" className="btn" onClick={handleResetSite}>
            Reset Site
          </button>
          <div className="mode-group" role="group" aria-label="View dimension">
            <button
              type="button"
              className={`btn ${viewMode === '2d' ? 'active' : ''}`}
              onClick={() => setViewMode('2d')}
            >
              2D
            </button>
            <button
              type="button"
              className={`btn ${viewMode === '3d' ? 'active' : ''}`}
              onClick={() => setViewMode('3d')}
            >
              3D
            </button>
          </div>
        </div>
      </header>

      {scenario.mode !== 'view' && (
        <div className="mode-banner" role="status">
          {scenario.mode === 'draw'
            ? 'Drawing Mode: Click to place vertices, double-click or click first vertex to close. Press Esc to cancel.'
            : 'Edit Mode: Drag vertices or edge midpoints to reshape plot. Press Esc when done.'}
          <button
            type="button"
            className="btn"
            style={{ marginLeft: 10 }}
            onClick={handleCancelDraw}
          >
            Done / Cancel
          </button>
        </div>
      )}

      <AsokMap
        siteData={siteData}
        roadGroups={roadGroups}
        plot={scenario.plot}
        envelope={envelope}
        activeDesign={activeDesign}
        displayMode={displayMode}
        mode={scenario.mode}
        selectedRoadId={scenario.selectedRoadId}
        selectedEdgeIndex={selectedRoad?.closestEdgeIndex ?? null}
        viewMode={viewMode}
        contextVisible={contextVisible}
        setbacksVisible={setbacksVisible}
        envelopeVisible={envelopeVisible}
        onCommitPlot={handleCommitPlot}
        onCancelDraw={handleCancelDraw}
        onSelectBuilding={setSelectedBuilding}
        mapRefOut={mapRef}
      />

      <aside className={`site-panel ${drawerOpen ? '' : 'collapsed'}`} aria-label="Site scenario configuration">
        <div className="panel-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'site'}
            className={`btn ${activeTab === 'site' ? 'active' : ''}`}
            onClick={() => setActiveTab('site')}
          >
            Site
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'designs'}
            className={`btn ${activeTab === 'designs' ? 'active' : ''}`}
            onClick={() => setActiveTab('designs')}
          >
            Designs ({designResult.alternatives.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'compliance'}
            className={`btn ${activeTab === 'compliance' ? 'active' : ''}`}
            onClick={() => setActiveTab('compliance')}
          >
            Compliance
          </button>
        </div>

        {activeTab === 'site' && (
          <div>
            <h2>Site Scenario</h2>
            <p className="site-subtitle">{zoningLabel}</p>

        {!scenario.validation.isValid && scenario.validation.error && (
          <div className="validation-error" role="alert">
            <strong>Invalid Geometry ({scenario.validation.error.code}):</strong>{' '}
            {scenario.validation.error.message}
          </div>
        )}

        <dl className="kv-list">
          <dt>Plot Area</dt>
          <dd data-testid="plot-area">
            {scenario.validation.areaM2 !== null
              ? `${scenario.validation.areaM2.toFixed(2)} m²`
              : '—'}
          </dd>
          <dt>Perimeter</dt>
          <dd data-testid="plot-perimeter">
            {scenario.validation.perimeterM !== null
              ? `${scenario.validation.perimeterM.toFixed(2)} m`
              : '—'}
          </dd>
          <dt>Vertices</dt>
          <dd>{scenario.validation.vertexCount}</dd>
        </dl>

        <div className="field-group">
          <label htmlFor="building-type-select">Building Type</label>
          <select
            id="building-type-select"
            value={scenario.buildingType}
            onChange={(e) =>
              dispatch({
                type: 'SET_BUILDING_TYPE',
                buildingType: e.target.value as BuildingType,
              })
            }
          >
            <option value="office">Low-rise Office</option>
            <option value="condominium">Low-rise Residential Condominium</option>
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="frontage-road-select">
            Frontage Road ({scenario.roadCandidates.length} candidates)
          </label>
          {scenario.roadSelectionClearedByEdit && (
            <div className="field-warn">
              Plot edited: please reconfirm frontage road.
            </div>
          )}
          <select
            id="frontage-road-select"
            value={scenario.selectedRoadId ?? ''}
            onChange={(e) =>
              dispatch({
                type: 'SELECT_ROAD',
                logicalId: e.target.value || null,
              })
            }
          >
            <option value="">— Select frontage road —</option>
            {scenario.roadCandidates.map((c) => (
              <option key={c.logicalId} value={c.logicalId}>
                {c.displayName} ({c.minDistanceM.toFixed(1)} m, {c.category})
              </option>
            ))}
          </select>
          {selectedRoad && (
            <div className="field-hint">{selectedRoad.reason}</div>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="road-width-input">
            Legal Road-Width Scenario (m)
          </label>
          <div className="input-row">
            <input
              id="road-width-input"
              type="text"
              inputMode="decimal"
              placeholder={
                scenario.roadWidthRangeM
                  ? `Range ${scenario.roadWidthRangeM[0]}–${scenario.roadWidthRangeM[1]} m`
                  : 'Unknown'
              }
              value={scenario.roadWidthInput}
              onChange={(e) => {
                dispatch({
                  type: 'SET_ROAD_WIDTH',
                  rawValue: e.target.value,
                  provenance: 'scenario',
                });
              }}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                dispatch({ type: 'CLEAR_ROAD_WIDTH' });
              }}
            >
              Clear
            </button>
          </div>
          <div className="field-hint">
            Provenance:{' '}
            <strong>
              {scenario.roadWidthProvenance === 'statutory-range'
                ? 'Documented planning range'
                : scenario.roadWidthProvenance === 'scenario'
                  ? 'User scenario input'
                  : scenario.roadWidthProvenance === 'user-reported-survey'
                    ? 'User-reported survey'
                    : 'Unknown'}
            </strong>
            {scenario.roadWidthRangeM &&
              ` · Planning category: ${scenario.roadWidthRangeM[0]}–${scenario.roadWidthRangeM[1]} m`}
          </div>
          {scenario.roadWidthError && (
            <div className="field-error">{scenario.roadWidthError}</div>
          )}
          {scenario.roadWidthWarning && (
            <div className="field-warn">{scenario.roadWidthWarning}</div>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="adjacency-select">Legal Road Adjacency</label>
          <select
            id="adjacency-select"
            value={scenario.legalAdjacency}
            onChange={(e) =>
              dispatch({
                type: 'SET_LEGAL_ADJACENCY',
                legalAdjacency: e.target.value as LegalAdjacency,
              })
            }
          >
            <option value="unknown">Unknown</option>
            <option value="assumed-adjoining">Assumed adjoining public road</option>
            <option value="assumed-not-adjoining">
              Assumed not adjoining public road
            </option>
            <option value="user-reported-confirmed">
              User-reported confirmed adjacency
            </option>
          </select>
        </div>

        <span className="badge">
          {scenario.isDemoPlot
            ? 'Illustrative boundary (not surveyed)'
            : 'User-drawn boundary (unverified)'}
        </span>

        <div className="reg-section" aria-label="Regulatory limits">
          <h3>Regulatory Limits</h3>
          {!scenario.isDemoPlot && scenario.plot && (
            <label className="reg-assume">
              <input
                type="checkbox"
                checked={scenario.assumedZoneCode === 'พ.5-3'}
                onChange={(e) =>
                  dispatch({
                    type: 'SET_ASSUMED_ZONE',
                    zoneCode: e.target.checked ? 'พ.5-3' : null,
                  })
                }
              />{' '}
              Assume พ.5-3 scenario (unverified)
            </label>
          )}
          <dl className="kv-list">
            <dt>Max Zoning GFA (FAR 10)</dt>
            <dd data-testid="reg-max-gfa">
              {regReport.planningBudget.maximumZoningGFA !== null
                ? `${regReport.planningBudget.maximumZoningGFA.toFixed(2)} m²`
                : 'Unknown'}
            </dd>
            <dt>Min OSR / Planting</dt>
            <dd>
              {regReport.profile
                ? `${(regReport.profile.minOSR * 100).toFixed(0)}% / 1.5% GFA`
                : 'Unknown'}
            </dd>
            <dt>BMA Open Space</dt>
            <dd data-testid="reg-bma-os">
              {regReport.openSpaceBudget.requiredBmaOpenSpace !== null
                ? `${regReport.openSpaceBudget.requiredBmaOpenSpace.toFixed(2)} m²`
                : 'Unknown'}
            </dd>
            <dt>Front Setback Policy</dt>
            <dd data-testid="reg-front-setback">
              {regReport.roadSetbackM !== null
                ? `${regReport.roadSetbackM.toFixed(2)} m`
                : 'Unknown'}
            </dd>
            <dt>Private Boundary Policy</dt>
            <dd>{PRIVATE_BOUNDARY_DESIGN_POLICY_M.toFixed(2)} m</dd>
          </dl>
          <div className="field-hint">
            Design checks: <strong>Awaiting design</strong> (overall:{' '}
            {regReport.overallStatus})
          </div>
        </div>

        <div className="reg-section" aria-label="Buildable envelope summary">
          <h3>Buildable Envelope — Modeled</h3>
          <dl className="kv-list">
            <dt>Status</dt>
            <dd data-testid="envelope-status" data-status={envelope.status}>
              {envelope.status === 'INFEASIBLE'
                ? 'No buildable area remains after setbacks'
                : envelope.status === 'MISSING_FRONTAGE'
                  ? 'Select a frontage road'
                  : envelope.status === 'ASSUMPTION_REQUIRED'
                    ? 'Assumptions required'
                    : envelope.status === 'GEOMETRY_ERROR'
                      ? 'Boundary could not be processed'
                      : envelope.status === 'UNSUPPORTED'
                        ? 'Access configuration unsupported'
                        : envelope.status === 'INVALID_PLOT'
                          ? 'Invalid plot geometry'
                          : 'Ready'}
            </dd>
            <dt>Buildable Footprint</dt>
            <dd data-testid="envelope-area">
              {envelope.buildableAreaM2 > 0
                ? `${envelope.buildableAreaM2.toFixed(2)} m²`
                : '—'}
            </dd>
            <dt>Excluded Setback</dt>
            <dd data-testid="envelope-excluded">
              {envelope.excludedAreaM2 !== null
                ? `${envelope.excludedAreaM2.toFixed(2)} m²`
                : 'Unknown'}
            </dd>
            <dt>Coverage</dt>
            <dd>
              {envelope.buildableAreaM2 > 0
                ? `${(envelope.coverageRatio * 100).toFixed(1)}%`
                : '—'}
            </dd>
            <dt>Floors / Potential</dt>
            <dd data-testid="envelope-potential">
              {envelope.floors.filter((f) => f.areaM2 > 0).length} /{' '}
              {envelope.geometricFloorAreaPotentialM2 > 0
                ? `${envelope.geometricFloorAreaPotentialM2.toFixed(2)} m²`
                : '—'}
            </dd>
            <dt>Components</dt>
            <dd>{envelope.componentCount}</dd>
          </dl>
          {envelope.missingInfo.length > 0 && (
            <div className="field-warn">
              Missing: {envelope.missingInfo.join(', ')}
            </div>
          )}
          {envelope.warnings.length > 0 && (
            <div className="field-warn">{envelope.warnings.join(' ')}</div>
          )}
          {designResult.alternatives.length > 0 && (
            <button
              type="button"
              className="btn primary"
              style={{ width: '100%', marginTop: 10 }}
              onClick={() => setActiveTab('designs')}
            >
              Explore {designResult.alternatives.length} designs
            </button>
          )}
        </div>
          </div>
        )}

        {activeTab === 'designs' && (
          <div className="reg-section" style={{ borderTop: 'none', marginTop: 0, paddingTop: 0 }} aria-label="Building design alternatives">
            <div className="mode-group" style={{ marginLeft: 0, marginBottom: 8 }}>
              <button
                type="button"
                className={`btn ${selectedDesignId === null ? 'active' : ''}`}
                onClick={() => setSelectedDesignId(null)}
              >
                Envelope
              </button>
              <button
                type="button"
                className={`btn ${selectedDesignId === 'design-a-broad-block' ? 'active' : ''}`}
                onClick={() => setSelectedDesignId('design-a-broad-block')}
                disabled={!designA}
              >
                Design A
              </button>
              <button
                type="button"
                className={`btn ${selectedDesignId === 'design-b-compact-stepped' ? 'active' : ''}`}
                onClick={() => setSelectedDesignId('design-b-compact-stepped')}
                disabled={!designB}
              >
                Design B
              </button>
            </div>
            <button
              type="button"
              className="btn"
              style={{ width: '100%', marginBottom: 8 }}
              onClick={() => setShowCompare(true)}
              disabled={designResult.alternatives.length < 2}
            >
              Compare Designs
            </button>
            {activeDesign ? (
              <div data-testid="active-design-panel">
                <div className="field-hint" style={{ marginBottom: 4 }}>
                  <strong>{activeDesign.title}</strong>
                </div>
                <dl className="kv-list">
                  <dt>Storeys / Height</dt>
                  <dd data-testid="design-height">
                    {activeDesign.metrics.storeys} / {activeDesign.metrics.heightM.toFixed(1)} m
                  </dd>
                  <dt>Ground Footprint</dt>
                  <dd data-testid="design-footprint">
                    {activeDesign.metrics.groundFootprintM2.toFixed(2)} m²
                  </dd>
                  <dt>Total GFA</dt>
                  <dd data-testid="design-gfa">
                    {activeDesign.metrics.totalGfaM2.toFixed(2)} m²
                  </dd>
                  <dt>Uncovered Ground</dt>
                  <dd data-testid="design-uncovered">
                    {activeDesign.metrics.uncoveredGroundM2.toFixed(2)} m²
                  </dd>
                  <dt>FAR / Coverage</dt>
                  <dd>
                    {activeDesign.metrics.farUsed.toFixed(2)} /{' '}
                    {(activeDesign.metrics.groundCoverageRatio * 100).toFixed(1)}%
                  </dd>
                </dl>
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() => setActiveTab('compliance')}
                >
                  Open Compliance Checklist
                </button>
              </div>
            ) : (
              <div className="field-hint">
                {designResult.status === 'READY'
                  ? 'Select Design A or Design B to inspect 3D massing and metrics.'
                  : designResult.warnings[0] ||
                    designResult.missingInfo[0] ||
                    'Design generation blocked.'}
              </div>
            )}
          </div>
        )}

        {activeTab === 'compliance' && (
          <div>
            {activeDesign ? (
              <ComplianceChecklist design={activeDesign} />
            ) : (
              <div className="field-hint">
                Select Design A or Design B in the Designs tab to inspect its
                per-design regulatory checklist.
              </div>
            )}
          </div>
        )}
      </aside>

      {showCompare && (
        <CompareDesigns
          designA={designA ?? undefined}
          designB={designB ?? undefined}
          diversity={designResult.diversity}
          onSelectDesign={(id) => {
            setSelectedDesignId(id);
            setViewMode('3d');
            setActiveTab('designs');
            handleFitToPlot();
          }}
          onClose={() => setShowCompare(false)}
        />
      )}

      <div className="active-metrics-hud" aria-label="Active metrics">
        {activeDesign ? (
          <>
            <div className="hud-item">
              <span>Total GFA</span>
              <strong>{activeDesign.metrics.totalGfaM2.toFixed(2)} m²</strong>
            </div>
            <div className="hud-item">
              <span>Storeys / Height</span>
              <strong>{activeDesign.metrics.storeys} / {activeDesign.metrics.heightM.toFixed(1)} m</strong>
            </div>
            <div className="hud-item">
              <span>Uncovered</span>
              <strong>{activeDesign.metrics.uncoveredGroundM2.toFixed(2)} m²</strong>
            </div>
          </>
        ) : (
          <>
            <div className="hud-item">
              <span>Plot Area</span>
              <strong>{scenario.validation.areaM2 !== null ? `${scenario.validation.areaM2.toFixed(2)} m²` : '—'}</strong>
            </div>
            <div className="hud-item">
              <span>Buildable</span>
              <strong>{envelope.buildableAreaM2 > 0 ? `${envelope.buildableAreaM2.toFixed(2)} m²` : '—'}</strong>
            </div>
            <div className="hud-item">
              <span>Coverage</span>
              <strong>{envelope.buildableAreaM2 > 0 ? `${(envelope.coverageRatio * 100).toFixed(1)}%` : '—'}</strong>
            </div>
          </>
        )}
      </div>

      <div className="map-legend" aria-label="Map legend" data-testid="map-legend">
        <div className="legend-item">
          <span className="swatch" style={{ background: '#0d9488' }} />
          <span>Selected Plot</span>
        </div>
        {scenario.selectedRoadId && (
          <div className="legend-item">
            <span className="swatch" style={{ background: '#f59e0b' }} />
            <span>Frontage / Setbacks</span>
          </div>
        )}
        {envelopeVisible && scenario.mode === 'view' && (
          <div className="legend-item">
            <span className="swatch" style={{ background: '#0284c7' }} />
            <span>Buildable Envelope</span>
          </div>
        )}
        {activeDesign && scenario.mode === 'view' && (
          <div className="legend-item">
            <span
              className="swatch"
              style={{
                background:
                  activeDesign.strategy === 'broad-block'
                    ? '#e7dfd3'
                    : '#94a3b8',
                border: '1px solid #d6d3cd',
              }}
            />
            <span>
              {activeDesign.strategy === 'broad-block'
                ? 'Design A — Broad Block'
                : 'Design B — Stepped Form'}
            </span>
          </div>
        )}
        {contextVisible && (
          <div className="legend-item">
            <span className="swatch" style={{ background: '#d5d8dc' }} />
            <span>Existing Surroundings</span>
          </div>
        )}
      </div>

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
        <button type="button" className="btn" onClick={handleFitToPlot}>
          Fit to Plot
        </button>
        <button type="button" className="btn" onClick={handleResetCamera}>
          Reset Camera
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
          className={`btn ${setbacksVisible ? 'active' : ''}`}
          onClick={() => setSetbacksVisible((v) => !v)}
        >
          {setbacksVisible ? 'Setbacks: On' : 'Setbacks: Off'}
        </button>
        <button
          type="button"
          className={`btn ${envelopeVisible ? 'active' : ''}`}
          onClick={() => setEnvelopeVisible((v) => !v)}
        >
          {envelopeVisible ? 'Envelope: On' : 'Envelope: Off'}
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

      <div className="attribution">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>{' · ODbL 1.0'}
      </div>
    </div>
  );
}

export function App() {
  const [siteData, setSiteData] = useState<LoadedSiteData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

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

  const roadGroups = useMemo(
    () => (siteData ? groupLogicalRoads(siteData.roads) : []),
    [siteData],
  );

  if (loadError) {
    return (
      <div className="app-error" role="alert">
        <h1>Unable to Load Site Data</h1>
        <p>{loadError}</p>
        <p>
          Run <code>npm run data:prepare</code> and reload the page.
        </p>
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

  return <Workspace siteData={siteData} roadGroups={roadGroups} />;
}
