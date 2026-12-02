/**
 * Sample Asset report templates — Category: ASSET
 */

const header = [
  { name: 'Report date & time', type: '[REPORT_DATETIME]', required: true, order: 1 },
  { name: 'Site', type: '[SITE_NAME]', required: true, order: 2 },
  { name: 'Reported by', type: '[REPORT_BY]', required: true, order: 3 },
];

const photosAndNotes = [
  {
    name: 'Photos',
    type: 'IMAGES',
    required: false,
    order: 90,
    config: { section: 'Evidence' },
  },
  {
    name: 'Notes',
    type: 'TEXTAREA',
    required: false,
    order: 100,
    config: { section: 'Sign-off' },
  },
];

export const ASSET_REPORT_TEMPLATE = {
  name: 'Asset Condition Report',
  description:
    'Asset condition and maintenance report — asset details, site, condition, faults and recommended actions.',
  category: 'ASSET',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'Asset name',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'Asset details' },
    },
    {
      name: 'Asset tag / ID',
      type: 'TEXT',
      required: false,
      order: 11,
      config: { section: 'Asset details' },
    },
    {
      name: 'Category',
      type: 'TEXT',
      required: false,
      order: 12,
      config: { section: 'Asset details' },
    },
    {
      name: 'Location on site',
      type: 'TEXT',
      required: false,
      order: 13,
      config: { section: 'Asset details' },
    },
    {
      name: 'Report type',
      type: 'SELECT',
      required: true,
      order: 20,
      options: ['Condition check', 'Maintenance', 'Inspection', 'Fault / defect', 'Lifecycle review'],
      config: { section: 'Findings' },
    },
    {
      name: 'Condition',
      type: 'SELECT',
      required: true,
      order: 21,
      options: ['Excellent', 'Good', 'Fair', 'Poor', 'Unserviceable'],
      config: { section: 'Findings' },
    },
    {
      name: 'Status',
      type: 'SELECT',
      required: true,
      order: 22,
      options: ['Operational', 'Under Maintenance', 'Out of Service', 'Disposed'],
      config: { section: 'Findings' },
    },
    {
      name: 'Findings / description',
      type: 'TEXTAREA',
      required: true,
      order: 23,
      config: { section: 'Findings' },
    },
    {
      name: 'Recommended actions',
      type: 'TEXTAREA',
      required: false,
      order: 24,
      config: { section: 'Findings' },
    },
    ...photosAndNotes,
  ],
};

export const ASSET_MAINTENANCE_REPORT_TEMPLATE = {
  name: 'Asset Maintenance Report',
  description: 'Completed or scheduled maintenance record for an asset.',
  category: 'ASSET',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'Asset name',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'Maintenance' },
    },
    {
      name: 'Asset tag / ID',
      type: 'TEXT',
      required: false,
      order: 11,
      config: { section: 'Maintenance' },
    },
    {
      name: 'Maintenance type',
      type: 'SELECT',
      required: true,
      order: 12,
      options: ['Preventive', 'Scheduled', 'Reactive', 'Emergency'],
      config: { section: 'Maintenance' },
    },
    {
      name: 'Work description',
      type: 'TEXTAREA',
      required: true,
      order: 13,
      config: { section: 'Maintenance' },
    },
    {
      name: 'Technician',
      type: 'TEXT',
      required: false,
      order: 14,
      config: { section: 'Maintenance' },
    },
    {
      name: 'Completed date',
      type: 'DATE',
      required: false,
      order: 15,
      config: { section: 'Maintenance' },
    },
    {
      name: 'Result',
      type: 'SELECT',
      required: true,
      order: 16,
      options: ['Completed', 'In Progress', 'Parts required', 'Deferred'],
      config: { section: 'Maintenance' },
    },
    {
      name: 'Next maintenance due',
      type: 'DATE',
      required: false,
      order: 17,
      config: { section: 'Maintenance' },
    },
    ...photosAndNotes,
  ],
};

export const ASSET_FAULT_REPORT_TEMPLATE = {
  name: 'Asset Fault Report',
  description: 'Report a fault or defect on a client or internal asset.',
  category: 'ASSET',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'Asset name',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'Fault' },
    },
    {
      name: 'Asset tag / ID',
      type: 'TEXT',
      required: false,
      order: 11,
      config: { section: 'Fault' },
    },
    {
      name: 'Fault severity',
      type: 'SELECT',
      required: true,
      order: 12,
      options: ['Low', 'Medium', 'High', 'Critical'],
      config: { section: 'Fault' },
    },
    {
      name: 'Is the asset still in service?',
      type: 'YES_NO',
      required: true,
      order: 13,
      config: { section: 'Fault' },
    },
    {
      name: 'Fault description',
      type: 'TEXTAREA',
      required: true,
      order: 14,
      config: { section: 'Fault' },
    },
    {
      name: 'Immediate actions taken',
      type: 'TEXTAREA',
      required: false,
      order: 15,
      config: { section: 'Fault' },
    },
    {
      name: 'Requested follow-up',
      type: 'SELECT',
      required: false,
      order: 16,
      options: ['Inspect', 'Repair', 'Replace', 'Monitor', 'None'],
      config: { section: 'Fault' },
    },
    ...photosAndNotes,
  ],
};

export const ASSET_SAMPLE_TEMPLATES = [
  ASSET_REPORT_TEMPLATE,
  ASSET_MAINTENANCE_REPORT_TEMPLATE,
  ASSET_FAULT_REPORT_TEMPLATE,
];
