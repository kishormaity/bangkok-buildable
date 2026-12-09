import {
  geoPoint,
  geoToMetricPoint,
  pointToSegmentDistance,
  type MetricPoint,
  type MetricPolygon,
} from '../geometry';
import type { LogicalRoadGroup, RoadCandidate } from './types';

interface RawRoadProps {
  id?: string;
  name?: string | null;
  nameEn?: string | null;
  ref?: string | null;
  highway?: string;
  category?: 'vehicular' | 'service' | 'pedestrian' | 'other';
  mappedWidthM?: number | null;
  legalWidthRangeM?: [number, number] | null;
  widthProvenance?: string;
}

function normalizeRoadName(props: RawRoadProps): string {
  const raw = props.nameEn || props.name || props.ref;
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function minSegsDistance(
  a: readonly MetricPoint[],
  b: readonly MetricPoint[],
): number {
  let best = Infinity;
  for (const ptA of a) {
    for (let i = 0; i < b.length - 1; i++) {
      const d = pointToSegmentDistance(ptA, b[i]!, b[i + 1]!);
      if (d < best) best = d;
    }
  }
  for (const ptB of b) {
    for (let i = 0; i < a.length - 1; i++) {
      const d = pointToSegmentDistance(ptB, a[i]!, a[i + 1]!);
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * Groups OSM road ways into logical roads.
 * Ways sharing a normalized name are grouped only if they are spatially connected/proximate (<= 60m),
 * preventing unrelated disconnected roads with the same name from being merged.
 */
export function groupLogicalRoads(
  roadsFC: GeoJSON.FeatureCollection<GeoJSON.Geometry>,
): LogicalRoadGroup[] {
  interface WayItem {
    id: string;
    displayName: string;
    normName: string;
    category: 'vehicular' | 'service' | 'pedestrian' | 'other';
    metricPts: MetricPoint[];
    mappedWidthM: number | null;
    legalWidthRangeM: [number, number] | null;
    widthProvenance: string;
  }

  const items: WayItem[] = [];
  for (const f of roadsFC.features) {
    if (f.geometry.type !== 'LineString') continue;
    const props = (f.properties ?? {}) as RawRoadProps;
    const id = props.id || String(f.id ?? '');
    if (!id) continue;
    const metricPts = f.geometry.coordinates.map(([lon, lat]) =>
      geoToMetricPoint(geoPoint(lon!, lat!)),
    );
    if (metricPts.length < 2) continue;

    const normName = normalizeRoadName(props);
    const displayName =
      props.nameEn || props.name || props.ref || `Unnamed ${props.highway ?? 'road'} (${id})`;

    items.push({
      id,
      displayName,
      normName,
      category: props.category ?? 'other',
      metricPts,
      mappedWidthM: props.mappedWidthM ?? null,
      legalWidthRangeM: props.legalWidthRangeM ?? null,
      widthProvenance: props.widthProvenance ?? 'unknown',
    });
  }

  const groups: Array<{
    normName: string;
    category: 'vehicular' | 'service' | 'pedestrian' | 'other';
    displayName: string;
    wayIds: string[];
    metricSegments: MetricPoint[][];
    mappedWidthM: number | null;
    legalWidthRangeM: [number, number] | null;
    widthProvenance: string;
  }> = [];

  for (const item of items) {
    let matchedGroup: (typeof groups)[number] | null = null;
    if (item.normName) {
      for (const g of groups) {
        if (g.normName === item.normName && g.category === item.category) {
          const connected = g.metricSegments.some(
            (seg) => minSegsDistance(seg, item.metricPts) <= 60,
          );
          if (connected) {
            matchedGroup = g;
            break;
          }
        }
      }
    }

    if (matchedGroup) {
      matchedGroup.wayIds.push(item.id);
      matchedGroup.metricSegments.push(item.metricPts);
      if (!matchedGroup.legalWidthRangeM && item.legalWidthRangeM) {
        matchedGroup.legalWidthRangeM = item.legalWidthRangeM;
        matchedGroup.widthProvenance = item.widthProvenance;
      }
    } else {
      groups.push({
        normName: item.normName,
        category: item.category,
        displayName: item.displayName,
        wayIds: [item.id],
        metricSegments: [item.metricPts],
        mappedWidthM: item.mappedWidthM,
        legalWidthRangeM: item.legalWidthRangeM,
        widthProvenance: item.widthProvenance,
      });
    }
  }

  return groups.map((g, idx) => ({
    logicalId: g.normName
      ? `road:${g.normName.replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '-')}:${idx}`
      : `road:${g.wayIds[0]}`,
    displayName: g.displayName,
    category: g.category,
    wayIds: g.wayIds,
    metricSegments: g.metricSegments,
    mappedWidthM: g.mappedWidthM,
    legalWidthRangeM: g.legalWidthRangeM,
    widthProvenance: g.widthProvenance,
  }));
}

function edgeAlignment(
  e1: MetricPoint,
  e2: MetricPoint,
  r1: MetricPoint,
  r2: MetricPoint,
): number {
  const ex = e2[0] - e1[0];
  const ey = e2[1] - e1[1];
  const rx = r2[0] - r1[0];
  const ry = r2[1] - r1[1];
  const eLen = Math.hypot(ex, ey);
  const rLen = Math.hypot(rx, ry);
  if (eLen < 1e-6 || rLen < 1e-6) return 0;
  return Math.abs((ex * rx + ey * ry) / (eLen * rLen));
}

/**
 * Detects and ranks candidate frontage roads around `metricPlot` within `searchRadiusM`.
 * Uses boundary-to-road-segment distance and local edge alignment (never centroid-only).
 */
export function detectFrontageCandidates(
  metricPlot: MetricPolygon,
  roadGroups: readonly LogicalRoadGroup[],
  searchRadiusM = 50,
): RoadCandidate[] {
  const outer = metricPlot.coordinates[0];
  if (!outer || outer.length < 4) return [];

  const candidates: RoadCandidate[] = [];

  for (const group of roadGroups) {
    if (group.category !== 'vehicular' && group.category !== 'service') {
      continue;
    }

    let bestDist = Infinity;
    let bestEdgeIdx = 0;
    let bestAlign = 0;

    for (let eIdx = 0; eIdx < outer.length - 1; eIdx++) {
      const eA = outer[eIdx]!;
      const eB = outer[eIdx + 1]!;
      const edgeMid: MetricPoint = [
        (eA[0] + eB[0]) / 2,
        (eA[1] + eB[1]) / 2,
      ] as unknown as MetricPoint;

      for (const seg of group.metricSegments) {
        for (let rIdx = 0; rIdx < seg.length - 1; rIdx++) {
          const rA = seg[rIdx]!;
          const rB = seg[rIdx + 1]!;
          const d = Math.min(
            pointToSegmentDistance(eA, rA, rB),
            pointToSegmentDistance(eB, rA, rB),
            pointToSegmentDistance(edgeMid, rA, rB),
          );
          const align = edgeAlignment(eA, eB, rA, rB);
          if (
            d < bestDist - 0.5 ||
            (Math.abs(d - bestDist) <= 0.5 && align > bestAlign)
          ) {
            bestDist = d;
            bestEdgeIdx = eIdx;
            bestAlign = align;
          }
        }
      }
    }

    if (bestDist <= searchRadiusM) {
      const catLabel = group.category === 'vehicular' ? 'vehicular' : 'service';
      candidates.push({
        logicalId: group.logicalId,
        displayName: group.displayName,
        category: group.category,
        minDistanceM: Math.round(bestDist * 100) / 100,
        closestEdgeIndex: bestEdgeIdx,
        alignmentScore: Math.round(bestAlign * 100) / 100,
        mappedWidthM: group.mappedWidthM,
        legalWidthRangeM: group.legalWidthRangeM,
        widthProvenance: group.widthProvenance,
        reason: `${catLabel} centreline ${bestDist.toFixed(1)} m from plot edge #${bestEdgeIdx + 1} (alignment ${(bestAlign * 100).toFixed(0)}%)`,
      });
    }
  }

  // Rank: vehicular before service, then closer boundary distance, then higher alignment
  candidates.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'vehicular' ? -1 : 1;
    }
    if (Math.abs(a.minDistanceM - b.minDistanceM) > 1.0) {
      return a.minDistanceM - b.minDistanceM;
    }
    return b.alignmentScore - a.alignmentScore;
  });

  return candidates;
}
