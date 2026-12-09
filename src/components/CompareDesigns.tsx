import type { DesignAlternative, DesignDiversityResult } from '../design';

export interface CompareDesignsProps {
  designA: DesignAlternative | undefined;
  designB: DesignAlternative | undefined;
  diversity: DesignDiversityResult | null;
  onSelectDesign: (id: string) => void;
  onClose: () => void;
}

function fmtOptArea(v: number | null | undefined): string {
  return typeof v === 'number' ? `${v.toFixed(2)} m²` : 'Unknown';
}

export function CompareDesigns({
  designA,
  designB,
  diversity,
  onSelectDesign,
  onClose,
}: CompareDesignsProps) {
  if (!designA || !designB) {
    return (
      <div className="compare-modal" role="dialog" aria-label="Compare Designs">
        <div className="compare-header">
          <h3>Compare Designs</h3>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <p>Two valid alternatives are required for side-by-side comparison.</p>
      </div>
    );
  }

  const gfaDiff = designA.metrics.totalGfaM2 - designB.metrics.totalGfaM2;
  const uncovDiff =
    designB.metrics.uncoveredGroundM2 - designA.metrics.uncoveredGroundM2;

  const cA = designA.assessment.counts;
  const cB = designB.assessment.counts;

  const strategyLabel = (s: string) =>
    s === 'broad-block'
      ? 'Broad low-rise block'
      : s === 'compact-stepped'
        ? 'Compact stepped building'
        : s;

  const rows: Array<[string, string, string]> = [
    ['Strategy', strategyLabel(designA.strategy), strategyLabel(designB.strategy)],
    ['Storeys', String(designA.metrics.storeys), String(designB.metrics.storeys)],
    ['Height', `${designA.metrics.heightM.toFixed(1)} m`, `${designB.metrics.heightM.toFixed(1)} m`],
    ['Ground Footprint', `${designA.metrics.groundFootprintM2.toFixed(2)} m²`, `${designB.metrics.groundFootprintM2.toFixed(2)} m²`],
    ['Floor Areas', designA.metrics.floorAreasM2.map((a) => a.toFixed(1)).join(' / '), designB.metrics.floorAreasM2.map((a) => a.toFixed(1)).join(' / ')],
    ['Total GFA', `${designA.metrics.totalGfaM2.toFixed(2)} m²`, `${designB.metrics.totalGfaM2.toFixed(2)} m²`],
    ['FAR Used', designA.metrics.farUsed.toFixed(3), designB.metrics.farUsed.toFixed(3)],
    ['Ground Coverage', `${(designA.metrics.groundCoverageRatio * 100).toFixed(1)}%`, `${(designB.metrics.groundCoverageRatio * 100).toFixed(1)}%`],
    ['Uncovered Land', `${designA.metrics.uncoveredGroundM2.toFixed(2)} m²`, `${designB.metrics.uncoveredGroundM2.toFixed(2)} m²`],
    ['Required OSR', fmtOptArea(designA.regulatoryReport.planningBudget.requiredZoningOpenSpace), fmtOptArea(designB.regulatoryReport.planningBudget.requiredZoningOpenSpace)],
    ['Required Planting', fmtOptArea(designA.regulatoryReport.planningBudget.requiredPermeablePlanting), fmtOptArea(designB.regulatoryReport.planningBudget.requiredPermeablePlanting)],
    ['Min Front Clearance', `${designA.metrics.minFrontClearanceM.toFixed(2)} m`, `${designB.metrics.minFrontClearanceM.toFixed(2)} m`],
    ['Min Private Clearance', `${designA.metrics.minPrivateClearanceM.toFixed(2)} m`, `${designB.metrics.minPrivateClearanceM.toFixed(2)} m`],
    ['Checks Passed', String(cA.pass), String(cB.pass)],
    ['Checks Failed', String(cA.fail), String(cB.fail)],
    ['Needs Verification', String(cA.unknown), String(cB.unknown)],
    ['Not Applicable', String(cA.notApplicable), String(cB.notApplicable)],
  ];

  return (
    <div className="compare-modal" role="dialog" aria-label="Compare Designs" data-testid="compare-modal">
      <div className="compare-header">
        <h3>Side-by-Side Design Comparison</h3>
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="compare-notes" data-testid="compare-explanations">
        <p>
          {gfaDiff >= 0
            ? `Design A provides ${gfaDiff.toFixed(2)} m² more gross floor area.`
            : `Design B provides ${Math.abs(gfaDiff).toFixed(2)} m² more gross floor area.`}
        </p>
        <p>
          {uncovDiff >= 0
            ? `Design B leaves ${uncovDiff.toFixed(2)} m² more uncovered ground.`
            : `Design A leaves ${Math.abs(uncovDiff).toFixed(2)} m² more uncovered ground.`}
        </p>
        {diversity && (
          <p>
            Ground diversity: {(diversity.groundDifferenceRatio * 100).toFixed(1)}%
          </p>
        )}
      </div>

      <table className="compare-table">
        <thead>
          <tr>
            <th>Metric</th>
            <th>
              Design A{' '}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onSelectDesign(designA.id);
                  onClose();
                }}
              >
                View 3D
              </button>
            </th>
            <th>
              Design B{' '}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onSelectDesign(designB.id);
                  onClose();
                }}
              >
                View 3D
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, valA, valB]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{valA}</td>
              <td>{valB}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
