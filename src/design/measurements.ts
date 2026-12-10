import {
  polygonArea,
  polygonPerimeter,
  polygonUnion,
  segmentToSegmentDistance,
  type MetricGeometry,
  type MetricPolygon,
} from '../geometry';
import type { FrontageFrame } from '../envelope';
import type { DesignFloor, DesignMetrics } from './types';

export function measureDesignCandidate(
  metricPlot: MetricPolygon,
  frontageFrame: FrontageFrame | null,
  floors: readonly DesignFloor[],
): DesignMetrics {
  const plotAreaM2 = polygonArea(metricPlot);
  const groundPoly = floors[0]?.polygon;
  const groundFootprintM2 = groundPoly ? polygonArea(groundPoly) : 0;
  const floorAreasM2 = floors.map((f) => polygonArea(f.polygon));
  const totalGfaM2 = floorAreasM2.reduce((s, a) => s + a, 0);
  const largestFloorAreaM2 =
    floorAreasM2.length > 0 ? Math.max(...floorAreasM2) : 0;
  const externalPerimeterM = groundPoly ? polygonPerimeter({ ...groundPoly, coordinates: [groundPoly.coordinates[0]!] }) : 0;
  const heightM = floors.length > 0 ? floors[floors.length - 1]!.topM : 0;

  let coveredGeom: MetricGeometry | null = groundPoly ?? null;
  for (let i = 1; i < floors.length; i++) {
    if (!coveredGeom) {
      coveredGeom = floors[i]!.polygon;
    } else {
      const uni = polygonUnion(coveredGeom, floors[i]!.polygon);
      if (!uni.ok) {
        throw new Error(`Covered-ground union failed: ${uni.error.message}`);
      }
      if (uni.value) {
        coveredGeom = uni.value;
      }
    }
  }

  const coveredGroundM2 = coveredGeom ? polygonArea(coveredGeom) : 0;
  const uncoveredGroundM2 = Math.max(0, plotAreaM2 - coveredGroundM2);
  const groundCoverageRatio = plotAreaM2 > 0 ? coveredGroundM2 / plotAreaM2 : 0;
  const farUsed = plotAreaM2 > 0 ? totalGfaM2 / plotAreaM2 : 0;

  let minFrontClearanceM = Infinity;
  let minPrivateClearanceM = Infinity;
  let minHoleClearanceM = Infinity;

  if (groundPoly) {
    const gRing = groundPoly.coordinates[0] ?? [];
    const outer = metricPlot.coordinates[0] ?? [];
    const frontageIdx = frontageFrame?.edgeIndex ?? null;

    for (let e = 0; e < gRing.length - 1; e++) {
      const e1 = gRing[e]!;
      const e2 = gRing[e + 1]!;
      for (let i = 0; i < outer.length - 1; i++) {
        const d = segmentToSegmentDistance(e1, e2, outer[i]!, outer[i + 1]!);
        if (frontageIdx !== null && i === frontageIdx) {
          if (d < minFrontClearanceM) minFrontClearanceM = d;
        } else {
          if (d < minPrivateClearanceM) minPrivateClearanceM = d;
        }
      }
      for (let h = 1; h < metricPlot.coordinates.length; h++) {
        const hole = metricPlot.coordinates[h]!;
        for (let i = 0; i < hole.length - 1; i++) {
          const d = segmentToSegmentDistance(e1, e2, hole[i]!, hole[i + 1]!);
          if (d < minHoleClearanceM) minHoleClearanceM = d;
        }
      }
    }
  }

  return {
    groundFootprintM2,
    floorAreasM2,
    totalGfaM2,
    largestFloorAreaM2,
    externalPerimeterM,
    heightM,
    storeys: floors.length,
    coveredGroundM2,
    uncoveredGroundM2,
    groundCoverageRatio,
    farUsed,
    minFrontClearanceM: Number.isFinite(minFrontClearanceM)
      ? minFrontClearanceM
      : 0,
    minPrivateClearanceM: Number.isFinite(minPrivateClearanceM)
      ? minPrivateClearanceM
      : 0,
    minHoleClearanceM: Number.isFinite(minHoleClearanceM)
      ? minHoleClearanceM
      : null,
  };
}
