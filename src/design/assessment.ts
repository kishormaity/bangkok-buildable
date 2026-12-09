import type { MetricPolygon } from '../geometry';
import {
  aggregateRuleStatuses,
  P5_3_PROFILE,
  type RegulatoryEvaluationReport,
} from '../regulations';
import type { EnvelopeResult, FrontageFrame } from '../envelope';
import type {
  AssessmentCategory,
  AssessmentRule,
  DesignAssessment,
  DesignFloor,
  DesignMetrics,
} from './types';
import { validateDesignCandidate } from './validateDesign';

function categoryForRule(ruleId: string): AssessmentCategory {
  if (ruleId.startsWith('PLAN_')) return 'planning';
  if (
    ruleId === 'BMA_OPEN_SPACE' ||
    ruleId === 'MR55_OPEN_SPACE' ||
    ruleId === 'ROAD_SETBACK' ||
    ruleId === 'BMA_CLAUSE_53_FRONTAGE'
  ) {
    return 'building-control';
  }
  return 'additional';
}

export function assessDesignCandidate(
  metricPlot: MetricPolygon,
  envelope: EnvelopeResult,
  frontageFrame: FrontageFrame | null,
  floors: readonly DesignFloor[],
  metrics: DesignMetrics,
  regulatoryReport: RegulatoryEvaluationReport,
  frontSetbackM: number | null,
  privateSetbackM: number,
  heightModelWidthM: number | null,
): DesignAssessment {
  const val = validateDesignCandidate(
    metricPlot,
    envelope,
    frontageFrame,
    floors,
    frontSetbackM,
    privateSetbackM,
    heightModelWidthM,
  );

  const rules: AssessmentRule[] = regulatoryReport.rules.map((r) => ({
    ...r,
    category: categoryForRule(r.ruleId),
  }));

  // Derived geometric rules (never hardcoded PASS)
  const frontStatus =
    frontSetbackM === null
      ? 'UNKNOWN'
      : metrics.minFrontClearanceM >= frontSetbackM - 1e-3
        ? 'PASS'
        : 'FAIL';

  rules.push({
    ruleId: 'GEOM_FRONT_CLEAR',
    category: 'geometry',
    label: 'Measured Front Clearance',
    status: frontStatus,
    applicable: true,
    requiredValue: frontSetbackM,
    actualValue: metrics.minFrontClearanceM,
    unit: 'm',
    formula: 'Continuous segment-to-segment distance >= required front setback',
    sourceInstrument: 'Phase 4 Independent Validator',
    clause: 'Continuous clearance',
    assumptions: [],
    missingInfo: frontSetbackM === null ? ['Required front setback'] : [],
    provenance: 'measured-geometry',
  });

  const privStatus =
    metrics.minPrivateClearanceM >= privateSetbackM - 1e-3 ? 'PASS' : 'FAIL';

  rules.push({
    ruleId: 'GEOM_PRIV_CLEAR',
    category: 'geometry',
    label: 'Measured Private Clearance',
    status: privStatus,
    applicable: true,
    requiredValue: privateSetbackM,
    actualValue: metrics.minPrivateClearanceM,
    unit: 'm',
    formula: 'Continuous segment-to-segment distance >= private boundary policy',
    sourceInstrument: 'Phase 4 Independent Validator',
    clause: 'Conservative design policy',
    assumptions: [`Private clearance policy: ${privateSetbackM} m`],
    missingInfo: [],
    provenance: 'measured-geometry',
  });

  const hasHole = metrics.minHoleClearanceM !== null;
  rules.push({
    ruleId: 'GEOM_HOLE_CLEAR',
    category: 'geometry',
    label: 'Measured Interior Hole Clearance',
    status: !hasHole
      ? 'NOT_APPLICABLE'
      : metrics.minHoleClearanceM! >= privateSetbackM - 1e-3
        ? 'PASS'
        : 'FAIL',
    applicable: hasHole,
    requiredValue: hasHole ? privateSetbackM : null,
    actualValue: metrics.minHoleClearanceM,
    unit: 'm',
    formula: 'Continuous segment-to-segment distance from interior holes',
    sourceInstrument: 'Phase 4 Independent Validator',
    clause: 'Hole clearance',
    assumptions: [],
    missingInfo: [],
    provenance: 'measured-geometry',
  });

  rules.push({
    ruleId: 'GEOM_NESTING',
    category: 'geometry',
    label: 'Plot, Envelope & Vertical Support Validity',
    status: val.valid ? 'PASS' : 'FAIL',
    applicable: true,
    requiredValue: 'All floors valid & nested',
    actualValue: val.valid ? `${metrics.storeys} floors valid` : val.reasons[0] ?? 'Invalid',
    unit: 'floors',
    formula: 'Floor_i <= Envelope_i AND Floor_i <= Floor_{i-1}',
    sourceInstrument: 'Phase 4 Independent Validator',
    clause: 'Containment & support',
    assumptions: [],
    missingInfo: [],
    provenance: 'measured-geometry',
  });

  // Additional verification: parking layout
  rules.push({
    ruleId: 'PARKING_LAYOUT',
    category: 'additional',
    label: 'Parking Layout, Aisles & Maneuvering',
    status: 'UNKNOWN',
    applicable: true,
    requiredValue: 'Compliant layout',
    actualValue: null,
    unit: 'layout',
    formula: 'Stall & aisle geometry not modeled in Phase 4',
    sourceInstrument: 'BMA Building Control Ordinance B.E. 2544',
    clause: 'Clauses 83–85',
    assumptions: [],
    missingInfo: ['Parking stall & driveway layout'],
    provenance: 'unmodeled',
  });

  // Engineering product limits
  rules.push(
    {
      ruleId: 'LIMIT_STOREYS',
      category: 'product-limits',
      label: 'Product Limit: Storeys',
      status:
        metrics.storeys <= P5_3_PROFILE.productLimits.maxStoreys ? 'PASS' : 'FAIL',
      applicable: true,
      requiredValue: P5_3_PROFILE.productLimits.maxStoreys,
      actualValue: metrics.storeys,
      unit: 'storeys',
      formula: 'storeys <= 3',
      sourceInstrument: 'Engineering Product Scope',
      clause: 'Product limit (non-statutory)',
      assumptions: [],
      missingInfo: [],
      provenance: 'product-scope',
    },
    {
      ruleId: 'LIMIT_HEIGHT',
      category: 'product-limits',
      label: 'Product Limit: Modeled Height',
      status:
        metrics.heightM <= P5_3_PROFILE.productLimits.maxHeightM + 1e-4
          ? 'PASS'
          : 'FAIL',
      applicable: true,
      requiredValue: P5_3_PROFILE.productLimits.maxHeightM,
      actualValue: metrics.heightM,
      unit: 'm',
      formula: 'height <= 10.5 m',
      sourceInstrument: 'Engineering Product Scope',
      clause: 'Product limit (non-statutory)',
      assumptions: [],
      missingInfo: [],
      provenance: 'product-scope',
    },
    {
      ruleId: 'LIMIT_GFA',
      category: 'product-limits',
      label: 'Product Limit: Total GFA',
      status:
        metrics.totalGfaM2 <= P5_3_PROFILE.productLimits.maxGfaM2 + 1e-4
          ? 'PASS'
          : 'FAIL',
      applicable: true,
      requiredValue: P5_3_PROFILE.productLimits.maxGfaM2,
      actualValue: metrics.totalGfaM2,
      unit: 'm²',
      formula: 'GFA <= 1000 m²',
      sourceInstrument: 'Engineering Product Scope',
      clause: 'Product limit (non-statutory)',
      assumptions: [],
      missingInfo: [],
      provenance: 'product-scope',
    },
  );

  const counts = {
    pass: rules.filter((r) => r.status === 'PASS').length,
    fail: rules.filter((r) => r.status === 'FAIL').length,
    unknown: rules.filter((r) => r.status === 'UNKNOWN').length,
    notApplicable: rules.filter((r) => r.status === 'NOT_APPLICABLE').length,
    total: rules.length,
  };

  const missingSet = new Set<string>();
  for (const r of rules) {
    for (const m of r.missingInfo) missingSet.add(m);
  }

  return {
    metrics,
    rules,
    modeledStatus: aggregateRuleStatuses(rules),
    legalEvidenceStatus: 'ASSUMED',
    counts,
    missingInformation: [...missingSet],
  };
}
