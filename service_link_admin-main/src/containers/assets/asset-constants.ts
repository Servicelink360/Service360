/** Asset Register — categories, ratings, columns, report catalogue */

export const ASSET_CATEGORIES: { category: string; subcategory: string }[] = [
  { category: 'Building Infrastructure', subcategory: 'Doors, windows, walls, roofing' },
  { category: 'HVAC & Mechanical', subcategory: 'Air conditioners, pumps, ventilation' },
  { category: 'Electrical Systems', subcategory: 'Switchboards, lighting, generators' },
  { category: 'Plumbing Systems', subcategory: 'Pipes, taps, water heaters' },
  { category: 'Fire Protection', subcategory: 'Extinguishers, alarms, hose reels' },
  { category: 'Cleaning Equipment', subcategory: 'Scrubbers, vacuums, polishers' },
  { category: 'Grounds Equipment', subcategory: 'Mowers, trimmers, blowers' },
  { category: 'Arboriculture Equipment', subcategory: 'Chainsaws, chippers, stump grinders' },
  { category: 'Tools & Machinery', subcategory: 'Power tools, ladders, hand tools' },
  { category: 'Vehicles & Fleet', subcategory: 'Vans, trucks, trailers' },
  { category: 'IT & Technology', subcategory: 'Computers, tablets, printers' },
  { category: 'Furniture & Fixtures', subcategory: 'Desks, chairs, cabinets' },
  { category: 'Security Systems', subcategory: 'CCTV, access control, alarms' },
  { category: 'Solar & Energy Systems', subcategory: 'Solar panels, inverters, batteries' },
  { category: 'Site Infrastructure', subcategory: 'Fences, gates, signage, bollards' },
  { category: 'Other Assets', subcategory: 'Miscellaneous equipment' },
];

const az = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base' });

export const DEFAULT_CATEGORIES = ASSET_CATEGORIES.map((row) => row.category).sort(az);

export const OWNERSHIP_OPTIONS = ['Client', 'Hired', 'Internal', 'Leased', 'Third-party'];

/** Map UI ownership label ↔ API ownership_type */
export function ownershipToApi(label: string): string {
  const s = String(label || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (s === 'company' || s === 'internal') return 'internal';
  if (s === 'customer' || s === 'client') return 'client';
  if (s === 'leased') return 'leased';
  if (s === 'hired') return 'hired';
  if (s === 'third-party' || s === 'third_party') return 'third_party';
  return 'client';
}

export function ownershipFromApi(value: string): string {
  const s = String(value || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (s === 'internal' || s === 'company') return 'Internal';
  if (s === 'client' || s === 'customer') return 'Client';
  if (s === 'leased') return 'Leased';
  if (s === 'hired') return 'Hired';
  if (s === 'third_party' || s === 'third-party') return 'Third-party';
  return 'Client';
}

export const CONDITIONS = [
  { value: 'Excellent', label: '1 — Excellent', hint: 'New or near-new condition' },
  { value: 'Good', label: '2 — Good', hint: 'Fully functional, minor wear' },
  { value: 'Fair', label: '3 — Fair', hint: 'Moderate wear, maintenance required' },
  { value: 'Poor', label: '4 — Poor', hint: 'Significant deterioration' },
  { value: 'Unserviceable', label: '5 — Unserviceable', hint: 'Unsafe or no longer functional' },
];

export const CONDITION_VALUES = CONDITIONS.map((row) => row.value);

export const STATUSES = ['Disposed', 'Operational', 'Out of Service', 'Under Maintenance'];

export const CRITICALITY = ['Critical', 'High', 'Low', 'Medium'];

export const MAINTENANCE_TYPES = ['Emergency', 'Preventive', 'Reactive', 'Scheduled'];
export const MAINTENANCE_STATUSES = ['Cancelled', 'Completed', 'In Progress', 'Scheduled'];

export const INSPECTION_TYPES = ['Compliance', 'Condition', 'Routine', 'Safety'];
export const INSPECTION_RESULTS = ['Failed', 'Passed', 'Requires Attention'];
export const RISK_RATINGS = ['Critical', 'High', 'Low', 'Medium'];

export const ALLOCATION_STATUSES = ['Assigned', 'Damaged', 'Lost', 'Returned'];

export const MOVEMENT_TYPES = ['Disposed', 'Issued', 'Received', 'Returned', 'Transferred'];

export const REPLACEMENT_PRIORITY = ['High', 'Low', 'Medium', 'Urgent'];
export const DISPOSAL_METHODS = ['Recycled', 'Returned', 'Scrapped', 'Sold'];

export const REPORTS = [
  'Asset Allocation Report',
  'Asset Condition Report',
  'Asset Disposal Report',
  'Asset Lifecycle Report',
  'Asset Movement Report',
  'Asset Register Report',
  'Asset Replacement Report',
  'Asset Report by Job Site',
  'Asset Valuation Report',
  'Capital Expenditure Report',
  'Inspection Report',
  'Maintenance Report',
  'Warranty Expiry Report',
].sort(az);

export const ALLOC_COLUMNS: { key: string; label: string }[] = [
  { key: 'assetName', label: 'Asset' },
  { key: 'employeeName', label: 'Employee' },
  { key: 'customer', label: 'Customer' },
  { key: 'jobSite', label: 'Job site' },
  { key: 'allocationDate', label: 'Allocated' },
  { key: 'expectedReturn', label: 'Expected return' },
  { key: 'conditionAtIssue', label: 'Condition at issue' },
  { key: 'status', label: 'Status' },
];

export const INSPECTION_COLUMNS: { key: string; label: string }[] = [
  { key: 'assetName', label: 'Asset' },
  { key: 'type', label: 'Type' },
  { key: 'date', label: 'Date' },
  { key: 'inspector', label: 'Inspector' },
  { key: 'condition', label: 'Condition' },
  { key: 'risk', label: 'Risk' },
  { key: 'result', label: 'Result' },
  { key: 'nextInspection', label: 'Next inspection' },
];

export const MAINTENANCE_COLUMNS: { key: string; label: string }[] = [
  { key: 'assetName', label: 'Asset' },
  { key: 'type', label: 'Type' },
  { key: 'description', label: 'Work description' },
  { key: 'scheduledDate', label: 'Scheduled' },
  { key: 'completedDate', label: 'Completed' },
  { key: 'technician', label: 'Technician' },
  { key: 'totalCost', label: 'Total cost' },
  { key: 'status', label: 'Status' },
];

export const MOVEMENT_COLUMNS: { key: string; label: string }[] = [
  { key: 'assetName', label: 'Asset' },
  { key: 'type', label: 'Type' },
  { key: 'fromLocation', label: 'Previous location' },
  { key: 'toLocation', label: 'New location' },
  { key: 'date', label: 'Date' },
  { key: 'authorisedBy', label: 'Authorised by' },
  { key: 'reason', label: 'Reason' },
];

export const LIFECYCLE_COLUMNS: { key: string; label: string }[] = [
  { key: 'assetName', label: 'Asset' },
  { key: 'purchaseCost', label: 'Purchase cost' },
  { key: 'replacementCost', label: 'Replacement cost' },
  { key: 'usefulLife', label: 'Useful life (yrs)' },
  { key: 'remainingLife', label: 'Remaining (yrs)' },
  { key: 'criticality', label: 'Criticality' },
  { key: 'priority', label: 'Replacement priority' },
  { key: 'plannedYear', label: 'Planned year' },
];
