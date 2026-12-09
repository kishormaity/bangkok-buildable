import {
  polygonArea,
  polygonSymmetricDifference,
  polygonUnion,
  type MetricPolygon,
} from '../geometry';
import type { DesignAlternative, DesignDiversityResult } from './types';

export function evaluateDesignDiversity(
  a: DesignAlternative,
  b: DesignAlternative,
): DesignDiversityResult {
  const polyA: MetricPolygon | undefined = a.floors[0]?.polygon;
  const polyB: MetricPolygon | undefined = b.floors[0]?.polygon;
  if (!polyA || !polyB) {
    return {
      isDiverse: false,
      groundDifferenceRatio: 0,
      storeyDifference: 0,
      heightDifferenceM: 0,
      reason: 'Missing ground floor polygon.',
    };
  }

  const sym = polygonSymmetricDifference(polyA, polyB);
  const uni = polygonUnion(polyA, polyB);
  const symArea = sym.ok && sym.value ? polygonArea(sym.value) : 0;
  const uniArea = uni.ok && uni.value ? polygonArea(uni.value) : 0;
  const groundDifferenceRatio = uniArea > 0 ? symArea / uniArea : 0;

  const storeyDifference = Math.abs(a.metrics.storeys - b.metrics.storeys);
  const heightDifferenceM = Math.abs(a.metrics.heightM - b.metrics.heightM);

  const isDiverse =
    groundDifferenceRatio >= 0.15 ||
    storeyDifference >= 1 ||
    heightDifferenceM >= 3.0;

  return {
    isDiverse,
    groundDifferenceRatio,
    storeyDifference,
    heightDifferenceM,
    reason: isDiverse
      ? `Ground difference ${(groundDifferenceRatio * 100).toFixed(1)}%, ${storeyDifference} storey diff, ${heightDifferenceM.toFixed(1)} m height diff.`
      : 'Alternatives are not sufficiently distinct.',
  };
}
