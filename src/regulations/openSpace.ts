import type { BuildingType } from '../scenario/types';
import { isValidNonNegative, isValidPositive } from './planning';
import { REGULATORY_SOURCES } from './sources';
import type { RuleResult } from './types';

export interface OpenSpaceBudgetResult {
  readonly requiredBmaOpenSpace: number | null;
  readonly requiredNationalOpenSpace: number | null;
  readonly governingOpenSpaceMinimum: number | null;
  readonly rules: readonly RuleResult[];
}

export function evaluateBuildingControlOpenSpace(
  buildingType: BuildingType,
  plotAreaM2: number | null,
  largestFloorAreaM2: number | null,
  requiredZoningOpenSpace: number | null,
  uncoveredGroundM2: number | null | undefined,
): OpenSpaceBudgetResult {
  const ratio = buildingType === 'office' ? 0.1 : 0.3;
  const requiredBmaOpenSpace = isValidPositive(plotAreaM2)
    ? ratio * plotAreaM2
    : null;
  const requiredNationalOpenSpace = isValidPositive(largestFloorAreaM2)
    ? ratio * largestFloorAreaM2
    : null;

  const candidates = [
    requiredZoningOpenSpace,
    requiredBmaOpenSpace,
    requiredNationalOpenSpace,
  ].filter((v): v is number => v !== null);

  const governingOpenSpaceMinimum =
    candidates.length > 0 ? Math.max(...candidates) : null;

  const hasUncovered = isValidNonNegative(uncoveredGroundM2);
  const rules: RuleResult[] = [
    {
      ruleId: 'BMA_OPEN_SPACE',
      label: `BMA Uncovered Ground (${buildingType === 'office' ? '10%' : '30%'} of Plot)`,
      status:
        requiredBmaOpenSpace === null || !hasUncovered
          ? 'UNKNOWN'
          : uncoveredGroundM2 >= requiredBmaOpenSpace
            ? 'PASS'
            : 'FAIL',
      applicable: true,
      requiredValue: requiredBmaOpenSpace,
      actualValue: hasUncovered ? uncoveredGroundM2 : null,
      unit: 'm²',
      formula: `U >= ${ratio} * A`,
      sourceInstrument: REGULATORY_SOURCES.bmaOrdinance2544!.instrument,
      clause: 'Clause 52',
      assumptions: [`Building use: ${buildingType}`],
      missingInfo: [
        ...(requiredBmaOpenSpace === null ? ['Valid plot area'] : []),
        ...(!hasUncovered ? ['Qualifying uncovered ground area (U)'] : []),
      ],
      provenance: 'building-control',
    },
    {
      ruleId: 'MR55_OPEN_SPACE',
      label: `National Uncovered Ground (${buildingType === 'office' ? '10%' : '30%'} of Largest Floor)`,
      status:
        requiredNationalOpenSpace === null || !hasUncovered
          ? 'UNKNOWN'
          : uncoveredGroundM2 >= requiredNationalOpenSpace
            ? 'PASS'
            : 'FAIL',
      applicable: true,
      requiredValue: requiredNationalOpenSpace,
      actualValue: hasUncovered ? uncoveredGroundM2 : null,
      unit: 'm²',
      formula: `U >= ${ratio} * F`,
      sourceInstrument: REGULATORY_SOURCES.mr55!.instrument,
      clause: 'Clause 33',
      assumptions: [`Building use: ${buildingType}`],
      missingInfo: [
        ...(requiredNationalOpenSpace === null ? ['Largest floor area (F)'] : []),
        ...(!hasUncovered ? ['Qualifying uncovered ground area (U)'] : []),
      ],
      provenance: 'building-control',
    },
  ];

  return {
    requiredBmaOpenSpace,
    requiredNationalOpenSpace,
    governingOpenSpaceMinimum,
    rules,
  };
}
