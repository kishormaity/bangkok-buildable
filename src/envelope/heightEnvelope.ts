import {
  extractMultiPolygonComponents,
  halfPlaneClip,
  isEmptyGeometry,
  polygonArea,
  type MetricGeometry,
} from '../geometry';
import { minimumInwardDistanceForHeight } from '../regulations';
import type { FloorEnvelope, FrontageFrame } from './types';

export function computeFloorEnvelopes(
  buildableFootprint: MetricGeometry | null,
  frontageFrame: FrontageFrame,
  roadWidthM: number,
  floorHeightM = 3.5,
  maxFloors = 3,
): FloorEnvelope[] {
  const floors: FloorEnvelope[] = [];

  for (let i = 1; i <= maxFloors; i++) {
    const baseM = (i - 1) * floorHeightM;
    const topM = i * floorHeightM;

    if (!buildableFootprint || isEmptyGeometry(buildableFootprint)) {
      floors.push({
        floorNumber: i,
        baseM,
        topM,
        geometry: null,
        areaM2: 0,
        componentAreasM2: [],
      });
      continue;
    }

    const reqDist = minimumInwardDistanceForHeight(roadWidthM, topM);
    let floorGeom: MetricGeometry | null = buildableFootprint;

    if (reqDist > 0) {
      const clipRes = halfPlaneClip(
        buildableFootprint,
        frontageFrame.start,
        frontageFrame.unitInwardNormal,
        reqDist,
      );
      if (!clipRes.ok) {
        throw new Error(clipRes.error.message);
      }
      floorGeom = clipRes.value;
    }

    if (!floorGeom || isEmptyGeometry(floorGeom)) {
      floors.push({
        floorNumber: i,
        baseM,
        topM,
        geometry: null,
        areaM2: 0,
        componentAreasM2: [],
      });
    } else {
      const comps = extractMultiPolygonComponents(floorGeom);
      floors.push({
        floorNumber: i,
        baseM,
        topM,
        geometry: floorGeom,
        areaM2: polygonArea(floorGeom),
        componentAreasM2: comps.map((c) => polygonArea(c)),
      });
    }
  }

  return floors;
}
