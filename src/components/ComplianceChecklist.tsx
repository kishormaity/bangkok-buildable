import { useState } from 'react';
import type { AssessmentCategory, AssessmentRule, DesignAlternative } from '../design';

function fmtVal(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return 'Unknown';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return v;
}

const GROUPS: Array<{ category: AssessmentCategory; title: string }> = [
  { category: 'planning', title: 'A. Planning Requirements' },
  { category: 'building-control', title: 'B. Building-Control Requirements' },
  { category: 'geometry', title: 'C. Geometric Validity' },
  { category: 'additional', title: 'D. Additional Verification' },
  { category: 'product-limits', title: 'E. Engineering Product Limits' },
];

export function ComplianceChecklist({ design }: { design: DesignAlternative }) {
  const [filter, setFilter] = useState<'all' | 'attention'>('all');
  const { assessment } = design;
  const { counts, rules, modeledStatus, legalEvidenceStatus } = assessment;

  return (
    <div className="checklist-container" data-testid="compliance-checklist">
      <div className="field-hint" style={{ marginBottom: 6 }}>
        <strong data-testid="checklist-design-title">{design.title}</strong>
        <div>
          Modeled status: <strong>{modeledStatus}</strong> · Legal evidence:{' '}
          <strong>{legalEvidenceStatus}</strong>
        </div>
      </div>

      <div className="checklist-summary" data-testid="checklist-counts">
        <span className="pill pass">{counts.pass} Passed</span>
        <span className="pill fail">{counts.fail} Failed</span>
        <span className="pill unk">{counts.unknown} Verify</span>
        <span className="pill na">{counts.notApplicable} N/A</span>
      </div>

      <div className="mode-group" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={`btn ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({rules.length})
        </button>
        <button
          type="button"
          className={`btn ${filter === 'attention' ? 'active' : ''}`}
          onClick={() => setFilter('attention')}
        >
          Requires attention ({counts.fail + counts.unknown})
        </button>
      </div>

      {GROUPS.map((g) => {
        const groupRules: AssessmentRule[] = rules.filter(
          (r) =>
            r.category === g.category &&
            (filter === 'all' || r.status === 'FAIL' || r.status === 'UNKNOWN'),
        );
        if (groupRules.length === 0) return null;
        return (
          <div key={g.category} className="checklist-group">
            <h4>{g.title}</h4>
            {groupRules.map((row) => (
              <details
                key={row.ruleId}
                className="checklist-row"
                data-testid={`rule-${row.ruleId}`}
              >
                <summary>
                  <span className="rule-name">{row.label}</span>
                  <span className={`pill ${row.status.toLowerCase()}`}>
                    {row.status}
                  </span>
                </summary>
                <div className="rule-details">
                  <div>
                    Required: <strong>{fmtVal(row.requiredValue)}</strong>{' '}
                    {row.unit} · Actual:{' '}
                    <strong>{fmtVal(row.actualValue)}</strong> {row.unit}
                  </div>
                  <div>Formula: {row.formula}</div>
                  <div>
                    Source: {row.sourceInstrument} ({row.clause})
                  </div>
                  {(row.missingInfo.length > 0 || row.assumptions.length > 0) && (
                    <div>
                      Notes:{' '}
                      {[...row.missingInfo, ...row.assumptions].join(' · ')}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        );
      })}
    </div>
  );
}
