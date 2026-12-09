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

const CORNER_QUADRANT_SEGMENTS = 16;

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

function circumscribedDisk(cx: number, cy: number, radius: number) {
  const n = CORNER_QUADRANT_SEGMENTS * 4;
  // Circumradius R = r / cos(pi / n) guarantees the polygon strictly contains the radius-r disk
  const R = radius / Math.cos(Math.PI / n);
  const coords = [];
  for (let i = 0; i < n; i++) {
    const theta = (2 * Math.PI * i) / n;
    coords.push(
      metricPointToJtsCoordinate(
        metricPoint(cx + R * Math.cos(theta), cy + R * Math.sin(theta)),
      ),
    );
  }
  coords.push(coords[0]!);
  return geometryFactory.createPolygon(geometryFactory.createLinearRing(coords));
}

function bufferSegmentConservative(
  a: readonly [number, number],
  b: readonly [number, number],
  distance: number,
) {
  const line = geometryFactory.createLineString([
    metricPointToJtsCoordinate(a as never),
    metricPointToJtsCoordinate(b as never),
  ]);
  const params = new BufferParameters();
  params.setEndCapStyle(BufferParameters.CAP_FLAT);
  const strip = BufferOp.bufferOp(line, distance, params);
  const diskA = circumscribedDisk(a[0], a[1], distance);
  const diskB = circumscribedDisk(b[0], b[1], distance);
  const withA = OverlayOp.overlayOp(strip, diskA, OverlayOp.UNION);
  return OverlayOp.overlayOp(withA, diskB, OverlayOp.UNION);
}

function addRingExclusions(
  ring: MetricRing,
  frontageEdgeIndex: number | null,
  frontSetbackM: number,
  privateSetbackM: number,
  acc: ReturnType<typeof bufferSegmentConservative>[],
) {
  for (let i = 0; i < ring.length - 1; i++) {
    const dist =
      frontageEdgeIndex !== null && i === frontageEdgeIndex
        ? frontSetbackM
        : privateSetbackM;
    if (dist > 0) {
      acc.push(bufferSegmentConservative(ring[i]!, ring[i + 1]!, dist));
    }
  }
}

export interface SetbackComputationResult {
  readonly buildableFootprint: MetricGeometry | null;
  readonly setbackExclusion: MetricGeometry | null;
}

/**
 * Computes conservative edge-specific setback geometry using exact-width
 * flat-capped segment strips combined with circumscribed endpoint disks
 * (R = r / cos(pi / (4*q)), q = 16).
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
  const exclusions: ReturnType<typeof bufferSegmentConservative>[] = [];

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

  let buildableJts = jtsPlot;
  let clippedExclusion: ReturnType<typeof bufferSegmentConservative> | null = null;

  try {
    let exclusionUnion = exclusions[0]!;
    for (let i = 1; i < exclusions.length; i++) {
      exclusionUnion = OverlayOp.overlayOp(
        exclusionUnion,
        exclusions[i]!,
        OverlayOp.UNION,
      );
    }
    clippedExclusion = OverlayOp.overlayOp(
      jtsPlot,
      exclusionUnion,
      OverlayOp.INTERSECTION,
    );
    buildableJts = OverlayOp.overlayOp(
      jtsPlot,
      exclusionUnion,
      OverlayOp.DIFFERENCE,
    );
  } catch {
    // Fallback: sequentially subtract each finite strip and disk from jtsPlot
    buildableJts = jtsPlot;
    for (const excl of exclusions) {
      if (buildableJts.isEmpty()) break;
      buildableJts = OverlayOp.overlayOp(
        buildableJts,
        excl,
        OverlayOp.DIFFERENCE,
      );
    }
    clippedExclusion = OverlayOp.overlayOp(
      jtsPlot,
      buildableJts,
      OverlayOp.DIFFERENCE,
    );
  }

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
