/** Default PPE categories — more can be added on the Categories tab. */
export const CATEGORY_EQUIPMENT: { category: string; equipment: string }[] = [
  { category: 'Head Protection', equipment: 'Safety helmets, hard hats, bump caps' },
  { category: 'Eye Protection', equipment: 'Safety glasses, safety goggles' },
  { category: 'Face Protection', equipment: 'Face shields, welding shields' },
  { category: 'Hearing Protection', equipment: 'Earplugs, earmuffs' },
  { category: 'Respiratory Protection', equipment: 'Dust masks, respirators, replacement filters' },
  {
    category: 'Hand Protection',
    equipment: 'Cut-resistant gloves, chemical-resistant gloves, disposable gloves, welding gloves',
  },
  { category: 'Foot Protection', equipment: 'Safety boots, safety shoes, gumboots' },
  {
    category: 'Body Protection',
    equipment: 'Hi-vis vests, hi-vis shirts, coveralls, protective aprons',
  },
  {
    category: 'Fall Protection',
    equipment: 'Safety harnesses, lanyards, personal fall arrest equipment',
  },
  { category: 'Chemical Protection', equipment: 'Chemical-resistant suits, gloves and aprons' },
  { category: 'Electrical Protection', equipment: 'Insulated gloves, arc-rated clothing' },
  { category: 'Sun Protection', equipment: 'Sunscreen, protective hats, neck protectors' },
  {
    category: 'Tree Work Protection',
    equipment: 'Chainsaw protective trousers, chainsaw boots, forestry helmets',
  },
  { category: 'Weather Protection', equipment: 'Waterproof clothing, thermal protective clothing' },
  { category: 'Knee Protection', equipment: 'Knee pads' },
];

export const DEFAULT_CATEGORIES = CATEGORY_EQUIPMENT.map((row) => row.category);

export const PPE_ICON_LIBRARY: { key: string; label: string; src: string }[] = [
  { key: 'helmet', label: 'Safety helmet', src: '/images/ppe/ppe-helmet.jpg' },
  { key: 'glasses', label: 'Safety glasses', src: '/images/ppe/ppe-glasses.jpg' },
  { key: 'face', label: 'Face shield', src: '/images/ppe/ppe-face.jpg' },
  { key: 'hearing', label: 'Hearing protection', src: '/images/ppe/ppe-hearing.jpg' },
  { key: 'mask', label: 'Respirator / mask', src: '/images/ppe/ppe-mask.jpg' },
  { key: 'gloves', label: 'Gloves', src: '/images/ppe/ppe-gloves.jpg' },
  { key: 'boots', label: 'Safety boots', src: '/images/ppe/ppe-boots.jpg' },
  { key: 'vest', label: 'Hi-vis / clothing', src: '/images/ppe/ppe-vest.jpg' },
  { key: 'harness', label: 'Harness / fall', src: '/images/ppe/ppe-harness.jpg' },
  { key: 'chemical', label: 'Chemical protection', src: '/images/ppe/ppe-chemical.jpg' },
  { key: 'electrical', label: 'Electrical protection', src: '/images/ppe/ppe-electrical.jpg' },
  { key: 'fire', label: 'Heat / fire', src: '/images/ppe/ppe-fire.jpg' },
  { key: 'sun', label: 'Sun protection', src: '/images/ppe/ppe-sun.jpg' },
  { key: 'weather', label: 'Weather protection', src: '/images/ppe/ppe-weather.jpg' },
  { key: 'knee', label: 'Knee protection', src: '/images/ppe/ppe-knee.jpg' },
  { key: 'tree', label: 'Tree / chainsaw', src: '/images/ppe/ppe-tree.jpg' },
  { key: 'general', label: 'General PPE', src: '/images/ppe/ppe-general.jpg' },
];

export const DEFAULT_ICON_KEY = 'general';

export function defaultIconKeyForCategory(category: string): string {
  const map: Record<string, string> = {
    'Head Protection': 'helmet',
    'Eye Protection': 'glasses',
    'Face Protection': 'face',
    'Hearing Protection': 'hearing',
    'Respiratory Protection': 'mask',
    'Hand Protection': 'gloves',
    'Foot Protection': 'boots',
    'Body Protection': 'vest',
    'Fall Protection': 'harness',
    'Chemical Protection': 'chemical',
    'Electrical Protection': 'electrical',
    'Sun Protection': 'sun',
    'Tree Work Protection': 'tree',
    'Weather Protection': 'weather',
    'Knee Protection': 'knee',
  };
  return map[category] || DEFAULT_ICON_KEY;
}

export const REPORTS = [
  'PPE Inventory Report',
  'Employee Allocation Report',
  'PPE Inspection Report',
  'PPE Compliance Report',
  'Low Stock Report',
  'Expired PPE Report',
  'Damaged PPE Report',
  'PPE Replacement Report',
  'PPE Expenditure Report',
  'Stock Movement Report',
  'PPE Requirements by Job Site',
];

export const MOVEMENT_TYPES = [
  'Received',
  'Issued',
  'Returned',
  'Transferred',
  'Disposed',
  'Adjusted',
];

export const ALLOCATION_STATUSES = ['Issued', 'Returned', 'Lost', 'Damaged'];
export const INSPECTION_RESULTS = ['Passed', 'Failed', 'Requires Attention'];
export const CONDITIONS = ['New', 'Good', 'Fair', 'Damaged', 'Expired'];

export const ALLOC_COLUMNS: { key: string; label: string }[] = [
  { key: 'employeeName', label: 'Employee' },
  { key: 'customer', label: 'Customer' },
  { key: 'jobSite', label: 'Job site' },
  { key: 'item', label: 'PPE item' },
  { key: 'quantity', label: 'Qty' },
  { key: 'size', label: 'Size' },
  { key: 'issueDate', label: 'Issue date' },
  { key: 'issuedBy', label: 'Issued by' },
  { key: 'conditionAtIssue', label: 'Condition' },
  { key: 'returnDate', label: 'Return date' },
  { key: 'replacementDue', label: 'Replacement due' },
  { key: 'status', label: 'Status' },
];

export const INSPECTION_COLUMNS: { key: string; label: string }[] = [
  { key: 'item', label: 'PPE item' },
  { key: 'serial', label: 'Serial' },
  { key: 'assignedEmployee', label: 'Assigned employee' },
  { key: 'jobSite', label: 'Job site' },
  { key: 'date', label: 'Inspection date' },
  { key: 'type', label: 'Type' },
  { key: 'inspector', label: 'Inspected by' },
  { key: 'condition', label: 'Condition' },
  { key: 'result', label: 'Result' },
  { key: 'next', label: 'Next due' },
];

export const MOVEMENT_COLUMNS: { key: string; label: string }[] = [
  { key: 'item', label: 'PPE item' },
  { key: 'date', label: 'Date' },
  { key: 'type', label: 'Type' },
  { key: 'quantity', label: 'Qty' },
  { key: 'previousStock', label: 'Previous stock' },
  { key: 'updatedStock', label: 'Updated stock' },
  { key: 'location', label: 'Location' },
  { key: 'processedBy', label: 'Processed by' },
  { key: 'invoice', label: 'Invoice' },
  { key: 'notes', label: 'Notes' },
];
