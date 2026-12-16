import {
  AppstoreOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  DownOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SwapOutlined,
  TeamOutlined,
  UndoOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { userType } from '@app/constants/statusUser';
import { callAPIAsync } from '@app/library/helpers/api';
import { reportSuccess } from '@app/containers/shared/module-reports/report-toast';
import { Button, Divider, Empty, Input, Modal, Popover, Select, Space, Tabs, message } from 'antd';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import PpeReportsPanel from './PpeReportsPanel';
import {
  ALLOC_COLUMNS,
  CATEGORY_EQUIPMENT,
  CONDITIONS,
  DEFAULT_CATEGORIES,
  DEFAULT_ICON_KEY,
  INSPECTION_COLUMNS,
  INSPECTION_RESULTS,
  MOVEMENT_COLUMNS,
  MOVEMENT_TYPES,
  PPE_ICON_LIBRARY,
  defaultIconKeyForCategory,
} from './ppe-constants';
import './ppe-management.css';
import '../shared/directory-s360.css';

type IconType = React.ComponentType<{ style?: React.CSSProperties; className?: string }>;

const ShieldCheck = SafetyCertificateOutlined;
const Package = AppstoreOutlined;
const Users = TeamOutlined;
const Boxes = AppstoreOutlined;
const TriangleAlert = WarningOutlined;
const PackageX = CloseCircleOutlined;
const ClipboardCheck = CheckCircleOutlined;
const ArrowLeftRight = SwapOutlined;
const ChartColumn = BarChartOutlined;
const Search = SearchOutlined;
const Plus = PlusOutlined;
const Pencil = EditOutlined;
const Eye = EyeOutlined;
const Download = DownloadOutlined;
const Trash2 = DeleteOutlined;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type RecordId = string | number;

type PpeItem = {
  id: string;
  dbId?: RecordId;
  name: string;
  photo: string;
  category: string;
  manufacturer: string;
  model: string;
  serial: string;
  size: string;
  standard: string;
  supplier: string;
  purchaseDate: string;
  unitCost: string;
  total: number;
  issued: number;
  min: number;
  location: string;
  expiry: string;
  condition: string;
  documents: string;
  iconKey: string;
};

type Allocation = {
  id: string;
  dbId?: RecordId;
  ppeItemId?: RecordId;
  employeeId: string;
  employeeName: string;
  company: string;
  customer: string;
  jobSite: string;
  item: string;
  quantity: number;
  size: string;
  issueDate: string;
  issuedBy: string;
  conditionAtIssue: string;
  acknowledgement: string;
  returnDate: string;
  replacementDue: string;
  status: string;
};

type Inspection = {
  id: string;
  dbId?: RecordId;
  ppeItemId?: RecordId;
  item: string;
  serial: string;
  assignedEmployee: string;
  jobSite: string;
  date: string;
  type: string;
  inspector: string;
  condition: string;
  checklist: string;
  defects: string;
  correctiveActions: string;
  photos: string;
  next: string;
  result: string;
};

type Movement = {
  id: string;
  dbId?: RecordId;
  ppeItemId?: RecordId;
  item: string;
  date: string;
  type: string;
  quantity: number;
  previousStock: number;
  updatedStock: number;
  supplier: string;
  location: string;
  processedBy: string;
  invoice: string;
  notes: string;
};

type Snapshot = {
  categories?: string[];
  items: PpeItem[];
  allocations: Allocation[];
  inspections: Inspection[];
  movements: Movement[];
};

type Option = { value: string; label: string };

type StaffOption = { id: string; name: string };

type ModalState =
  | { type: 'item'; row?: PpeItem; category?: string }
  | { type: 'view'; row: PpeItem }
  | { type: 'allocation'; row?: Allocation }
  | { type: 'inspection' }
  | { type: 'movement' }
  | null;

type DataMode = 'loading' | 'live';

type FormValues = Record<string, string>;

/* ------------------------------------------------------------------ */
/* In-memory sample data (used when the API is unavailable)           */
/* ------------------------------------------------------------------ */

const SAMPLE_ITEMS: PpeItem[] = [
  {
    id: 'PPE-001',
    name: 'Safety Helmet',
    photo: '',
    category: 'Head Protection',
    manufacturer: 'ProSafe',
    model: 'HS-100',
    serial: 'HH-1001',
    size: 'M',
    standard: 'AS/NZS 1801',
    supplier: 'Safety Supply Co',
    purchaseDate: '2025-03-12',
    unitCost: '45.00',
    total: 45,
    issued: 12,
    min: 10,
    location: 'Depot store',
    expiry: '',
    condition: 'Good',
    documents: '',
    iconKey: 'helmet',
  },
  {
    id: 'PPE-002',
    name: 'Safety Glasses',
    photo: '',
    category: 'Eye Protection',
    manufacturer: 'ClearView',
    model: 'CV-20',
    serial: 'SG-2002',
    size: 'One size',
    standard: 'AS/NZS 1337',
    supplier: 'Safety Supply Co',
    purchaseDate: '2025-05-01',
    unitCost: '12.50',
    total: 60,
    issued: 38,
    min: 10,
    location: 'Depot store',
    expiry: '',
    condition: 'Good',
    documents: '',
    iconKey: 'glasses',
  },
  {
    id: 'PPE-003',
    name: 'Hi-Vis Vest',
    photo: '',
    category: 'Body Protection',
    manufacturer: 'BrightWear',
    model: 'HV-9',
    serial: 'HV-3003',
    size: 'L',
    standard: 'AS/NZS 4602',
    supplier: 'WorkWear Direct',
    purchaseDate: '2025-02-18',
    unitCost: '18.00',
    total: 80,
    issued: 65,
    min: 10,
    location: 'Depot store',
    expiry: '',
    condition: 'Good',
    documents: '',
    iconKey: 'vest',
  },
  {
    id: 'PPE-004',
    name: 'Safety Gloves',
    photo: '',
    category: 'Hand Protection',
    manufacturer: 'GripMax',
    model: 'GM-Cut',
    serial: 'GL-4004',
    size: 'M',
    standard: 'EN 388',
    supplier: 'Safety Supply Co',
    purchaseDate: '2025-06-20',
    unitCost: '8.75',
    total: 100,
    issued: 92,
    min: 10,
    location: 'Depot store',
    expiry: '',
    condition: 'Good',
    documents: '',
    iconKey: 'gloves',
  },
  {
    id: 'PPE-005',
    name: 'Safety Harness',
    photo: '',
    category: 'Fall Protection',
    manufacturer: 'FallStop',
    model: 'FS-Pro',
    serial: 'FH-5005',
    size: 'Universal',
    standard: 'AS/NZS 1891',
    supplier: 'Height Safety Aust',
    purchaseDate: '2024-11-08',
    unitCost: '220.00',
    total: 15,
    issued: 12,
    min: 5,
    location: 'Height kit cage',
    expiry: '2027-11-08',
    condition: 'Good',
    documents: '',
    iconKey: 'harness',
  },
  {
    id: 'PPE-006',
    name: 'Safety Boots',
    photo: '',
    category: 'Foot Protection',
    manufacturer: 'SteelStep',
    model: 'SS-400',
    serial: 'SB-6006',
    size: '10',
    standard: 'AS/NZS 2210',
    supplier: 'WorkWear Direct',
    purchaseDate: '2025-01-15',
    unitCost: '95.00',
    total: 40,
    issued: 40,
    min: 5,
    location: 'Depot store',
    expiry: '',
    condition: 'Fair',
    documents: '',
    iconKey: 'boots',
  },
];

const EMPTY_SNAPSHOT: Snapshot = {
  categories: [...DEFAULT_CATEGORIES],
  items: [],
  allocations: [],
  inspections: [],
  movements: [],
};

const SAMPLE_ALLOCATIONS: Allocation[] = [
  {
    id: 'ALL-0001',
    ppeItemId: 'PPE-001',
    employeeId: '',
    employeeName: '',
    company: '',
    customer: '',
    jobSite: '',
    item: 'Safety Helmet',
    quantity: 1,
    size: 'M',
    issueDate: '2025-07-01',
    issuedBy: '',
    conditionAtIssue: 'New',
    acknowledgement: '',
    returnDate: '',
    replacementDue: '2026-07-01',
    status: 'Issued',
  },
];

const SAMPLE_INSPECTIONS: Inspection[] = [
  {
    id: 'INS-0001',
    ppeItemId: 'PPE-005',
    item: 'Safety Harness',
    serial: 'FH-5005',
    assignedEmployee: 'Sample Employee',
    jobSite: 'Main depot',
    date: '2025-08-01',
    type: 'Routine',
    inspector: 'Admin',
    condition: 'Good',
    checklist: 'Straps, buckles, stitching',
    defects: '',
    correctiveActions: '',
    photos: '',
    next: '2026-02-01',
    result: 'Passed',
  },
];

const SAMPLE_MOVEMENTS: Movement[] = [
  {
    id: 'MOV-0001',
    ppeItemId: 'PPE-001',
    item: 'Safety Helmet',
    date: '2025-07-01',
    type: 'Issued',
    quantity: 1,
    previousStock: 34,
    updatedStock: 33,
    supplier: 'Safety Supply Co',
    location: 'Depot store',
    processedBy: 'Admin',
    invoice: '',
    notes: 'Issued to Sample Employee',
  },
];

const SAMPLE: Snapshot = {
  categories: [...DEFAULT_CATEGORIES],
  items: SAMPLE_ITEMS,
  allocations: SAMPLE_ALLOCATIONS,
  inspections: SAMPLE_INSPECTIONS,
  movements: SAMPLE_MOVEMENTS,
};

function mergeCategoryList(...lists: (string[] | undefined)[]) {
  const set = new Set<string>();
  for (const list of lists) {
    for (const name of list || []) {
      const trimmed = String(name || '').trim();
      if (trimmed) set.add(trimmed);
    }
  }
  return Array.from(set);
}

type PpeCategoryRow = { id: number; name: string };

const BOOTSTRAP_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const tabs: [string, IconType][] = [
  ['PPE Register', Package],
  ['Allocations', Users],
  ['Inspections', ClipboardCheck],
  ['Stock Movements', ArrowLeftRight],
  ['Categories', AppstoreOutlined],
  ['Reports', ChartColumn],
];

const ALL_STATUSES = 'All statuses';
const ALL_CATEGORIES = 'All categories';
const DIRECTIONS = ['Increase', 'Decrease'];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function isOk(res: any): boolean {
  return Boolean(res) && Number(res.code) === 1;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function profileName(): string {
  try {
    const raw = localStorage.getItem('profile');
    const profile = raw ? JSON.parse(raw) : null;
    return String(profile?.fullName || profile?.username || '');
  } catch {
    return '';
  }
}

function str(value: unknown): string {
  return value == null ? '' : String(value);
}

function stockStatus(row: PpeItem) {
  const available = row.total - row.issued;
  if (available <= 0) return 'Out of Stock';
  if (available <= row.min) return 'Low Stock';
  return 'In Stock';
}

function statusClass(label: string) {
  return label.toLowerCase().replace(/ /g, '-');
}

/** Maps a record status / result onto the existing coloured badge classes. */
function badgeClass(value: string): string {
  switch (value) {
    case 'Issued':
    case 'Returned':
    case 'Passed':
      return 'in-stock';
    case 'Damaged':
    case 'Requires Attention':
      return 'low-stock';
    case 'Lost':
    case 'Failed':
      return 'out-of-stock';
    default:
      return '';
  }
}

function nextCode(prefix: string, existing: string[], pad = 4) {
  const max = existing.reduce((n, id) => {
    const num = Number(String(id).replace(/\D/g, ''));
    return Number.isFinite(num) ? Math.max(n, num) : n;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(pad, '0')}`;
}

function refOf(row: { dbId?: RecordId; id: string }): RecordId {
  return row.dbId ?? row.id;
}

function sameItem(row: PpeItem, ref: RecordId | undefined): boolean {
  if (ref == null || ref === '') return false;
  return String(row.id) === String(ref) || (row.dbId != null && String(row.dbId) === String(ref));
}

function downloadCsv(rows: Record<string, unknown>[], name: string) {
  if (!rows.length) return;
  const hidden = ['icon', 'iconKey', 'dbId', 'ppeItemId'];
  const keys = Object.keys(rows[0]).filter((key) => !hidden.includes(key));
  const csv = [
    keys.join(','),
    ...rows.map((row) =>
      keys.map((key) => `"${String(row[key] ?? '').replace(/"/g, '""')}"`).join(','),
    ),
  ].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${name}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function asRecords<T>(rows: T[]): Record<string, unknown>[] {
  return rows as unknown as Record<string, unknown>[];
}

