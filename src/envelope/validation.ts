import {
  isEmptyGeometry,
  polygonArea,
  polygonContains,
  polygonDifference,
  validateMetricMultiPolygon,
  validateMetricPolygon,
  type GeometryError,
  type MetricGeometry,
  type MetricPolygon,
} from '../geometry';
import type { FloorEnvelope } from './types';

function isContainedWithTolerance(outer: MetricGeometry, inner: MetricGeometry): boolean {
  try {
    if (polygonContains(outer, inner)) return true;
  } catch {
    // Fall through to difference check
  }
  const diff = polygonDifference(inner, outer);
  return diff.ok && (!diff.value || polygonArea(diff.value) < 1e-3);
}

export function validateEnvelopeGeometry(
  metricPlot: MetricPolygon,
  buildableFootprint: MetricGeometry | null,
  floors: readonly FloorEnvelope[],
): GeometryError | null {
  if (!buildableFootprint || isEmptyGeometry(buildableFootprint)) {
    return null;
  }

  const validRes =
    buildableFootprint.type === 'Polygon'
      ? validateMetricPolygon(buildableFootprint)
      : validateMetricMultiPolygon(buildableFootprint);

  if (!validRes.ok) {
    return validRes.error;
  }

  if (polygonArea(buildableFootprint) < 0) {
    return { code: 'ZERO_AREA', message: 'Buildable footprint has negative area.' };
  }

  if (!isContainedWithTolerance(metricPlot, buildableFootprint)) {
    return {
      code: 'TOPOLOGY_ERROR',
      message: 'Buildable footprint is not contained within the plot.',
    };
  }

  for (let i = 0; i < floors.length; i++) {
    const f = floors[i]!;
    if (!f.geometry || isEmptyGeometry(f.geometry)) continue;
    if (!isContainedWithTolerance(buildableFootprint, f.geometry)) {
      return {
        code: 'TOPOLOGY_ERROR',
        message: `Floor ${f.floorNumber} is not contained within the horizontal buildable footprint.`,
      };
    }
    if (i > 0 && floors[i - 1]!.geometry && !isEmptyGeometry(floors[i - 1]!.geometry)) {
      if (!isContainedWithTolerance(floors[i - 1]!.geometry!, f.geometry)) {
        return {
          code: 'TOPOLOGY_ERROR',
          message: `Floor ${f.floorNumber} is not contained within Floor ${i}.`,
        };
      }
    }
  }

  return null;
}
