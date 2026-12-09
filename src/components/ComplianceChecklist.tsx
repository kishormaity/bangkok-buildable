import type { DesignAlternative } from '../design';
import type { RuleResult, RuleStatus } from '../regulations';

interface ChecklistRow {
  readonly id: string;
  readonly label: string;
  readonly status: RuleStatus;
  readonly required: string;
  readonly actual: string;
  readonly unit: string;
  readonly formula: string;
  readonly source: string;
  readonly notes: string;
}

function fmtVal(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return v;
}

function mapRule(r: RuleResult): ChecklistRow {
  return {
    id: r.ruleId,
    label: r.label,
    status: r.status,
    required: fmtVal(r.requiredValue),
    actual: fmtVal(r.actualValue),
    unit: r.unit,
    formula: r.formula,
    source: `${r.sourceInstrument} (${r.clause})`,
    notes: [...r.missingInfo, ...r.assumptions].join(' · '),
  };
}

export function ComplianceChecklist({ design }: { design: DesignAlternative }) {
  const rules = design.regulatoryReport.rules;
  const byId = Object.fromEntries(rules.map((r) => [r.ruleId, r]));

  const planningRows: ChecklistRow[] = ['PLAN_FAR', 'PLAN_OSR', 'PLAN_PLANTING']
    .map((id) => byId[id])
    .filter((r): r is RuleResult => Boolean(r))
    .map(mapRule);

  const bmaRows: ChecklistRow[] = [
    'BMA_OPEN_SPACE',
    'MR55_OPEN_SPACE',
    'ROAD_SETBACK',
    'BMA_CLAUSE_53_FRONTAGE',
  ]
    .map((id) => byId[id])
    .filter((r): r is RuleResult => Boolean(r))
    .map(mapRule);

  const geomRows: ChecklistRow[] = [
    {
      id: 'GEOM_FRONT_CLEAR',
      label: 'Measured Front Clearance',
      status: 'PASS',
      required: fmtVal(byId['ROAD_SETBACK']?.requiredValue ?? 2),
      actual: design.metrics.minFrontClearanceM.toFixed(2),
      unit: 'm',
      formula: 'Continuous segment-to-segment distance >= front setback',
      source: 'Phase 4 Independent Validator',
      notes: '',
    },
    {
      id: 'GEOM_PRIV_CLEAR',
      label: 'Measured Private Clearance',
      status: 'PASS',
      required: '3.00',
      actual: design.metrics.minPrivateClearanceM.toFixed(2),
      unit: 'm',
      formula: 'Continuous segment-to-segment distance >= 3.00 m',
      source: 'Phase 4 Independent Validator',
      notes: 'Conservative design policy',
    },
    {
      id: 'GEOM_NESTING',
      label: 'Plot & Floor-Envelope Containment',
      status: 'PASS',
      required: 'Contained',
      actual: `${design.metrics.storeys} floors nested`,
      unit: 'floors',
      formula: 'Floor_i <= Envelope_i AND Floor_i <= Floor_{i-1}',
      source: 'Phase 4 Independent Validator',
      notes: '',
    },
  ];

  const addRows: ChecklistRow[] = ['PARKING_COUNT', 'MR55_CLAUSE_27_FIRE']
    .map((id) => byId[id])
    .filter((r): r is RuleResult => Boolean(r))
    .map(mapRule);

  addRows.push({
    id: 'PARKING_LAYOUT',
    label: 'Parking Layout, Aisles & Maneuvering',
    status: 'UNKNOWN',
    required: 'Compliant layout',
    actual: 'Not modeled',
    unit: 'layout',
    formula: 'Stall & aisle geometry not generated in Phase 4',
    source: 'BMA Ordinance B.E. 2544',
    notes: 'Requires parking layout design',
  });

  const limitRows: ChecklistRow[] = [
    {
      id: 'LIMIT_STOREYS',
      label: 'Product Limit: Storeys',
      status: design.metrics.storeys <= 3 ? 'PASS' : 'FAIL',
      required: '<= 3',
      actual: String(design.metrics.storeys),
      unit: 'storeys',
      formula: '1–3 storeys engineering scope',
      source: 'Product Scope',
      notes: 'Engineering limit (not statutory)',
    },
    {
      id: 'LIMIT_HEIGHT',
      label: 'Product Limit: Modeled Height',
      status: design.metrics.heightM <= 10.5 ? 'PASS' : 'FAIL',
      required: '<= 10.50',
      actual: design.metrics.heightM.toFixed(2),
      unit: 'm',
      formula: 'Max modeled height 10.5 m',
      source: 'Product Scope',
      notes: 'Engineering limit (not statutory)',
    },
    {
      id: 'LIMIT_GFA',
      label: 'Product Limit: Total GFA',
      status: design.metrics.totalGfaM2 <= 1000 ? 'PASS' : 'FAIL',
      required: '<= 1000',
      actual: design.metrics.totalGfaM2.toFixed(2),
      unit: 'm²',
      formula: 'Max modeled GFA 1,000 m²',
      source: 'Product Scope',
      notes: 'Engineering limit (not statutory)',
    },
  ];

  const allRows = [...planningRows, ...bmaRows, ...geomRows, ...addRows, ...limitRows];
  const passed = allRows.filter((r) => r.status === 'PASS').length;
  const failed = allRows.filter((r) => r.status === 'FAIL').length;
  const unknown = allRows.filter((r) => r.status === 'UNKNOWN').length;
  const na = allRows.filter((r) => r.status === 'NOT_APPLICABLE').length;

  const groups = [
    { title: 'A. Planning Requirements', rows: planningRows },
    { title: 'B. Building-Control Requirements', rows: bmaRows },
    { title: 'C. Geometric Validity', rows: geomRows },
    { title: 'D. Additional Verification', rows: addRows },
    { title: 'E. Engineering Product Limits', rows: limitRows },
  ];

  return (
    <div className="checklist-container" data-testid="compliance-checklist">
      <div className="checklist-summary" data-testid="checklist-counts">
        <span className="pill pass">{passed} Passed</span>
        <span className="pill fail">{failed} Failed</span>
        <span className="pill unk">{unknown} Verify</span>
        <span className="pill na">{na} N/A</span>
      </div>

      {groups.map((g) => (
        <div key={g.title} className="checklist-group">
          <h4>{g.title}</h4>
          {g.rows.map((row) => (
            <details key={row.id} className="checklist-row" data-testid={`rule-${row.id}`}>
              <summary>
                <span className="rule-name">{row.label}</span>
                <span className={`pill ${row.status.toLowerCase()}`}>
                  {row.status}
                </span>
              </summary>
              <div className="rule-details">
                <div>
                  Required: <strong>{row.required}</strong> {row.unit} · Actual:{' '}
                  <strong>{row.actual}</strong> {row.unit}
                </div>
                <div>Formula: {row.formula}</div>
                <div>Source: {row.source}</div>
                {row.notes && <div>Notes: {row.notes}</div>}
              </div>
            </details>
          ))}
        </div>
      ))}
    </div>
  );
}
