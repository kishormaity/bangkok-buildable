import BufferOp from 'jsts/org/locationtech/jts/operation/buffer/BufferOp';
import BufferParameters from 'jsts/org/locationtech/jts/operation/buffer/BufferParameters';
import OverlayOp from 'jsts/org/locationtech/jts/operation/overlay/OverlayOp';
import {
  geometryFactory,
  jtsToMetricGeometry,
  metricGeometryToJts,
  metricPointToJtsCoordinate,
  metricPolygonToJts,
} from '../geometry/jstsAdapter';
import { pcDifference } from '../geometry/polygonClippingAdapter';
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

function flatSegmentStrip(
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
  return BufferOp.bufferOp(line, distance, params);
}

function addRingPrimitives(
  ring: MetricRing,
  frontageEdgeIndex: number | null,
  frontSetbackM: number,
  privateSetbackM: number,
  primitives: ReturnType<typeof flatSegmentStrip>[],
) {
  const n = ring.length - 1;
  if (n <= 0) return;

  const vertexMaxDist = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const dist =
      frontageEdgeIndex !== null && i === frontageEdgeIndex
        ? frontSetbackM
        : privateSetbackM;
    if (dist > 0) {
      primitives.push(flatSegmentStrip(ring[i]!, ring[i + 1]!, dist));
      const nextIdx = (i + 1) % n;
      vertexMaxDist.set(i, Math.max(vertexMaxDist.get(i) ?? 0, dist));
      vertexMaxDist.set(nextIdx, Math.max(vertexMaxDist.get(nextIdx) ?? 0, dist));
    }
  }

  for (const [idx, maxR] of vertexMaxDist.entries()) {
    if (maxR > 0) {
      const pt = ring[idx]!;
      primitives.push(circumscribedDisk(pt[0], pt[1], maxR));
    }
  }
}

function convertPrimitivesToPolygons(
  primitives: readonly ReturnType<typeof flatSegmentStrip>[],
): MetricPolygon[] {
  const out: MetricPolygon[] = [];
  for (let i = 0; i < primitives.length; i++) {
    const g = jtsToMetricGeometry(primitives[i]!);
    if (!g || g.type !== 'Polygon') {
      throw new Error(`Setback primitive #${i} failed to convert to Polygon.`);
    }
    out.push(g);
  }
  return out;
}
export interface SetbackComputationResult {
  readonly buildableFootprint: MetricGeometry | null;
  readonly setbackExclusion: MetricGeometry | null;
}

/**
 * Computes conservative edge-specific setback geometry using exact-width
 * flat-capped segment strips and deduplicated circumscribed endpoint disks.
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
  const primitives: ReturnType<typeof flatSegmentStrip>[] = [];

  const outer = localPlot.coordinates[0];
  if (outer) {
    addRingPrimitives(
      outer,
      frontageEdgeIndex,
      frontSetbackM,
      privateSetbackM,
      primitives,
    );
  }

  for (let h = 1; h < localPlot.coordinates.length; h++) {
    addRingPrimitives(
      localPlot.coordinates[h]!,
      null,
      privateSetbackM,
      privateSetbackM,
      primitives,
    );
  }

  if (primitives.length === 0) {
    return { buildableFootprint: metricPlot, setbackExclusion: null };
  }

  let localBuildable: MetricGeometry | null = null;
  if (primitives.length <= 64) {
    try {
      let exclusionUnion = primitives[0]!;
      for (let i = 1; i < primitives.length; i++) {
        exclusionUnion = OverlayOp.overlayOp(
          exclusionUnion,
          primitives[i]!,
          OverlayOp.UNION,
        );
      }
      const buildableJts = OverlayOp.overlayOp(
        jtsPlot,
        exclusionUnion,
        OverlayOp.DIFFERENCE,
      );
      localBuildable = jtsToMetricGeometry(buildableJts);
    } catch {
      const clipPolys = convertPrimitivesToPolygons(primitives);
      localBuildable = pcDifference(localPlot, clipPolys);
    }
  } else {
    const clipPolys = convertPrimitivesToPolygons(primitives);
    localBuildable = pcDifference(localPlot, clipPolys);
  }

  let localExcl: MetricGeometry | null = null;
  try {
    if (localBuildable) {
      const exclJts = OverlayOp.overlayOp(
        jtsPlot,
        metricGeometryToJts(localBuildable),
        OverlayOp.DIFFERENCE,
      );
      localExcl = jtsToMetricGeometry(exclJts);
    }
  } catch {
    localExcl = null;
  }

  return {
    buildableFootprint:
      ox !== 0 || oy !== 0
        ? translateGeometry(localBuildable, ox, oy)
        : localBuildable,
    setbackExclusion:
      ox !== 0 || oy !== 0 ? translateGeometry(localExcl, ox, oy) : localExcl,
  };
}
