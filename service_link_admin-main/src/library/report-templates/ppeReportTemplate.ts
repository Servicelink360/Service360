/**
 * Sample PPE report templates — Category: PPE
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

export const PPE_REPORT_TEMPLATE = {
  name: 'PPE Inspection Report',
  description:
    'PPE inspection and condition report — item details, wearer, inspection result, defects and actions.',
  category: 'PPE',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'PPE item / type',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'PPE details', placeholder: 'e.g. Hard hat, harness, gloves' },
    },
    {
      name: 'Asset / tag number',
      type: 'TEXT',
      required: false,
      order: 11,
      config: { section: 'PPE details' },
    },
    {
      name: 'Issued to',
      type: 'TEXT',
      required: false,
      order: 12,
      config: { section: 'PPE details' },
    },
    {
      name: 'Inspection type',
      type: 'SELECT',
      required: true,
      order: 20,
      options: ['Routine', 'Pre-use', 'Periodic', 'After incident', 'Return'],
      config: { section: 'Inspection' },
    },
    {
      name: 'Condition',
      type: 'SELECT',
      required: true,
      order: 21,
      options: ['Excellent', 'Good', 'Fair', 'Poor', 'Unserviceable'],
      config: { section: 'Inspection' },
    },
    {
      name: 'Result',
      type: 'SELECT',
      required: true,
      order: 22,
      options: ['Passed', 'Failed', 'Requires attention'],
      config: { section: 'Inspection' },
    },
    {
      name: 'Defects / findings',
      type: 'TEXTAREA',
      required: false,
      order: 23,
      config: { section: 'Inspection' },
    },
    {
      name: 'Actions taken / required',
      type: 'TEXTAREA',
      required: false,
      order: 24,
      config: { section: 'Inspection' },
    },
    ...photosAndNotes,
  ],
};

export const PPE_ALLOCATION_REPORT_TEMPLATE = {
  name: 'PPE Allocation Report',
  description: 'Record PPE issued to staff — item, quantity, job site and acknowledgement.',
  category: 'PPE',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'Employee name',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'Allocation' },
    },
    {
      name: 'PPE item',
      type: 'TEXT',
      required: true,
      order: 11,
      config: { section: 'Allocation' },
    },
    {
      name: 'Quantity',
      type: 'NUMBER',
      required: true,
      order: 12,
      config: { section: 'Allocation' },
    },
    {
      name: 'Size',
      type: 'TEXT',
      required: false,
      order: 13,
      config: { section: 'Allocation' },
    },
    {
      name: 'Condition at issue',
      type: 'SELECT',
      required: true,
      order: 14,
      options: ['New', 'Excellent', 'Good', 'Fair'],
      config: { section: 'Allocation' },
    },
    {
      name: 'Expected return date',
      type: 'DATE',
      required: false,
      order: 15,
      config: { section: 'Allocation' },
    },
    {
      name: 'Employee acknowledgement',
      type: 'YES_NO',
      required: true,
      order: 16,
      config: { section: 'Allocation' },
    },
    ...photosAndNotes,
  ],
};

export const PPE_COMPLIANCE_REPORT_TEMPLATE = {
  name: 'PPE Compliance Report',
  description: 'Site PPE compliance check — required items, gaps and corrective actions.',
  category: 'PPE',
  assignedStaffId: 0,
  items: [
    ...header,
    {
      name: 'Work activity',
      type: 'TEXT',
      required: true,
      order: 10,
      config: { section: 'Compliance', placeholder: 'e.g. Roof work, chemical clean, traffic control' },
    },
    {
      name: 'Required PPE',
      type: 'TEXTAREA',
      required: true,
      order: 11,
      config: { section: 'Compliance' },
    },
    {
      name: 'PPE worn correctly?',
      type: 'YES_NO',
      required: true,
      order: 12,
      config: { section: 'Compliance' },
    },
    {
      name: 'Compliance result',
      type: 'SELECT',
      required: true,
      order: 13,
      options: ['Compliant', 'Minor gaps', 'Non-compliant'],
      config: { section: 'Compliance' },
    },
    {
      name: 'Gaps / observations',
      type: 'TEXTAREA',
      required: false,
      order: 14,
      config: { section: 'Compliance' },
    },
    {
      name: 'Corrective actions',
      type: 'TEXTAREA',
      required: false,
      order: 15,
      config: { section: 'Compliance' },
    },
    ...photosAndNotes,
  ],
};

export const PPE_SAMPLE_TEMPLATES = [
  PPE_REPORT_TEMPLATE,
  PPE_ALLOCATION_REPORT_TEMPLATE,
  PPE_COMPLIANCE_REPORT_TEMPLATE,
];
