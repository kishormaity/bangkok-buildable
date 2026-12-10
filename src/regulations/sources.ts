import type { SourceReference, ZoningProfile } from './types';

export const REGULATORY_SOURCES: Record<string, SourceReference> = {
  bangkokPlan2556: {
    id: 'bangkok-plan-2556',
    instrument: 'Bangkok Comprehensive Plan B.E. 2556',
    clauses: 'Clauses 4 and 22',
    url: 'https://webportal.bangkok.go.th/public/user_files_editor/354/aboutcpud/2556/4law.pdf',
  },
  bmaOrdinance2544: {
    id: 'bma-ordinance-2544',
    instrument: 'Bangkok Building Control Ordinance B.E. 2544',
    clauses: 'Clauses 49–55 and 83–90',
    url: 'https://webportal.bangkok.go.th/public/user_files_editor/76/law/y07.pdf',
  },
  mr55: {
    id: 'mr55-2543',
    instrument: 'Ministerial Regulation No. 55 B.E. 2543',
    clauses: 'Clauses 27, 33, 41, 44 and 50',
    url: 'https://infocenter.oic.go.th/upload/cms/1792382006_7336.pdf',
  },
  bmaPlantingExample: {
    id: 'bma-planting-example',
    instrument: 'BMA Planning Department Annual Report (Worked Planting Example)',
    clauses: 'Page 81',
    url: 'https://webportal.bangkok.go.th/public/user_files_editor/354/aboutcpud/annual%20report/2558.pdf#page=81',
  },
  zoneBoundaries: {
    id: 'bma-zone-boundaries',
    instrument: 'BMA Numbered Zone Boundaries',
    clauses: 'Map 002_cpd56',
    url: 'https://webportal.bangkok.go.th/public/user_files_editor/354/aboutcpud/2556/2556%20detial/002_cpd56.pdf',
  },
};

export const P5_3_PROFILE: ZoningProfile = {
  zoneCode: 'พ.5-3',
  zoneName: 'Commercial Zone (พ.5-3)',
  maxFAR: 10,
  minOSR: 0.03,
  plantingFractionOfOSR: 0.5,
  productLimits: {
    maxStoreys: 3,
    maxHeightM: 10.5,
    maxGfaM2: 1000,
  },
};

export const PRIVATE_BOUNDARY_DESIGN_POLICY_M = 3.0;
