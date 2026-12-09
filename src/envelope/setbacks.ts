import BufferOp from 'jsts/org/locationtech/jts/operation/buffer/BufferOp';
import BufferParameters from 'jsts/org/locationtech/jts/operation/buffer/BufferParameters';
import OverlayOp from 'jsts/org/locationtech/jts/operation/overlay/OverlayOp';
import {
  geometryFactory,
  jtsToMetricGeometry,
  metricPointToJtsCoordinate,
  metricPolygonToJts,
} from '../geometry/jstsAdapter';
import {
  metricPoint,
  type MetricGeometry,
  type MetricPolygon,
  type MetricRing,
} from '../geometry';

function translateRing(ring: MetricRing, dx: number, dy: number): MetricRing {
  return ring.map(([x, y]) => metricPoint(x + dx, y + dy));
}

function translatePolygon(poly: MetricPolygon, dx: number, dy: number): MetricPolygon {
  return {
    type: 'Polygon',
    coordinates: poly.coordinates.map((r) => translateRing(r, dx, dy)),
  };
}

function translateGeometry(
  geom: MetricGeometry | null,
  dx: number,
  dy: number,
): MetricGeometry | null {
  if (!geom) return null;
  if (geom.type === 'Polygon') {
    return translatePolygon(geom, dx, dy);
  }
  return {
    type: 'MultiPolygon',
    coordinates: geom.coordinates.map((rings) =>
      rings.map((r) => translateRing(r, dx, dy)),
    ),
  };
}

function bufferSegment(
  a: readonly [number, number],
  b: readonly [number, number],
  distance: number,
) {
  const line = geometryFactory.createLineString([
    metricPointToJtsCoordinate(a as never),
    metricPointToJtsCoordinate(b as never),
  ]);
  const params = new BufferParameters();
  params.setQuadrantSegments(8);
  return BufferOp.bufferOp(line, distance, params);
}

function addRingExclusions(
  ring: MetricRing,
  frontageEdgeIndex: number | null,
  frontSetbackM: number,
  privateSetbackM: number,
  acc: ReturnType<typeof bufferSegment>[],
) {
  for (let i = 0; i < ring.length - 1; i++) {
    const dist =
      frontageEdgeIndex !== null && i === frontageEdgeIndex
        ? frontSetbackM
        : privateSetbackM;
    if (dist > 0) {
      acc.push(bufferSegment(ring[i]!, ring[i + 1]!, dist));
    }
  }
}

export interface SetbackComputationResult {
  readonly buildableFootprint: MetricGeometry | null;
  readonly setbackExclusion: MetricGeometry | null;
}

/**
 * Computes genuine edge-specific setback geometry by buffering each finite
 * boundary segment (including interior holes) by its assigned clearance,
 * unioning the exclusion regions, and subtracting from `metricPlot`.
 */
export function computeEdgeSpecificSetbacks(
  metricPlot: MetricPolygon,
  frontageEdgeIndex: number | null,
  frontSetbackM: number,
  privateSetbackM: number,
): SetbackComputationResult {
  const origin = metricPlot.coordinates[0]?.[0];
  const ox = origin ? origin[0] : 0;
  const oy = origin ? origin[1] : 0;
  const localPlot =
    ox !== 0 || oy !== 0 ? translatePolygon(metricPlot, -ox, -oy) : metricPlot;

  const jtsPlot = metricPolygonToJts(localPlot);
  const exclusions: ReturnType<typeof bufferSegment>[] = [];

  const outer = localPlot.coordinates[0];
  if (outer) {
    addRingExclusions(
      outer,
      frontageEdgeIndex,
      frontSetbackM,
      privateSetbackM,
      exclusions,
    );
  }

  for (let h = 1; h < localPlot.coordinates.length; h++) {
    addRingExclusions(
      localPlot.coordinates[h]!,
      null,
      privateSetbackM,
      privateSetbackM,
      exclusions,
    );
  }

  if (exclusions.length === 0) {
    return { buildableFootprint: metricPlot, setbackExclusion: null };
  }

  let exclusionUnion = exclusions[0]!;
  for (let i = 1; i < exclusions.length; i++) {
    exclusionUnion = OverlayOp.overlayOp(
      exclusionUnion,
      exclusions[i]!,
      OverlayOp.UNION,
    );
  }

  const clippedExclusion = OverlayOp.overlayOp(
    jtsPlot,
    exclusionUnion,
    OverlayOp.INTERSECTION,
  );
  const buildableJts = OverlayOp.overlayOp(
    jtsPlot,
    exclusionUnion,
    OverlayOp.DIFFERENCE,
  );

  const localBuildable = jtsToMetricGeometry(buildableJts);
  const localExcl = jtsToMetricGeometry(clippedExclusion);

  return {
    buildableFootprint:
      ox !== 0 || oy !== 0
        ? translateGeometry(localBuildable, ox, oy)
        : localBuildable,
    setbackExclusion:
      ox !== 0 || oy !== 0 ? translateGeometry(localExcl, ox, oy) : localExcl,
  };
}