function normalizeItem(row: any): PpeItem {
  return {
    id: str(row.id),
    dbId: row.dbId,
    name: str(row.name),
    photo: str(row.photo),
    category: str(row.category),
    manufacturer: str(row.manufacturer),
    model: str(row.model),
    serial: str(row.serial),
    size: str(row.size),
    standard: str(row.standard),
    supplier: str(row.supplier),
    purchaseDate: str(row.purchaseDate),
    unitCost: str(row.unitCost),
    total: Number(row.total) || 0,
    issued: Number(row.issued) || 0,
    min: Number(row.min) || 0,
    location: str(row.location),
    expiry: str(row.expiry),
    condition: str(row.condition) || 'Good',
    documents: str(row.documents),
    iconKey: str(row.iconKey) || DEFAULT_ICON_KEY,
  };
}

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

function getPpeIconSrc(key?: string): string {
  return (
    PPE_ICON_LIBRARY.find((row) => row.key === key)?.src
    || PPE_ICON_LIBRARY.find((row) => row.key === DEFAULT_ICON_KEY)?.src
    || '/images/ppe/ppe-general.jpg'
  );
}

function PpeIconThumb({
  iconKey,
  label,
  size = 'md',
}: {
  iconKey?: string;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const src = getPpeIconSrc(iconKey);
  const title = label || PPE_ICON_LIBRARY.find((row) => row.key === iconKey)?.label || 'PPE';
  return (
    <span
      className={`ppe-item-icon ppe-item-icon--photo${size === 'sm' ? ' ppe-item-icon--sm' : ''}`}
      title={title}
    >
      <img src={src} alt="" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */

function Field({
  label,
  name,
  type = 'text',
  value = '',
  required = true,
  className = '',
  placeholder = '',
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  className?: string;
  placeholder?: string;
}) {
  return (
    <label className={className}>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        placeholder={placeholder || undefined}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' && name === 'unitCost' ? '0.01' : undefined}
      />
    </label>
  );
}

function SelectField({
  label,
  name,
  options,
  value = '',
  className = '',
}: {
  label: string;
  name: string;
  options: string[];
  value?: string;
  className?: string;
}) {
  return (
    <label className={className}>
      {label}
      <select name={name} defaultValue={value || options[0]}>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

/** Select fed from the API (staff / sites / companies). Falls back to free text when the list is empty. */
function PickField({
  label,
  name,
  fallbackName,
  options,
  value = '',
  required = true,
  className = '',
}: {
  label: string;
  name: string;
  fallbackName?: string;
  options: Option[];
  value?: string;
  required?: boolean;
  className?: string;
}) {
  if (!options.length) {
    return (
      <Field
        label={label}
        name={fallbackName || name}
        value={value}
        required={required}
        className={className}
      />
    );
  }
  return (
    <label className={className}>
      {label}
      <select name={name} defaultValue={value} required={required}>
        <option value="">{required ? '— Select —' : 'Other'}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

const BUILTIN_LOCATIONS = ['Depot store', 'Height kit cage'];

function buildLocationList(siteOptions: Option[], current = ''): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  const add = (raw: string) => {
    const name = String(raw || '').trim();
    if (!name) return;
    if (name.toLowerCase() === 'other') return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(name);
  };
  for (const name of BUILTIN_LOCATIONS) add(name);
  for (const option of siteOptions) add(option.label || option.value);
  add(current);
  list.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  list.push('Other');
  return list;
}

/**
 * Same control as monthly-report VisitSiteSelect.
 * Do not wrap Select in <label> — that closes the dropdown on click (looks empty).
 */
function LocationField({
  value = '',
  siteOptions = [],
  required = false,
}: {
  value?: string;
  siteOptions?: Option[];
  required?: boolean;
}) {
  const [text, setText] = useState(() => value.trim());

  const locations = useMemo(
    () => buildLocationList(siteOptions, value),
    [siteOptions, value],
  );

  useEffect(() => {
    setText(value.trim());
  }, [value]);

  return (
    <div className="ppe-loc ppe-span-2">
      <span className="ppe-loc__label">Storage location</span>
      <Select
        className="ppe-loc__ac"
        dropdownClassName="ppe-loc-dropdown"
        showSearch
        allowClear
        optionFilterProp="children"
        placeholder="Select site"
        value={text || undefined}
        style={{ width: '100%' }}
        onChange={(next) => setText(String(next || ''))}
        getPopupContainer={() => document.body}
        dropdownStyle={{ zIndex: 11000, maxHeight: 320 }}
        listHeight={320}
        notFoundContent={locations.length ? 'No match' : 'Loading sites…'}
      >
        {locations.map((name) => (
          <Select.Option key={name} value={name}>
            {name}
          </Select.Option>
        ))}
      </Select>
      <input
        type="hidden"
        name="location"
        value={text.trim() || 'Other'}
        required={required}
        readOnly
      />
    </div>
  );
}

function TextArea({
  label,
  name,
  value = '',
  required = false,
  placeholder = '',
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="ppe-span-2">
      {label}
      <textarea
        name={name}
        defaultValue={value}
        required={required}
        placeholder={placeholder}
        rows={3}
      />
    </label>
  );
}

/** Select-or-add category — same UX as personnel type / asset category. */
function CategoryPicker({
  value,
  options,
  onChange,
  onAdd,
  onRemove,
  disabled,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onAdd: (label: string) => void;
  onRemove: (label: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const list = options.length ? options : [...DEFAULT_CATEGORIES];

  const selectCategory = (label: string) => {
    onChange(label);
    setOpen(false);
  };

  const handleAdd = () => {
    const label = newLabel.trim();
    if (!label) {
      message.warning('Enter a category name first');
      return;
    }
    onAdd(label);
    setNewLabel('');
    selectCategory(label);
  };

  const panel = (
    <div
      style={{
        background: '#fff',
        borderRadius: 2,
        boxShadow: '0 3px 6px -4px rgba(0,0,0,.12), 0 6px 16px 0 rgba(0,0,0,.08)',
        width: 360,
        maxWidth: '90vw',
      }}
    >
      <div style={{ maxHeight: 280, overflowY: 'auto', padding: '4px 0' }}>
        {list.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No categories yet" />
        ) : (
          list.map((label) => (
            <div
              key={label}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderBottom: '1px solid #f0f0f0',
                background: value === label ? '#f6ffed' : undefined,
                cursor: 'pointer',
              }}
              onClick={() => selectCategory(label)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  selectCategory(label);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span style={{ flex: 1, fontSize: 14, color: 'rgba(0, 0, 0, 0.88)' }}>{label}</span>
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                aria-label={`Remove ${label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(label);
                }}
              />
            </div>
          ))
        )}
      </div>
      <Divider style={{ margin: 0 }} />
      <div style={{ padding: '8px 12px' }}>
        <Space style={{ width: '100%' }}>
          <Input
            placeholder="New category name"
            value={newLabel}
            disabled={disabled}
            maxLength={100}
            onChange={(event) => setNewLabel(event.target.value)}
            onPressEnter={(event) => {
              event.preventDefault();
              handleAdd();
            }}
            onClick={(event) => event.stopPropagation()}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
              handleAdd();
            }}
          >
            Add
          </Button>
        </Space>
      </div>
    </div>
  );

  return (
    <div className="ppe-category-picker">
      <span className="ppe-loc__label">Category</span>
      <Popover
        content={panel}
        trigger="click"
        open={open && !disabled}
        onOpenChange={(next) => {
          if (!disabled) setOpen(next);
          if (!next) setNewLabel('');
        }}
        placement="bottomLeft"
        overlayStyle={{ padding: 0 }}
        getPopupContainer={() => document.body}
      >
        <div
          className="ppe-category-trigger ant-select ant-select-single ant-select-show-arrow"
          style={{
            width: '100%',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.6 : 1,
          }}
          role="button"
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setOpen((prev) => !prev);
            }
          }}
        >
          <div className="ant-select-selector">
            <span
              className="ant-select-selection-item"
              style={{
                color: value ? 'rgba(0, 0, 0, 0.88)' : 'rgba(0, 0, 0, 0.45)',
                opacity: 1,
              }}
            >
              {value || 'Select or add category'}
            </span>
            <span className="ant-select-arrow" style={{ userSelect: 'none' }}>
              <DownOutlined />
            </span>
          </div>
        </div>
      </Popover>
      <input type="hidden" name="category" value={value} required readOnly />
      <style>{`
        .ppe-category-trigger .ant-select-selector {
          height: 32px;
          align-items: center;
          display: flex;
        }
      `}</style>
    </div>
  );
}

function IconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (key: string) => void;
}) {
  const selected = PPE_ICON_LIBRARY.find((row) => row.key === value) || PPE_ICON_LIBRARY[0];
  return (
    <div className="ppe-span-2 ppe-icon-picker">
      <div className="ppe-icon-picker__head">
        <span>Row icon</span>
        <PpeIconThumb iconKey={selected.key} label={selected.label} size="sm" />
        <small>{selected.label}</small>
      </div>
      <input type="hidden" name="iconKey" value={value} />
      <div className="ppe-icon-library" role="listbox" aria-label="PPE icon library">
        {PPE_ICON_LIBRARY.map((row) => {
          const active = row.key === value;
          return (
            <button
              key={row.key}
              type="button"
              role="option"
              aria-selected={active}
              className={`ppe-icon-option${active ? ' is-active' : ''}`}
              title={row.label}
              onClick={() => onChange(row.key)}
            >
              <PpeIconThumb iconKey={row.key} label={row.label} size="sm" />
              <span>{row.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ItemFormFields({
  row,
  category,
  categories,
  siteOptions,
  onAddCategory,
  onRemoveCategory,
}: {
  row?: PpeItem;
  category?: string;
  categories: string[];
  siteOptions: Option[];
  onAddCategory: (label: string) => void;
  onRemoveCategory: (label: string) => void;
}) {
  const initialCategory = row?.category || category || categories[0] || DEFAULT_CATEGORIES[0];
  const [formCategory, setFormCategory] = useState(initialCategory);
  const [iconKey, setIconKey] = useState(
    row?.iconKey || defaultIconKeyForCategory(initialCategory),
  );
  const [iconTouched, setIconTouched] = useState(Boolean(row?.iconKey));
  const [documents, setDocuments] = useState(() => row?.documents || '');

  return (
    <>
      <IconPicker
        value={iconKey}
        onChange={(key) => {
          setIconTouched(true);
          setIconKey(key);
        }}
      />
      <Field label="PPE name" name="name" value={row?.name} />
      <CategoryPicker
        value={formCategory}
        options={categories}
        onChange={(next) => {
          setFormCategory(next);
          if (!iconTouched) setIconKey(defaultIconKeyForCategory(next));
        }}
        onAdd={onAddCategory}
        onRemove={onRemoveCategory}
      />
      <Field label="Equipment photo URL" name="photo" value={row?.photo} required={false} />
      <Field label="Manufacturer" name="manufacturer" value={row?.manufacturer} required={false} />
      <Field label="Model" name="model" value={row?.model} required={false} />
      <Field label="Serial or batch number" name="serial" value={row?.serial} required={false} />
      <Field label="Size" name="size" value={row?.size} required={false} />
      <Field label="Safety standard" name="standard" value={row?.standard} required={false} />
      <Field label="Supplier" name="supplier" value={row?.supplier} required={false} />
      <Field label="Purchase date" name="purchaseDate" type="date" value={row?.purchaseDate} required={false} />
      <Field label="Unit cost" name="unitCost" type="number" value={row?.unitCost || 0} required={false} />
      <Field label="Total quantity" name="total" type="number" value={row?.total ?? 0} />
      <Field label="Minimum stock level" name="min" type="number" value={row?.min ?? 5} />
      <LocationField value={row?.location || ''} siteOptions={siteOptions} />
      <Field label="Expiry date" name="expiry" type="date" value={row?.expiry} required={false} />
      <SelectField label="Condition" name="condition" options={CONDITIONS} value={row?.condition} />
      <label className="ppe-span-2">
        Supporting documents
        <textarea
          name="documents"
          value={documents}
          onChange={(event) => setDocuments(event.target.value)}
          placeholder="Links, filenames, or notes"
          rows={3}
        />
      </label>
    </>
  );
}

/** Movement fields: Adjusted needs an Increase / Decrease direction. */
function MovementFields({
  items,
  today,
  siteOptions,
}: {
  items: PpeItem[];
  today: string;
  siteOptions: Option[];
}) {
  const [type, setType] = useState(MOVEMENT_TYPES[0]);
  const [adjustInventoryOnly, setAdjustInventoryOnly] = useState(false);
  return (
    <>
      <p className="ppe-span-2" style={{ margin: 0, color: '#65756d', fontSize: 13, lineHeight: 1.4 }}>
        Issue PPE to employees via <strong>Allocations</strong> (that updates issued count and writes an
        audit ledger only). Stock Movements change physical inventory totals — use Received for deliveries,
        and avoid Issued here unless adjusting warehouse stock with no open allocation.
      </p>
      <label>
        PPE item
        <select name="item" required>
          {items.map((row) => (
            <option key={row.id} value={row.id}>{row.name} ({row.id})</option>
          ))}
        </select>
      </label>
      <Field label="Transaction date" name="date" type="date" value={today} />
      <label>
        Movement type
        <select name="type" value={type} onChange={(event) => setType(event.target.value)}>
          {MOVEMENT_TYPES.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </label>
      {type === 'Adjusted' ? (
        <SelectField label="Direction" name="direction" options={DIRECTIONS} />
      ) : (
        <input type="hidden" name="direction" value="" />
      )}
      {type === 'Issued' ? (
        <label className="ppe-span-2" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            name="adjustInventoryOnly"
            value="1"
            checked={adjustInventoryOnly}
            onChange={(event) => setAdjustInventoryOnly(event.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span>
            Adjust inventory only
            <small style={{ display: 'block', fontWeight: 500, color: '#65756d' }}>
              Required when stock is already issued via Allocations. Cuts physical total without creating
              another employee issue — use only for warehouse corrections.
            </small>
          </span>
        </label>
      ) : (
        <input type="hidden" name="adjustInventoryOnly" value="" />
      )}
      <Field label="Quantity" name="quantity" type="number" value={1} />
      <Field label="Supplier" name="supplier" required={false} />
      <LocationField siteOptions={siteOptions} />
      <Field label="Processed by" name="processedBy" value={profileName()} />
      <Field label="Invoice reference" name="invoice" required={false} />
      <TextArea label="Notes" name="notes" />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function PpeManagementPage() {
  const [items, setItems] = useState<PpeItem[]>([]);
  const [categories, setCategories] = useState<string[]>([...DEFAULT_CATEGORIES]);
  const [categoryRows, setCategoryRows] = useState<PpeCategoryRow[]>([]);
  const [newCategory, setNewCategory] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [alloc, setAlloc] = useState<Allocation[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [mode, setMode] = useState<DataMode>('loading');
  const [saving, setSaving] = useState(false);
  const [registerListTab, setRegisterListTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);

  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [sites, setSites] = useState<string[]>([]);
  const [companies, setCompanies] = useState<string[]>([]);
  const [allocCustomer, setAllocCustomer] = useState('');
  const [allocJobSite, setAllocJobSite] = useState('');
  const [allocStaffOptions, setAllocStaffOptions] = useState<StaffOption[]>([]);
  const [allocSiteOptions, setAllocSiteOptions] = useState<string[]>([]);

  const [tab, setTab] = useState(tabs[0][0]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(ALL_STATUSES);
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [modal, setModal] = useState<ModalState>(null);

  const today = todayIso();

  /* ---------------- data loading ---------------- */

  const applySnapshot = useCallback((data: Partial<Snapshot>) => {
    const nextItems = (data.items || []).map(normalizeItem);
    setItems(nextItems);
    const nextCategories = mergeCategoryList(
      [...DEFAULT_CATEGORIES],
      data.categories,
      nextItems.map((row) => row.category),
    );
    setCategories(nextCategories.length ? nextCategories : [...DEFAULT_CATEGORIES]);
    if (Array.isArray((data as any).categoryRows)) {
      setCategoryRows(
        ((data as any).categoryRows as any[])
          .map((row) => ({ id: Number(row.id), name: String(row.name || '').trim() }))
          .filter((row) => row.id > 0 && row.name),
      );
    }
    if ((data as any).deletedCount != null) {
      setDeletedCount(Number((data as any).deletedCount) || 0);
    }
    setAlloc(
      ((data.allocations || []) as Allocation[]).map((row) => ({
        ...row,
        customer: row.customer || row.company || '',
        company: row.company || row.customer || '',
      })),
    );
    setInspections((data.inspections || []) as Inspection[]);
    setMoves((data.movements || []) as Movement[]);
  }, []);

  const loadDeletedCount = useCallback(async () => {
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.PPE}/items/deleted/count`,
        'GET',
        {},
      );
      if (isOk(res)) setDeletedCount(Number(res?.data?.count ?? 0) || 0);
    } catch {
      /* keep previous */
    }
  }, []);

  const loadRegisterItems = useCallback(
    async (listTab: 'active' | 'deleted' = 'active') => {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.PPE}/items`,
        'GET',
        listTab === 'deleted' ? { deleted: '1' } : {},
      );
      if (!isOk(res) || !Array.isArray(res?.data?.rows)) {
        message.error(res?.message || 'Could not load PPE items');
        return;
      }
      setItems((res.data.rows as any[]).map(normalizeItem));
      if (res.data.deletedCount != null) {
        setDeletedCount(Number(res.data.deletedCount) || 0);
      } else {
        void loadDeletedCount();
      }
    },
    [loadDeletedCount],
  );

  const loadSnapshot = useCallback(
    async (initialLoad = false): Promise<boolean> => {
      try {
        const res = await withTimeout(
          callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/bootstrap`, 'GET'),
          BOOTSTRAP_TIMEOUT_MS,
        );
        if (isOk(res) && res.data && Array.isArray(res.data.items)) {
          applySnapshot(res.data);
          setRegisterListTab('active');
          setMode('live');
          void loadDeletedCount();
          return true;
        }
      } catch {
        /* timeout / network / auth hang — fall through */
      }
      if (initialLoad) {
        applySnapshot(EMPTY_SNAPSHOT);
        setMode('live');
      } else {
        message.warning('Could not refresh PPE data from the server.');
        setMode((current) => (current === 'loading' ? 'live' : current));
      }
      return false;
    },
    [applySnapshot, loadDeletedCount],
  );

  useEffect(() => {
    void loadSnapshot(true);
  }, [loadSnapshot]);

  useEffect(() => {
    if (mode !== 'live' || tab !== 'PPE Register') return;
    void loadRegisterItems(registerListTab);
  }, [loadRegisterItems, mode, registerListTab, tab]);

  const loadJobSites = useCallback(async () => {
    try {
      // Same endpoint / parse path as monthly-report + consumables.
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.JOB_SITES}/getSites`,
        'GET',
      );
      const rows: any[] = Array.isArray(res?.data) ? res.data : [];
      setSites(
        Array.from(
          new Set(
            rows
              .map((row) => str(row.name || row.siteName || row.addressName).trim())
              .filter(Boolean),
          ),
        ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
      );
    } catch {
      /* keep previous / defaults */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadOptions = async () => {
      try {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', {
          type: userType.STAFF,
          limit: 500,
          page: 1,
          keyword: '',
          orderBy: 'fullName',
          orderValue: 'ASC',
        });
        const rows: any[] = isOk(res) && Array.isArray(res.data?.rows) ? res.data.rows : [];
        if (!cancelled) {
          setStaff(
            rows
              .map((row) => ({
                id: str(row.id),
                name: str(row.fullName || row.username || row.email).trim(),
              }))
              .filter((row) => row.id && row.name),
          );
        }
      } catch {
        /* free-text fallback */
      }
      if (!cancelled) await loadJobSites();
      try {
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.COMPANIES}/options`, 'GET');
        const rows: any[] = isOk(res) && Array.isArray(res.data) ? res.data : [];
        if (!cancelled) {
          setCompanies(
            Array.from(
              new Set(rows.map((row) => str(row.name || row.companyName).trim()).filter(Boolean)),
            ),
          );
        }
      } catch {
        /* free-text fallback */
      }
    };
    void loadOptions();
    return () => {
      cancelled = true;
    };
  }, [loadJobSites]);

  useEffect(() => {
    if (modal?.type === 'item' || modal?.type === 'movement' || modal?.type === 'allocation') {
      void loadJobSites();
    }
  }, [modal?.type, loadJobSites]);

  const loadAllocStaffOptions = useCallback(
    async (customer: string, jobSite: string) => {
      const companyName = String(customer || '').trim();
      if (!companyName || mode !== 'live') {
        setAllocStaffOptions(staff);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.PPE}/staff-options`,
          'GET',
          {
            companyName,
            customer: companyName,
            ...(jobSite ? { siteName: jobSite, jobSite } : {}),
          },
        );
        const rows: any[] = isOk(res) && Array.isArray(res.data) ? res.data : [];
        const mapped = rows
          .map((row) => ({
            id: str(row.id),
            name: str(row.name || row.fullName).trim(),
          }))
          .filter((row) => row.id && row.name);
        setAllocStaffOptions(mapped.length ? mapped : staff);
      } catch {
        setAllocStaffOptions(staff);
      }
    },
    [mode, staff],
  );

  const loadAllocSiteOptions = useCallback(
    async (customer: string) => {
      const companyName = String(customer || '').trim();
      if (!companyName || mode !== 'live') {
        setAllocSiteOptions(sites);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.PPE}/site-options`,
          'GET',
          { companyName, customer: companyName },
        );
        const rows: any[] = isOk(res) && Array.isArray(res.data) ? res.data : [];
        const names = rows.map((row) => str(row).trim()).filter(Boolean);
        setAllocSiteOptions(names.length ? names : sites);
      } catch {
        setAllocSiteOptions(sites);
      }
    },
    [mode, sites],
  );

  useEffect(() => {
    if (modal?.type !== 'allocation') return;
    void loadAllocStaffOptions(allocCustomer, allocJobSite);
    void loadAllocSiteOptions(allocCustomer);
  }, [
    modal?.type,
    allocCustomer,
    allocJobSite,
    loadAllocStaffOptions,
    loadAllocSiteOptions,
  ]);

  const openAllocationModal = (row?: Allocation) => {
    const customer = row?.customer || row?.company || companies[0] || '';
    setAllocCustomer(customer);
    setAllocJobSite(row?.jobSite || '');
    setModal({ type: 'allocation', row });
  };

  const staffOptions = useMemo<Option[]>(
    () => staff.map((row) => ({ value: row.id, label: row.name })),
    [staff],
  );
  const allocStaffSelectOptions = useMemo<Option[]>(
    () =>
      (allocStaffOptions.length ? allocStaffOptions : staff).map((row) => ({
        value: row.id,
        label: row.name,
      })),
    [allocStaffOptions, staff],
  );
  const staffNameOptions = useMemo<Option[]>(
    () => staff.map((row) => ({ value: row.name, label: row.name })),
    [staff],
  );
  const siteOptions = useMemo<Option[]>(() => {
    const names = new Set<string>();
    for (const name of sites) {
      const trimmed = name.trim();
      if (trimmed) names.add(trimmed);
    }
    for (const row of items) {
      const loc = str(row.location).trim();
      if (loc && loc.toLowerCase() !== 'other') names.add(loc);
    }
    return Array.from(names)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((name) => ({ value: name, label: name }));
  }, [sites, items]);
  const allocSiteSelectOptions = useMemo<Option[]>(() => {
    const names = allocSiteOptions.length ? allocSiteOptions : sites;
    return names
      .map((name) => name.trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((name) => ({ value: name, label: name }));
  }, [allocSiteOptions, sites]);
  const companyOptions = useMemo<Option[]>(
    () => companies.map((name) => ({ value: name, label: name })),
    [companies],
  );

  /* ---------------- derived data ---------------- */

  const total = items.reduce((sum, row) => sum + row.total, 0);
  const issued = items.reduce((sum, row) => sum + row.issued, 0);

  const cards: [string, number, IconType, string][] = [
    ['Total PPE Units', total, Package, 'green'],
    ['Allocated Units', issued, Users, 'blue'],
    ['Available Stock', total - issued, Boxes, 'green'],
    ['Low Stock Items', items.filter((row) => stockStatus(row) === 'Low Stock').length, TriangleAlert, 'amber'],
    ['Out of Stock', items.filter((row) => stockStatus(row) === 'Out of Stock').length, PackageX, 'red'],
    [
      'Inspections Due',
      inspections.filter((row) => row.next && row.next <= today).length,
      ClipboardCheck,
      'blue',
    ],
  ];

  const categoryStats = useMemo(
    () =>
      categories.map((category) => {
        const inCategory = items.filter((item) => item.category === category);
        const equipment =
          CATEGORY_EQUIPMENT.find((row) => row.category === category)?.equipment || '';
        return {
          category,
          equipment,
          itemCount: inCategory.length,
          units: inCategory.reduce((sum, item) => sum + item.total, 0),
        };
      }),
    [categories, items],
  );

  const reloadCategories = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.PPE}/categories`,
      'GET',
      {},
    );
    if (!isOk(res)) {
      message.error(res?.message || 'Could not load PPE categories');
      return;
    }
    const rows: PpeCategoryRow[] = Array.isArray(res?.data?.rows)
      ? res.data.rows
          .map((row: any) => ({ id: Number(row.id), name: String(row.name || '').trim() }))
          .filter((row: PpeCategoryRow) => row.id > 0 && row.name)
      : [];
    setCategoryRows(rows);
    setCategories(rows.length ? rows.map((row) => row.name) : [...DEFAULT_CATEGORIES]);
    try {
      localStorage.removeItem('ppe-categories-list');
      localStorage.removeItem('ppe-custom-categories');
    } catch {
      /* ignore */
    }
  }, []);

  const addCategory = async (rawName?: string) => {
    const name = String(rawName ?? newCategory).trim();
    if (!name) {
      message.warning('Enter a category name');
      return;
    }
    if (categories.some((row) => row.toLowerCase() === name.toLowerCase())) {
      if (rawName == null) message.warning('That category already exists');
      return;
    }
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.PPE}/categories`,
      'POST',
      { name },
    );
    if (!isOk(res)) {
      message.error(res?.message || 'Could not add category');
      return;
    }
    await reloadCategories();
    if (rawName == null) setNewCategory('');
    reportSuccess(`Category “${name}” added successfully`, 'ppe-category-add-ok');
  };

  const startEditCategory = (category: string) => {
    setEditingCategory(category);
    setEditCategoryName(category);
  };

  const cancelEditCategory = () => {
    setEditingCategory(null);
    setEditCategoryName('');
  };

  const saveEditCategory = async () => {
    if (!editingCategory) return;
    const name = editCategoryName.trim();
    if (!name) {
      message.warning('Enter a category name');
      return;
    }
    if (
      name.toLowerCase() !== editingCategory.toLowerCase() &&
      categories.some((row) => row.toLowerCase() === name.toLowerCase())
    ) {
      message.warning('That category already exists');
      return;
    }
    const row = categoryRows.find(
      (item) => item.name.toLowerCase() === editingCategory.toLowerCase(),
    );
    if (!row) {
      message.error('Category was not found on the server');
      return;
    }
    const from = editingCategory;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.PPE}/categories/${row.id}`,
      'PATCH',
      { name },
    );
    if (!isOk(res)) {
      message.error(res?.message || 'Could not rename category');
      return;
    }
    await reloadCategories();
    if (from !== name) {
      setItems((current) =>
        current.map((item) => (item.category === from ? { ...item, category: name } : item)),
      );
      if (categoryFilter === from) setCategoryFilter(name);
    }
    cancelEditCategory();
    reportSuccess(`Category renamed to “${name}” successfully`, 'ppe-category-rename-ok');
  };

  const removeCategory = (category: string) => {
    const row = categoryRows.find(
      (item) => item.name.toLowerCase() === category.toLowerCase(),
    );
    if (!row) {
      message.error('Category was not found on the server');
      return;
    }
    Modal.confirm({
      title: `Remove category “${category}”?`,
      content: 'This category will be removed from the list.',
      okText: 'Remove',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.PPE}/categories/${row.id}`,
          'DELETE',
          {},
        );
        if (!isOk(res)) {
          message.error(res?.message || 'Remove or reassign PPE items in this category first');
          return;
        }
        await reloadCategories();
        if (categoryFilter === category) setCategoryFilter(ALL_CATEGORIES);
        if (editingCategory === category) cancelEditCategory();
        reportSuccess('Category removed successfully', 'ppe-category-remove-ok');
      },
    });
  };

  const visible = useMemo(
    () =>
      items.filter((row) => {
        const haystack = `${row.name} ${row.id} ${row.category} ${row.serial} ${row.manufacturer}`.toLowerCase();
        const matchesQuery = haystack.includes(query.toLowerCase());
        const matchesFilter = filter === ALL_STATUSES || stockStatus(row) === filter;
        const matchesCategory = categoryFilter === ALL_CATEGORIES || row.category === categoryFilter;
        return matchesQuery && matchesFilter && matchesCategory;
      }),
    [items, query, filter, categoryFilter],
  );

  /* ---------------- write helper ---------------- */

  /** Live: call the API then reload the snapshot. Demo: apply the change in memory. */
  const write = async (
    call: () => Promise<any>,
    applyLocal: () => void,
    failure = 'Could not save',
  ): Promise<boolean> => {
    if (mode === 'live') {
      let res: any = null;
      try {
        res = await call();
      } catch {
        res = null;
      }
      if (!isOk(res)) {
        message.error(res?.message || failure);
        return false;
      }
      await loadSnapshot();
      return true;
    }
    applyLocal();
    return true;
  };

  /* ---------------- actions ---------------- */

  const openAddItem = (category?: string) => setModal({ type: 'item', category });

  const openCategory = (category: string) => {
    setCategoryFilter(category);
    setQuery('');
    setFilter(ALL_STATUSES);
    setRegisterListTab('active');
    setTab('PPE Register');
  };

  const deleteItem = (row: PpeItem) => {
    const permanent = registerListTab === 'deleted';
    Modal.confirm({
      title: permanent ? `Permanently delete ${row.name}?` : `Remove ${row.name}?`,
      content: permanent
        ? 'This cannot be undone.'
        : 'You can restore it later from the Deleted tab.',
      okText: permanent ? 'Delete permanently' : 'Move to Deleted',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        if (mode === 'live') {
          let res: any = null;
          try {
            res = await callAPIAsync(
              serviceType.COMMON,
              `${endPoint.PPE}/items/${refOf(row)}`,
              'DELETE',
            );
          } catch {
            res = null;
          }
          if (!isOk(res)) {
            message.error(res?.message || 'Could not delete PPE item');
            return;
          }
          await loadRegisterItems(registerListTab);
          void loadDeletedCount();
          if (registerListTab === 'active') await loadSnapshot(false);
        } else {
          setItems((current) => current.filter((item) => item.id !== row.id));
        }
        reportSuccess(
          permanent ? 'PPE item permanently deleted' : 'PPE item moved to Deleted',
          'ppe-item-delete-ok',
        );
      },
    });
  };

  const restoreItem = (row: PpeItem) => {
    Modal.confirm({
      title: `Restore ${row.name}?`,
      content: 'This item will return to the PPE Register list.',
      okText: 'Restore',
      cancelText: 'Cancel',
      onOk: async () => {
        if (mode === 'live') {
          const res = await callAPIAsync(
            serviceType.COMMON,
            `${endPoint.PPE}/items/${refOf(row)}/restore`,
            'PATCH',
            {},
          );
          if (!isOk(res)) {
            message.error(res?.message || 'Could not restore PPE item');
            return;
          }
          await loadRegisterItems('deleted');
          void loadDeletedCount();
        } else {
          setItems((current) => current.filter((item) => item.id !== row.id));
        }
        reportSuccess('PPE item restored successfully', 'ppe-item-restore-ok');
      },
    });
  };

  const updateAllocation = (row: Allocation, status: 'Returned' | 'Lost' | 'Damaged') => {
    Modal.confirm({
      title: `Mark allocation as ${status}?`,
      content: `${row.employeeName} · ${row.item}`,
      okText: `Mark ${status}`,
      okType: status === 'Returned' ? 'primary' : 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        await updateAllocationConfirmed(row, status);
      },
    });
  };

  const updateAllocationConfirmed = async (
    row: Allocation,
    status: 'Returned' | 'Lost' | 'Damaged',
  ) => {
    const processedBy = profileName();
    const ok = await write(
      () =>
        callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/allocations/${refOf(row)}`, 'PATCH', {
          status,
          returnDate: status === 'Returned' ? today : undefined,
          processedBy,
        }),
      () => {
        const item = items.find((entry) => sameItem(entry, row.ppeItemId) || entry.name === row.item);
        setAlloc((current) =>
          current.map((entry) =>
            entry.id === row.id
              ? { ...entry, status, returnDate: status === 'Returned' ? today : entry.returnDate }
              : entry,
          ),
        );
        if (!item) return;
        const issuedAfter = Math.max(0, item.issued - row.quantity);
        const totalAfter = status === 'Returned' ? item.total : Math.max(issuedAfter, item.total - row.quantity);
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  issued: issuedAfter,
                  total: totalAfter,
                  condition: status === 'Damaged' ? 'Damaged' : entry.condition,
                }
              : entry,
          ),
        );
        setMoves((current) => [
          {
            id: nextCode('MOV', current.map((entry) => entry.id)),
            ppeItemId: item.id,
            item: item.name,
            date: today,
            type: status === 'Returned' ? 'Returned' : 'Disposed',
            quantity: row.quantity,
            previousStock: status === 'Returned' ? item.total - item.issued : item.total,
            updatedStock: status === 'Returned' ? totalAfter - issuedAfter : totalAfter,
            supplier: item.supplier,
            location: item.location,
            processedBy: processedBy || row.issuedBy,
            invoice: '',
            notes: status === 'Returned' ? `Returned from ${row.employeeName}` : `${status}: ${row.employeeName}`,
          },
          ...current,
        ]);
      },
      'Could not update allocation',
    );
    if (ok) reportSuccess(`Allocation marked ${status} successfully`, 'ppe-allocation-ok');
  };

  const saveItemRecord = async (old: PpeItem | undefined, form: FormValues): Promise<boolean> => {
    const totalQty = Number(form.total);
    const issuedQty = old?.issued || 0;
    if (!Number.isFinite(totalQty) || totalQty < issuedQty) {
      message.error('Total cannot be less than issued stock.');
      return false;
    }
    if (!String(form.category || '').trim()) {
      message.error('Category is required');
      return false;
    }
    addCategory(form.category);
    const fields = {
      name: form.name,
      photo: form.photo || '',
      category: form.category,
      manufacturer: form.manufacturer || '',
      model: form.model || '',
      serial: form.serial || '',
      size: form.size || '',
      standard: form.standard || '',
      supplier: form.supplier || '',
      purchaseDate: form.purchaseDate || '',
      unitCost: form.unitCost || '',
      total: totalQty,
      min: Number(form.min) || 0,
      location: form.location || '',
      expiry: form.expiry || '',
      condition: form.condition || 'Good',
      documents: form.documents || '',
      iconKey: form.iconKey || defaultIconKeyForCategory(form.category) || DEFAULT_ICON_KEY,
    };
    return write(
      () =>
        callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/items`, 'POST', {
          ...fields,
          id: old?.id,
          dbId: old?.dbId,
        }),
      () => {
        const record: PpeItem = {
          ...fields,
          id: old?.id || nextCode('PPE', items.map((row) => row.id), 3),
          issued: issuedQty,
        };
        setItems((current) =>
          old ? current.map((item) => (item.id === old.id ? record : item)) : [...current, record],
        );
      },
      'Could not save PPE item',
    );
  };

  const saveAllocation = async (form: FormValues): Promise<boolean> => {
    const editing = modal?.type === 'allocation' ? modal.row : undefined;
    const selected = items.find((item) => item.id === form.item) ||
      (editing ? items.find((item) => item.id === editing.ppeItemId || item.name === editing.item) : undefined);
    const qty = Number(form.quantity);
    if (!selected || !Number.isFinite(qty) || qty <= 0) {
      message.error('Select a PPE item and quantity');
      return false;
    }
    if (!editing && qty > selected.total - selected.issued) {
      message.error('Insufficient stock');
      return false;
    }
    const pool = allocStaffOptions.length ? allocStaffOptions : staff;
    const person = pool.find((row) => row.id === form.staffId);
    const employeeName = person?.name || form.employeeName || editing?.employeeName || '';
    if (!employeeName) {
      message.error("Select an employee assigned to this customer's sites");
      return false;
    }
    const customer =
      form.customer ||
      form.customerText ||
      form.company ||
      form.companyText ||
      allocCustomer ||
      companies[0] ||
      '';
    const payload = {
      ppeItemId: selected.dbId ?? selected.id,
      employeeId: person?.id || editing?.employeeId || '',
      employeeName,
      company: customer,
      customer,
      jobSite: form.jobSite || allocJobSite || '',
      quantity: qty,
      size: form.size || selected.size,
      issueDate: form.issueDate,
      issuedBy: form.issuedBy,
      conditionAtIssue: form.conditionAtIssue,
      acknowledgement: form.acknowledgement || '',
      returnDate: form.returnDate || '',
      replacementDue: form.replacementDue || '',
      status: editing?.status || 'Issued',
    };
    if (editing) {
      return write(
        () =>
          callAPIAsync(
            serviceType.COMMON,
            `${endPoint.PPE}/allocations/${editing.id}`,
            'PATCH',
            payload,
          ),
        () => {
          setAlloc((current) =>
            current.map((row) =>
              row.id === editing.id
                ? {
                    ...row,
                    ...payload,
                    ppeItemId: selected.id,
                    item: selected.name,
                    customer,
                    company: customer,
                  }
                : row,
            ),
          );
        },
        'Could not update allocation',
      );
    }
    return write(
      () => callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/allocations`, 'POST', payload),
      () => {
        const available = selected.total - selected.issued;
        setItems((current) =>
          current.map((item) =>
            item.id === selected.id ? { ...item, issued: item.issued + qty } : item,
          ),
        );
        setAlloc((current) => [
          {
            id: nextCode('ALL', current.map((row) => row.id)),
            ppeItemId: selected.id,
            item: selected.name,
            ...payload,
            customer,
            company: customer,
          },
          ...current,
        ]);
        setMoves((current) => [
          {
            id: nextCode('MOV', current.map((row) => row.id)),
            ppeItemId: selected.id,
            item: selected.name,
            date: form.issueDate,
            type: 'Issued',
            quantity: qty,
            previousStock: available,
            updatedStock: available - qty,
            supplier: selected.supplier,
            location: selected.location,
            processedBy: form.issuedBy,
            invoice: '',
            notes: `Issued to ${employeeName}`,
          },
          ...current,
        ]);
      },
      'Could not save allocation',
    );
  };

  const deleteAllocation = (row: Allocation) => {
    Modal.confirm({
      title: 'Delete this allocation?',
      content: 'Issued stock is returned to available when status is still Issued.',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        const ok = await write(
          () =>
            callAPIAsync(
              serviceType.COMMON,
              `${endPoint.PPE}/allocations/${row.id}`,
              'DELETE',
              {},
            ),
          () => {
            setAlloc((current) => current.filter((item) => item.id !== row.id));
            if (row.status === 'Issued' && row.ppeItemId) {
              setItems((current) =>
                current.map((item) =>
                  item.id === row.ppeItemId || item.name === row.item
                    ? { ...item, issued: Math.max(0, item.issued - row.quantity) }
                    : item,
                ),
              );
            }
          },
          'Could not delete allocation',
        );
        if (ok) reportSuccess('Allocation deleted successfully', 'ppe-allocation-delete-ok');
      },
    });
  };

  const saveInspection = async (form: FormValues): Promise<boolean> => {
    const selected = items.find((item) => item.id === form.item);
    if (!selected) {
      message.error('Select a PPE item');
      return false;
    }
    const payload = {
      ppeItemId: selected.dbId ?? selected.id,
      serial: form.serial || selected.serial,
      assignedEmployee: form.assignedEmployee || form.assignedEmployeeText || '',
      jobSite: form.jobSite || '',
      date: form.date,
      type: form.type || 'Routine',
      inspector: form.inspector,
      condition: form.condition || selected.condition,
      checklist: form.checklist || '',
      defects: form.defects || '',
      correctiveActions: form.correctiveActions || '',
      photos: form.photos || '',
      next: form.next || '',
      result: form.result,
    };
    return write(
      () => callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/inspections`, 'POST', payload),
      () => {
        setInspections((current) => [
          {
            id: nextCode('INS', current.map((row) => row.id)),
            ppeItemId: selected.id,
            item: selected.name,
            ...payload,
          },
          ...current,
        ]);
        setItems((current) =>
          current.map((item) =>
            item.id === selected.id ? { ...item, condition: payload.condition } : item,
          ),
        );
      },
      'Could not save inspection',
    );
  };

  const saveMovement = async (form: FormValues): Promise<boolean> => {
    const selected = items.find((item) => item.id === form.item);
    const qty = Number(form.quantity);
    const type = form.type;
    if (!selected || !Number.isFinite(qty) || qty <= 0) {
      message.error('Select a PPE item and enter a quantity');
      return false;
    }
    const direction = type === 'Adjusted' ? form.direction || 'Increase' : '';
    let delta = 0;
    if (type === 'Received' || type === 'Returned') delta = qty;
    else if (type === 'Issued' || type === 'Disposed' || type === 'Transferred') delta = -qty;
    else if (type === 'Adjusted') delta = direction === 'Decrease' ? -qty : qty;
    const previous = selected.total;
    const updated = previous + delta;
    if (updated < selected.issued) {
      message.error('Insufficient available stock');
      return false;
    }
    const adjustInventoryOnly = ['1', 'on', 'true', 'yes'].includes(
      String(form.adjustInventoryOnly || '').trim().toLowerCase(),
    );
    if (type === 'Issued' && !adjustInventoryOnly && selected.issued > 0) {
      message.error(
        'Use Allocations to issue to employees. Tick “Adjust inventory only” for warehouse corrections when stock is already allocated.',
      );
      return false;
    }
    const payload = {
      ppeItemId: selected.dbId ?? selected.id,
      date: form.date,
      type,
      direction,
      quantity: qty,
      adjustInventoryOnly,
      supplier: form.supplier || selected.supplier,
      location: form.location || selected.location,
      processedBy: form.processedBy || '',
      invoice: form.invoice || '',
      notes: form.notes || '',
    };
    return write(
      () => callAPIAsync(serviceType.COMMON, `${endPoint.PPE}/movements`, 'POST', payload),
      () => {
        setItems((current) =>
          current.map((item) => (item.id === selected.id ? { ...item, total: updated } : item)),
        );
        setMoves((current) => [
          {
            id: nextCode('MOV', current.map((row) => row.id)),
            ppeItemId: selected.id,
            item: selected.name,
            date: payload.date,
            type,
            quantity: qty,
            previousStock: previous,
            updatedStock: updated,
            supplier: payload.supplier,
            location: payload.location,
            processedBy: payload.processedBy,
            invoice: payload.invoice,
            notes: payload.notes,
          },
          ...current,
        ]);
      },
      'Could not save stock movement',
    );
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!modal || modal.type === 'view' || saving) return;
    const current = modal;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as FormValues;
    setSaving(true);
    try {
      let ok = false;
      if (current.type === 'item') ok = await saveItemRecord(current.row, form);
      else if (current.type === 'allocation') ok = await saveAllocation(form);
      else if (current.type === 'inspection') ok = await saveInspection(form);
      else if (current.type === 'movement') ok = await saveMovement(form);
      if (ok) setModal(null);
    } finally {
      setSaving(false);
    }
  };

  /* ---------------- tables ---------------- */

  const renderCell = (key: string, value: unknown): React.ReactNode => {
    const text = str(value);
    if (!text) return '';
    if (key === 'status' || key === 'result') {
      return <span className={`ppe-status ${badgeClass(text)}`}>{text}</span>;
    }
    return text;
  };

  const dataTable = <T extends { id: string }>(
    rows: T[],
    columns: { key: string; label: string }[],
    actions?: (row: T) => React.ReactNode,
  ) => {
    const span = columns.length + (actions ? 1 : 0);
    return (
      <div className="ppe-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((column) => <th key={column.key}>{column.label}</th>)}
              {actions && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.id}>
                  {columns.map((column) => (
                    <td key={column.key}>
                      {renderCell(column.key, (row as unknown as Record<string, unknown>)[column.key])}
                    </td>
                  ))}
                  {actions && <td>{actions(row)}</td>}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={span} className="ppe-empty">No records yet</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const modalTitle = (state: NonNullable<ModalState>) => {
    switch (state.type) {
      case 'view':
        return 'PPE Details';
      case 'item':
        return state.row ? 'Edit PPE' : 'Add PPE';
      case 'allocation':
        return state.row ? 'Edit allocation' : 'Issue PPE';
      case 'inspection':
        return 'New Inspection';
      default:
        return 'New Stock Movement';
    }
  };

  const itemSelect = (
    <label>
      PPE item
      <select
        name="item"
        required
        defaultValue={
          modal?.type === 'allocation' && modal.row
            ? String(modal.row.ppeItemId || items.find((i) => i.name === modal.row?.item)?.id || '')
            : items[0]?.id || ''
        }
      >
        {items.map((row) => (
          <option key={row.id} value={row.id}>{row.name} ({row.id})</option>
        ))}
      </select>
    </label>
  );

  /* ---------------- render ---------------- */

  const primaryAction = () => {
    if (tab === 'PPE Register') openAddItem();
    else if (tab === 'Allocations') openAllocationModal();
    else if (tab === 'Inspections') setModal({ type: 'inspection' });
    else if (tab === 'Stock Movements') setModal({ type: 'movement' });
  };

  const primaryLabel =
    tab === 'PPE Register' && registerListTab === 'active'
      ? 'Add PPE'
      : tab === 'Allocations'
        ? 'New allocation'
        : tab === 'Inspections'
          ? 'New inspection'
          : tab === 'Stock Movements'
            ? 'New movement'
            : '';

  return (
    <Layout title="PPE Management">
      <main className="ppe-page">
        <header className="ppe-heading">
          <div className="ppe-title">
            <span className="ppe-emblem"><ShieldCheck /></span>
            <div>
              <h1>PPE Management</h1>
              <p>Manage equipment, stock, allocations and compliance</p>
            </div>
          </div>
          {primaryLabel ? (
            <button type="button" className="ppe-primary" onClick={primaryAction}>
              <Plus /> {primaryLabel}
            </button>
          ) : null}
        </header>

        <section className="ppe-metrics">
          {cards.map(([label, value, Icon, color]) => (
            <article className={`ppe-metric ${color}`} key={label}>
              <Icon />
              <div>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            </article>
          ))}
        </section>

        <nav className="ppe-tabs">
          {tabs.map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              className={tab === name ? 'active' : ''}
              onClick={() => setTab(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>

        <section className="ppe-panel">
          <div className="ppe-toolbar">
            <h2>{tab}</h2>
            <div className="ppe-tools">
              {tab === 'PPE Register' ? (
                <>
                  <label className="ppe-search">
                    <Search />
                    <input
                      placeholder="Search PPE item, tag or category..."
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  {registerListTab === 'active' ? (
                    <>
                      <select
                        value={categoryFilter}
                        onChange={(event) => setCategoryFilter(event.target.value)}
                        aria-label="Filter by category"
                      >
                        {[ALL_CATEGORIES, ...categories].map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                        {[ALL_STATUSES, 'In Stock', 'Low Stock', 'Out of Stock'].map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    </>
                  ) : null}
                  <button type="button" onClick={() => downloadCsv(asRecords(visible), 'ppe-register')}>
                    <Download /> Export
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {tab === 'PPE Register' && (
            <>
              <Tabs
                className="sv-s360-tabs"
                activeKey={registerListTab}
                onChange={(key) => setRegisterListTab(key as 'active' | 'deleted')}
                items={[
                  { key: 'active', label: 'PPE Items' },
                  { key: 'deleted', label: `Deleted (${deletedCount})` },
                ]}
              />
              {registerListTab === 'active' && categoryFilter !== ALL_CATEGORIES && (
                <div className="ppe-cat-filter">
                  <span>Showing: {categoryFilter}</span>
                  <button type="button" onClick={() => setCategoryFilter(ALL_CATEGORIES)}>
                    Clear
                  </button>
                </div>
              )}
              <div className="ppe-scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        'PPE Item',
                        'Category',
                        'Total',
                        'Issued',
                        'Available',
                        'Min',
                        'Location',
                        'Condition',
                        'Status',
                        'Actions',
                      ].map((heading) => <th key={heading}>{heading}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => {
                      const label = stockStatus(row);
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="ppe-item">
                              <PpeIconThumb iconKey={row.iconKey} />
                              <div>
                                <b>{row.name}</b>
                                <small>{row.id} · {row.serial || 'No serial'}</small>
                              </div>
                            </div>
                          </td>
                          <td>{row.category}</td>
                          <td>{row.total}</td>
                          <td>{row.issued}</td>
                          <td>{row.total - row.issued}</td>
                          <td>{row.min}</td>
                          <td>{row.location}</td>
                          <td>{row.condition}</td>
                          <td>
                            <span className={`ppe-status ${statusClass(label)}`}>{label}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="ppe-icon"
                              title="View"
                              onClick={() => setModal({ type: 'view', row })}
                            >
                              <Eye />
                            </button>
                            {registerListTab === 'deleted' ? (
                              <>
                                <button
                                  type="button"
                                  className="ppe-icon"
                                  title="Restore"
                                  onClick={() => void restoreItem(row)}
                                >
                                  <UndoOutlined />
                                </button>
                                <button
                                  type="button"
                                  className="ppe-icon"
                                  title="Delete permanently"
                                  onClick={() => void deleteItem(row)}
                                >
                                  <Trash2 />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="ppe-icon"
                                  title="Edit"
                                  onClick={() => setModal({ type: 'item', row })}
                                >
                                  <Pencil />
                                </button>
                                <button
                                  type="button"
                                  className="ppe-icon"
                                  title="Delete"
                                  onClick={() => void deleteItem(row)}
                                >
                                  <Trash2 />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!visible.length && (
                      <tr>
                        <td colSpan={10} className="ppe-empty">
                          {mode === 'loading'
                            ? 'Loading…'
                            : registerListTab === 'deleted'
                              ? 'No deleted PPE items.'
                              : 'No matching equipment'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'Allocations' &&
            dataTable(alloc, ALLOC_COLUMNS, (row) => (
              <>
                <button
                  type="button"
                  className="ppe-icon"
                  title="Edit"
                  style={{ marginRight: 6 }}
                  onClick={() => openAllocationModal(row)}
                >
                  <Pencil />
                </button>
                <button
                  type="button"
                  className="ppe-icon"
                  title="Delete"
                  style={{ marginRight: 6 }}
                  onClick={() => deleteAllocation(row)}
                >
                  <Trash2 />
                </button>
                {row.status === 'Issued' ? (
                  (['Returned', 'Lost', 'Damaged'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      style={{ marginRight: 6 }}
                      onClick={() => void updateAllocation(row, status)}
                    >
                      {status}
                    </button>
                  ))
                ) : null}
              </>
            ))}

          {tab === 'Inspections' && dataTable(inspections, INSPECTION_COLUMNS)}

          {tab === 'Stock Movements' && dataTable(moves, MOVEMENT_COLUMNS)}

          {tab === 'Categories' && (
            <div className="ppe-cat-reference">
              <p className="ppe-cat-reference__note">
                Add categories here. They show in the PPE form dropdown when you add or edit items.
              </p>
              <div className="ppe-cat-add">
                <input
                  type="text"
                  placeholder="New category name"
                  value={newCategory}
                  onChange={(event) => setNewCategory(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addCategory();
                    }
                  }}
                />
                <button type="button" className="ppe-primary" onClick={() => addCategory()}>
                  <Plus /> Add category
                </button>
              </div>
              <div className="ppe-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Items</th>
                      <th>Units</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {categoryStats.map((row) => (
                      <tr key={row.category}>
                        <td>
                          {editingCategory === row.category ? (
                            <div className="ppe-cat-edit">
                              <input
                                type="text"
                                value={editCategoryName}
                                onChange={(event) => setEditCategoryName(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    saveEditCategory();
                                  }
                                  if (event.key === 'Escape') cancelEditCategory();
                                }}
                                autoFocus
                              />
                            </div>
                          ) : (
                            <div className="ppe-item">
                              <PpeIconThumb
                                iconKey={defaultIconKeyForCategory(row.category)}
                                label={row.category}
                                size="sm"
                              />
                              <b>{row.category}</b>
                            </div>
                          )}
                        </td>
                        <td>{row.itemCount}</td>
                        <td>{row.units}</td>
                        <td>
                          {editingCategory === row.category ? (
                            <>
                              <button type="button" className="ppe-primary" onClick={saveEditCategory}>
                                Save
                              </button>
                              <button type="button" onClick={cancelEditCategory}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="ppe-icon"
                                title="Edit category"
                                onClick={() => startEditCategory(row.category)}
                              >
                                <Pencil />
                              </button>
                              <button type="button" onClick={() => openCategory(row.category)}>
                                View register
                              </button>
                              <button type="button" onClick={() => openAddItem(row.category)}>
                                Add PPE
                              </button>
                              <button
                                type="button"
                                className="ppe-icon"
                                title="Remove category"
                                onClick={() => removeCategory(row.category)}
                                disabled={row.itemCount > 0}
                              >
                                <Trash2 />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!categoryStats.length && (
                      <tr>
                        <td colSpan={4} className="ppe-empty">
                          No categories yet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'Reports' && <PpeReportsPanel />}
        </section>

        <p className="ppe-demo">
          {mode === 'live'
            ? 'Synced with Service360 · Changes are saved to the server.'
            : 'Loading PPE data…'}
        </p>

        {modal && (
          <div className="ppe-overlay">
            <section
              className="ppe-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="PPE details"
            >
              <h2>{modalTitle(modal)}</h2>

              {modal.type === 'view' ? (
                <>
                  <div className="ppe-view-icon">
                    <PpeIconThumb iconKey={modal.row.iconKey} />
                    <small>
                      {PPE_ICON_LIBRARY.find((row) => row.key === modal.row.iconKey)?.label || 'General PPE'}
                    </small>
                  </div>
                  <dl>
                    {(
                      [
                        ['PPE ID', modal.row.id],
                        ['PPE name', modal.row.name],
                        ['Equipment photo', modal.row.photo || '—'],
                        ['Category', modal.row.category],
                        ['Manufacturer', modal.row.manufacturer],
                        ['Model', modal.row.model],
                        ['Serial / batch', modal.row.serial],
                        ['Size', modal.row.size],
                        ['Safety standard', modal.row.standard],
                        ['Supplier', modal.row.supplier],
                        ['Purchase date', modal.row.purchaseDate],
                        ['Unit cost', modal.row.unitCost],
                        ['Total quantity', modal.row.total],
                        ['Issued quantity', modal.row.issued],
                        ['Available quantity', modal.row.total - modal.row.issued],
                        ['Minimum stock', modal.row.min],
                        ['Storage location', modal.row.location],
                        ['Expiry date', modal.row.expiry || '—'],
                        ['Condition', modal.row.condition],
                        ['Status', stockStatus(modal.row)],
                        ['Supporting documents', modal.row.documents || '—'],
                      ] as [string, string | number][]
                    ).map(([label, value]) => (
                      <React.Fragment key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  <footer>
                    <button type="button" onClick={() => setModal(null)}>Close</button>
                    <button type="button" className="ppe-primary" onClick={() => setModal({ type: 'item', row: modal.row })}>
                      Edit
                    </button>
                  </footer>
                </>
              ) : (
                <form onSubmit={(event) => void save(event)}>
                  <div className="ppe-fields">
                    {modal.type === 'item' && (
                      <ItemFormFields
                        key={modal.row?.id || modal.category || 'new-ppe'}
                        row={modal.row}
                        category={modal.category}
                        categories={categories}
                        siteOptions={siteOptions}
                        onAddCategory={(label) => addCategory(label)}
                        onRemoveCategory={(label) => removeCategory(label)}
                      />
                    )}

                    {modal.type === 'allocation' && (
                      <>
                        {itemSelect}
                        <label>
                          Customer
                          <select
                            name="customer"
                            required
                            value={allocCustomer || companies[0] || ''}
                            onChange={(event) => {
                              setAllocCustomer(event.target.value);
                              setAllocJobSite('');
                            }}
                          >
                            <option value="">— Select —</option>
                            {companies.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Job site
                          <select
                            name="jobSite"
                            value={allocJobSite}
                            onChange={(event) => setAllocJobSite(event.target.value)}
                          >
                            <option value="">Other</option>
                            {allocSiteSelectOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <PickField
                          key={`emp-${allocCustomer}-${allocJobSite}-${modal.row?.id || 'new'}`}
                          label="Employee"
                          name="staffId"
                          fallbackName="employeeName"
                          options={allocStaffSelectOptions}
                          value={modal.row?.employeeId || ''}
                        />
                        <Field
                          label="Quantity"
                          name="quantity"
                          type="number"
                          value={modal.row?.quantity || 1}
                        />
                        <Field
                          label="Size"
                          name="size"
                          required={false}
                          value={modal.row?.size}
                        />
                        <Field
                          label="Issue date"
                          name="issueDate"
                          type="date"
                          value={modal.row?.issueDate || today}
                        />
                        <Field
                          label="Issued by"
                          name="issuedBy"
                          value={modal.row?.issuedBy || profileName()}
                        />
                        <SelectField
                          label="Condition at issue"
                          name="conditionAtIssue"
                          options={CONDITIONS}
                          value={modal.row?.conditionAtIssue}
                        />
                        <Field
                          label="Employee acknowledgement / signature"
                          name="acknowledgement"
                          required={false}
                          className="ppe-span-2"
                          value={modal.row?.acknowledgement}
                        />
                        <Field
                          label="Return date"
                          name="returnDate"
                          type="date"
                          required={false}
                          value={modal.row?.returnDate}
                        />
                        <Field
                          label="Replacement due date"
                          name="replacementDue"
                          type="date"
                          required={false}
                          value={modal.row?.replacementDue}
                        />
                      </>
                    )}

                    {modal.type === 'inspection' && (
                      <>
                        {itemSelect}
                        <Field label="Serial number" name="serial" required={false} />
                        <PickField
                          label="Assigned employee"
                          name="assignedEmployee"
                          fallbackName="assignedEmployeeText"
                          options={staffNameOptions}
                          required={false}
                        />
                        <PickField
                          label="Job site"
                          name="jobSite"
                          options={siteOptions}
                          required={false}
                        />
                        <Field label="Inspection date" name="date" type="date" value={today} />
                        <Field label="Inspection type" name="type" value="Routine" />
                        <Field label="Inspected by" name="inspector" value={profileName()} />
                        <SelectField label="Equipment condition" name="condition" options={CONDITIONS} />
                        <TextArea label="Inspection checklist" name="checklist" />
                        <TextArea label="Defects identified" name="defects" />
                        <TextArea label="Corrective actions" name="correctiveActions" />
                        <Field label="Inspection photos" name="photos" required={false} className="ppe-span-2" />
                        <Field label="Next inspection date" name="next" type="date" required={false} />
                        <SelectField label="Result" name="result" options={INSPECTION_RESULTS} />
                      </>
                    )}

                    {modal.type === 'movement' && (
                      <MovementFields items={items} today={today} siteOptions={siteOptions} />
                    )}
                  </div>
                  <footer>
                    <button type="button" onClick={() => setModal(null)}>Cancel</button>
                    <button className="ppe-primary" type="submit" disabled={saving}>
                      {saving ? 'Saving…' : 'Save record'}
                    </button>
                  </footer>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
    </Layout>
  );
}
