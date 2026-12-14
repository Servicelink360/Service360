/** Standard credential categories used by compliance roles. */
export const DEFAULT_CREDENTIAL_CATEGORIES: {
  slug: string;
  name: string;
  documents: string;
}[] = [
  {
    slug: 'arboriculture_qualifications',
    name: 'Arboriculture qualifications',
    documents: 'Arboriculture tickets and tree-work competency records',
  },
  {
    slug: 'chainsaw_safety',
    name: 'Chainsaw safety',
    documents: 'Chainsaw operation and cutting safety training',
  },
  {
    slug: 'chemical_handling',
    name: 'Chemical handling',
    documents: 'Safe handling and storage of chemicals and horticultural products',
  },
  {
    slug: 'chemical_safety',
    name: 'Chemical safety',
    documents: 'Chemical safety and hazardous substances awareness',
  },
  {
    slug: 'compliance_management',
    name: 'Compliance management',
    documents: 'Site compliance management and regulatory oversight',
  },
  {
    slug: 'driver_licence',
    name: 'Driver licence',
    documents: 'Current driver licence appropriate to vehicle class',
  },
  {
    slug: 'electrical_licence',
    name: 'Electrical licence',
    documents: 'Electrical worker / contractor licence',
  },
  {
    slug: 'equipment_safety',
    name: 'Equipment safety',
    documents: 'Plant and equipment safe operation training',
  },
  {
    slug: 'incident_reporting',
    name: 'Incident reporting',
    documents: 'Incident and hazard reporting competency',
  },
  {
    slug: 'insurance',
    name: 'Insurance',
    documents: 'Public liability and related certificates of currency',
  },
  {
    slug: 'manual_handling',
    name: 'Manual handling',
    documents: 'Manual handling and safe lifting training',
  },
  {
    slug: 'plumbing_licence',
    name: 'Plumbing licence',
    documents: 'Plumbing and gasfitting licence where required',
  },
  {
    slug: 'ppe',
    name: 'PPE',
    documents: 'PPE acknowledgement and correct use',
  },
  {
    slug: 'qualifications',
    name: 'Qualifications',
    documents: 'Trade or professional qualifications',
  },
  {
    slug: 'site_induction',
    name: 'Site induction',
    documents: 'Site induction and access requirements',
  },
  {
    slug: 'site_safety',
    name: 'Site safety',
    documents: 'Site safety management and WHS responsibilities',
  },
  {
    slug: 'supervision',
    name: 'Supervision',
    documents: 'Supervision of staff and contractors',
  },
  {
    slug: 'technical_training',
    name: 'Technical training',
    documents: 'Role-specific technical training records',
  },
  {
    slug: 'tool_safety',
    name: 'Tool safety',
    documents: 'Hand and power tool safety training',
  },
  {
    slug: 'toolbox_talks',
    name: 'Toolbox talks',
    documents: 'Toolbox talk attendance and facilitation',
  },
  {
    slug: 'trade_qualifications',
    name: 'Trade qualifications',
    documents: 'Recognised trade qualifications and tickets',
  },
  {
    slug: 'vehicle_safety',
    name: 'Vehicle safety',
    documents: 'Vehicle safety, fleet and driving policy acknowledgement',
  },
  {
    slug: 'whs',
    name: 'WHS',
    documents: 'Work health and safety training and responsibilities',
  },
];

export const DEFAULT_CREDENTIAL_ROLES: {
  role: string;
  categoryIds: string[];
  enforced: boolean;
}[] = [
  {
    role: 'Cleaner',
    categoryIds: ['chemical_safety', 'manual_handling', 'ppe'],
    enforced: true,
  },
  {
    role: 'Supervisor',
    categoryIds: ['whs', 'incident_reporting', 'supervision'],
    enforced: true,
  },
  {
    role: 'Team Leader',
    categoryIds: ['site_induction', 'toolbox_talks'],
    enforced: true,
  },
  {
    role: 'Driver',
    categoryIds: ['driver_licence', 'vehicle_safety'],
    enforced: true,
  },
  {
    role: 'Technician',
    categoryIds: ['trade_qualifications', 'technical_training'],
    enforced: true,
  },
  {
    role: 'Gardener',
    categoryIds: ['equipment_safety', 'chemical_handling'],
    enforced: true,
  },
  {
    role: 'Handyman',
    categoryIds: ['tool_safety', 'manual_handling'],
    enforced: true,
  },
  {
    role: 'Arborist',
    categoryIds: ['arboriculture_qualifications', 'chainsaw_safety'],
    enforced: true,
  },
  {
    role: 'Electrician',
    categoryIds: ['electrical_licence'],
    enforced: true,
  },
  {
    role: 'Plumber',
    categoryIds: ['plumbing_licence'],
    enforced: true,
  },
  {
    role: 'Site Manager',
    categoryIds: ['site_safety', 'compliance_management'],
    enforced: true,
  },
  {
    role: 'Contractor',
    categoryIds: ['insurance', 'qualifications', 'site_induction'],
    enforced: true,
  },
];
