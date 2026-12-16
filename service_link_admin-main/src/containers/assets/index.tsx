import Layout from '@app/components/layout/Layout';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { userType } from '@app/constants/statusUser';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SearchOutlined,
  SwapOutlined,
  ToolOutlined,
  UndoOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import UploadImageMultil from '@app/components/common/upload-image-multi';
import { Button, Divider, Empty, Image, Input, Modal, Popover, Select, Space, Table, Tabs, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { reportSuccess } from '@app/containers/shared/module-reports/report-toast';
import AssetReportsPanel from './AssetReportsPanel';
import {
  ALLOCATION_STATUSES,
  ALLOC_COLUMNS,
  CONDITION_VALUES,
  CRITICALITY,
  DEFAULT_CATEGORIES,
  DISPOSAL_METHODS,
  INSPECTION_COLUMNS,
  INSPECTION_RESULTS,
  INSPECTION_TYPES,
  LIFECYCLE_COLUMNS,
  MAINTENANCE_COLUMNS,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  MOVEMENT_COLUMNS,
  MOVEMENT_TYPES,
  OWNERSHIP_OPTIONS,
  ownershipFromApi,
  ownershipToApi,
  REPLACEMENT_PRIORITY,
  RISK_RATINGS,
  STATUSES,
} from './asset-constants';
import './asset-register.css';
import '../shared/directory-s360.css';

type Asset = {
  id: string;
  name: string;
  photo: string;
  category: string;
  subcategory: string;
  ownership: string;
  /** Customer portal visibility — independent of ownership. */
  clientVisible: boolean;
  manufacturer: string;
  model: string;
  serial: string;
  barcode: string;
  company: string;
  customer: string;
  jobSite: string;
  location: string;
  assignedTo: string;
  supplier: string;
  purchaseDate: string;
  purchaseCost: string;
  installDate: string;
  commissioningDate: string;
  warrantyExpiry: string;
  usefulLife: string;
  replacementCost: string;
  condition: string;
  criticality: string;
  status: string;
  lastMaintenance: string;
  nextMaintenance: string;
  lastInspection: string;
  nextInspection: string;
  documents: string;
  notes: string;
  /** Server id when synced */
  serverId?: number;
};

type Maintenance = {
  id: string;
  dbId?: number;
  assetId: string;
  assetName: string;
  type: string;
  description: string;
  scheduledDate: string;
  completedDate: string;
  technician: string;
  provider: string;
  labourCost: string;
  partsCost: string;
  totalCost: string;
  checklist: string;
  photos: string;
  documents: string;
  nextDate: string;
  status: string;
};

type Inspection = {
  id: string;
  dbId?: number;
  assetId: string;
  assetName: string;
  type: string;
  date: string;
  inspector: string;
  checklist: string;
  condition: string;
  defects: string;
  risk: string;
  actions: string;
  photos: string;
  nextInspection: string;
  result: string;
  signature: string;
};

type Allocation = {
  id: string;
  dbId?: number;
  assetId: string;
  assetName: string;
  employeeName: string;
  company: string;
  customer: string;
  jobSite: string;
  allocationDate: string;
  expectedReturn: string;
  actualReturn: string;
  conditionAtIssue: string;
  conditionAtReturn: string;
  issuedBy: string;
  acknowledgement: string;
  status: string;
};

type Movement = {
  id: string;
  dbId?: number;
  assetId: string;
  assetName: string;
  type: string;
  fromLocation: string;
  toLocation: string;
  fromCustodian: string;
  toCustodian: string;
  date: string;
  authorisedBy: string;
  reason: string;
  notes: string;
};

type Lifecycle = {
  id: string;
  assetId: string;
  assetName: string;
  purchaseCost: string;
  bookValue: string;
  replacementCost: string;
  usefulLife: string;
  remainingLife: string;
  annualMaintenance: string;
  totalLifecycle: string;
  condition: string;
  criticality: string;
  priority: string;
  plannedYear: string;
  capitalBudget: string;
  disposalDate: string;
  disposalMethod: string;
  residualValue: string;
};

type Snapshot = {
  assets: Asset[];
  maintenance: Maintenance[];
  inspections: Inspection[];
  allocations: Allocation[];
  movements: Movement[];
  lifecycle: Lifecycle[];
};

type ModalState =
  | { type: 'asset'; row?: Asset }
  | { type: 'view'; row: Asset }
  | { type: 'maintenance'; row?: Maintenance }
  | { type: 'inspection'; row?: Inspection }
  | { type: 'allocation'; row?: Allocation }
  | { type: 'movement'; row?: Movement }
  | { type: 'lifecycle' }
  | null;

type Mode = 'loading' | 'live';

function mergeCategoryList(...lists: (string[] | undefined)[]) {
  const set = new Set<string>();
  for (const list of lists) {
    for (const name of list || []) {
      const trimmed = String(name || '').trim();
      if (trimmed) set.add(trimmed);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

type AssetCategoryRow = { id: number; name: string };

const EMPTY_SNAPSHOT: Snapshot = {
  assets: [],
  maintenance: [],
  inspections: [],
  allocations: [],
  movements: [],
  lifecycle: [],
};

function str(value: unknown) {
  return String(value ?? '').trim();
}

function isOk(res: any) {
  return res && (res.status === true || res.success === true || res.code === 1 || res.code === 200);
}

function nextId(prefix: string, existing: { id: string }[]) {
  let max = 0;
  for (const row of existing) {
    const match = String(row.id).match(/(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

function mapApiStatus(status: string) {
  const s = str(status).toLowerCase();
  if (s === 'maintenance' || s === 'under maintenance') return 'Under Maintenance';
  if (s === 'retired' || s === 'out of service') return 'Out of Service';
  if (s === 'disposed') return 'Disposed';
  return 'Operational';
}

function toApiStatus(status: string) {
  const s = str(status).toLowerCase();
  if (s.includes('maintenance')) return 'maintenance';
  if (s.includes('out of service') || s.includes('retired')) return 'retired';
  if (s.includes('disposed')) return 'disposed';
  return 'active';
}

function mapApiCondition(condition: string) {
  const c = str(condition).toLowerCase();
  if (c === 'excellent' || c === 'new') return 'Excellent';
  if (c === 'good') return 'Good';
  if (c === 'fair') return 'Fair';
  if (c === 'poor' || c === 'critical') return 'Poor';
  if (c === 'unserviceable') return 'Unserviceable';
  return condition || 'Good';
}

function parsePhotoList(raw?: string | null): string[] {
  const text = str(raw).trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => str(item).trim()).filter(Boolean);
    }
  } catch {
    /* comma / newline list */
  }
  return text
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function serializePhotoList(files: string[]): string {
  const urls = (files || []).map((item) => str(item).trim()).filter(Boolean);
  return urls.length ? JSON.stringify(urls) : '';
}

function photoFromAttachFiles(raw?: string | null): string {
  return parsePhotoList(raw)[0] || '';
}

function attachFilesFromPhoto(photo?: string | null): string {
  const url = str(photo).trim();
  return url ? JSON.stringify([url]) : '[]';
}

/** Default portal visibility suggestion from ownership (user may override). */
function defaultClientVisible(ownershipLabel: string): boolean {
  return ownershipToApi(ownershipLabel) === 'client';
}

function apiRowToAsset(row: any, index: number): Asset {
  const id = str(row.assetTag) || `AST-${String(row.id || index + 1).padStart(4, '0')}`;
  const attachRaw = str(row.attachFiles);
  const photo = photoFromAttachFiles(attachRaw);
  const ownership = ownershipFromApi(str(row.ownershipType) || 'client');
  const clientVisible =
    row.clientVisible == null && row.client_visible == null
      ? defaultClientVisible(ownership)
      : Boolean(row.clientVisible ?? row.client_visible);
  return {
    id,
    serverId: Number(row.id) || undefined,
    name: str(row.name) || 'Unnamed asset',
    photo,
    category: str(row.category) || 'Other Assets',
    subcategory: '',
    ownership,
    clientVisible,
    manufacturer: str(row.manufacturer),
    model: str(row.model),
    serial: str(row.serialNumber),
    barcode: str(row.assetTag) || id,
    company: str(row.companyName),
    customer: str(row.companyName),
    jobSite: str(row.siteName),
    location: str(row.locationDetail),
    assignedTo: '',
    supplier: '',
    purchaseDate: '',
    purchaseCost: '',
    installDate: str(row.installDate).slice(0, 10),
    commissioningDate: '',
    warrantyExpiry: str(row.warrantyExpiry).slice(0, 10),
    usefulLife: '',
    replacementCost: '',
    condition: mapApiCondition(str(row.condition)),
    criticality: 'Medium',
    status: mapApiStatus(str(row.status)),
    lastMaintenance: '',
    nextMaintenance: '',
    lastInspection: '',
    nextInspection: '',
    documents: !attachRaw || attachRaw === '[]' || photo ? '' : attachRaw,
    notes: str(row.notes),
  };
}

function readProfile() {
  try {
    const raw = localStorage.getItem('profile');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function Field({
  label,
  name,
  value = '',
  required = false,
  type = 'text',
  className = '',
  placeholder = '',
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  type?: string;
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
        placeholder={placeholder}
        step={type === 'number' ? 'any' : undefined}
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
      <select name={name} defaultValue={value || options[0] || ''}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Select-or-add category — same UX as personnel type / consumables category. */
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
  onAdd: (label: string) => void | Promise<void>;
  onRemove: (label: string) => boolean | void | Promise<boolean | void>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');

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
    void Promise.resolve(onAdd(label)).then(() => {
      setNewLabel('');
      selectCategory(label);
    });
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
        {options.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No categories yet" />
        ) : (
          options.map((label) => (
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
                  void Promise.resolve(onRemove(label)).then((ok) => {
                    if (ok !== false && value === label) onChange('');
                  });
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
    <div className="ast-category-picker">
      <span className="ast-loc__label">Category</span>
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
          className="ast-category-trigger ant-select ant-select-single ant-select-show-arrow"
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
      <input type="hidden" name="category" value={value} readOnly />
      <style>{`
        .ast-category-trigger .ant-select-selector {
          height: 32px;
          align-items: center;
          display: flex;
        }
      `}</style>
    </div>
  );
}

function TextArea({
  label,
  name,
  value = '',
  className = '',
}: {
  label: string;
  name: string;
  value?: string;
  className?: string;
}) {
  return (
    <label className={className || 'ast-span-2'}>
      {label}
      <textarea name={name} defaultValue={value} rows={3} />
    </label>
  );
}

function statusClass(status: string) {
  const s = status.toLowerCase();
  if (s.includes('operational') || s.includes('completed') || s.includes('passed') || s.includes('assigned')) {
    return 'green';
  }
  if (s.includes('maintenance') || s.includes('attention') || s.includes('fair')) return 'amber';
  if (s.includes('out of service') || s.includes('failed') || s.includes('poor') || s.includes('urgent')) {
    return 'red';
  }
  return 'blue';
}

const ADMIN_TABS = [
  'Asset Register',
  'Maintenance',
  'Inspections',
  'Allocations',
  'Asset Movements',
  'Lifecycle Planning',
  'Reports',
] as const;

const CUSTOMER_TABS = [
  'Asset Register',
  'Maintenance',
  'Inspections',
  'Lifecycle Planning',
  'Reports',
] as const;

type Tab = (typeof ADMIN_TABS)[number];
type OwnershipScope = 'all' | 'internal' | 'client';

const AssetsPage: React.FC = () => {
  const profile = useMemo(() => readProfile(), []);
  const isAdmin = +profile?.type === userType.ADMIN;
  const isCustomer = +profile?.type === userType.CUSTOMER;
  const readOnly = !isAdmin;
  const tabs = (isCustomer ? CUSTOMER_TABS : ADMIN_TABS) as readonly Tab[];

  const [mode, setMode] = useState<Mode>('loading');
  const [tab, setTab] = useState<Tab>('Asset Register');
  const [modal, setModal] = useState<ModalState>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [lifecycle, setLifecycle] = useState<Lifecycle[]>([]);
  const [categories, setCategories] = useState<string[]>([...DEFAULT_CATEGORIES]);
  const [categoryRows, setCategoryRows] = useState<AssetCategoryRow[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [ownershipScope, setOwnershipScope] = useState<OwnershipScope>('all');
  const [ownershipFilter, setOwnershipFilter] = useState('All ownership');
  const [registerListTab, setRegisterListTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);
  const [scopeCounts, setScopeCounts] = useState({ all: 0, internal: 0, client: 0 });
  const [companies, setCompanies] = useState<string[]>([]);
  const [sites, setSites] = useState<string[]>([]);
  const [formCompany, setFormCompany] = useState('');
  const [formCustomer, setFormCustomer] = useState('');
  const [formSite, setFormSite] = useState('');
  const [formSiteOptions, setFormSiteOptions] = useState<string[]>([]);
  const [formCategory, setFormCategory] = useState('');
  const [formOwnership, setFormOwnership] = useState(OWNERSHIP_OPTIONS[0] || 'Client');
  const [formClientVisible, setFormClientVisible] = useState(true);
  const [clientVisibleTouched, setClientVisibleTouched] = useState(false);
  const [allocAssetId, setAllocAssetId] = useState('');
  const [allocCustomer, setAllocCustomer] = useState('');
  const [allocJobSite, setAllocJobSite] = useState('');
  const [allocEmployee, setAllocEmployee] = useState('');
  const [staffOptions, setStaffOptions] = useState<{ id: string; name: string }[]>([]);
  const [allocSiteOptions, setAllocSiteOptions] = useState<string[]>([]);
  const [relatedPhotos, setRelatedPhotos] = useState<string[]>([]);
  const [assetPhoto, setAssetPhoto] = useState('');

  const loadCategoriesFromApi = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.ASSETS}/categories`,
        'GET',
        {},
      );
      if (!isOk(res)) {
        message.error(res?.message || 'Could not load asset categories');
        return;
      }
      const rows: AssetCategoryRow[] = Array.isArray(res?.data?.rows)
        ? res.data.rows.map((row: any) => ({
            id: Number(row.id),
            name: String(row.name || '').trim(),
          })).filter((row: AssetCategoryRow) => row.id > 0 && row.name)
        : [];
      const names = rows.map((row) => row.name);
      setCategoryRows(rows);
      setCategories(names.length ? names : [...DEFAULT_CATEGORIES]);
      try {
        localStorage.removeItem('asset-categories-list');
        localStorage.removeItem('asset-register-local');
      } catch {
        /* ignore */
      }
    } catch {
      message.error('Could not load asset categories');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  const syncCategoriesFromAssets = useCallback((rows: Asset[]) => {
    setCategories((current) =>
      mergeCategoryList(current, [...DEFAULT_CATEGORIES], rows.map((row) => row.category)),
    );
  }, []);

  const addCategory = useCallback(
    async (label: string) => {
      const name = str(label).trim();
      if (!name) return;
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.ASSETS}/categories`,
        'POST',
        { name },
      );
      if (!isOk(res)) {
        message.error(res?.message || 'Could not add category');
        return;
      }
      await loadCategoriesFromApi();
      message.success(`Category added: ${name}`);
    },
    [loadCategoriesFromApi],
  );

  const removeCategory = useCallback(
    async (label: string) => {
      const name = str(label).trim();
      if (!name) return false;
      const row = categoryRows.find(
        (item) => item.name.toLowerCase() === name.toLowerCase(),
      );
      if (!row) {
        message.error(`Category "${name}" was not found on the server`);
        return false;
      }
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.ASSETS}/categories/${row.id}`,
        'DELETE',
        {},
      );
      if (!isOk(res)) {
        message.error(res?.message || `Cannot remove "${name}"`);
        return false;
      }
      await loadCategoriesFromApi();
      if (categoryFilter === name) setCategoryFilter('All categories');
      message.success(`Category removed: ${name}`);
      return true;
    },
    [categoryFilter, categoryRows, loadCategoriesFromApi],
  );

  const applySnapshot = useCallback(
    (data: Partial<Snapshot>) => {
      if (data.assets) {
        setAssets(data.assets);
        syncCategoriesFromAssets(data.assets);
      }
      if (data.maintenance) setMaintenance(data.maintenance);
      if (data.inspections) setInspections(data.inspections);
      if (data.allocations) setAllocations(data.allocations);
      if (data.movements) setMovements(data.movements);
      if (data.lifecycle) setLifecycle(data.lifecycle);
    },
    [syncCategoriesFromAssets],
  );

  const loadLiveAssets = useCallback(
    async (listTab: 'active' | 'deleted' = 'active') => {
      const params: Record<string, any> = {
        page: 1,
        limit: 500,
        orderBy: 'name',
        orderValue: 'ASC',
      };
      if (listTab === 'deleted') {
        params.status = 'deleted';
      }
      if (isAdmin && ownershipScope !== 'all') {
        params.ownershipScope = ownershipScope;
      }
      if (isAdmin && ownershipFilter !== 'All ownership') {
        params.ownershipType = ownershipToApi(ownershipFilter);
      }
      const res = await callAPIAsync(serviceType.COMMON, endPoint.ASSETS, 'GET', params);
      if (res?.code === 23) throw new Error('forbidden');
      const rows: any[] = Array.isArray(res?.data?.rows)
        ? res.data.rows
        : Array.isArray(res?.data)
          ? res.data
          : [];
      if (listTab === 'active' && res?.data?.scopeCounts) {
        setScopeCounts({
          all: Number(res.data.scopeCounts.all) || 0,
          internal: Number(res.data.scopeCounts.internal) || 0,
          client: Number(res.data.scopeCounts.client) || 0,
        });
      }
      if (!rows.length && !isOk(res)) throw new Error('assets load failed');
      return rows.map((row, index) => apiRowToAsset(row, index));
    },
    [isAdmin, ownershipFilter, ownershipScope],
  );

  const loadDeletedCount = useCallback(async () => {
    if (!isAdmin) {
      setDeletedCount(0);
      return;
    }
    try {
      const res = await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/deleted/count`, 'GET', {});
      if (res?.code === 1) setDeletedCount(Number(res?.data?.count ?? res?.data ?? 0) || 0);
    } catch {
      /* ignore */
    }
  }, [isAdmin]);

  const reloadRegisterList = useCallback(
    async (listTab: 'active' | 'deleted' = registerListTab) => {
      if (mode !== 'live' && mode !== 'loading') return;
      try {
        const live = await loadLiveAssets(listTab);
        setAssets(live);
        syncCategoriesFromAssets(live);
        if (isAdmin) void loadDeletedCount();
      } catch {
        /* keep current rows */
      }
    },
    [isAdmin, loadDeletedCount, loadLiveAssets, mode, registerListTab, syncCategoriesFromAssets],
  );

  const loadOpsBootstrap = useCallback(async (): Promise<Partial<Snapshot>> => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/bootstrap`, 'GET', {});
    if (!isOk(res) || !res?.data) return {};
    return {
      maintenance: Array.isArray(res.data.maintenance) ? res.data.maintenance : [],
      inspections: Array.isArray(res.data.inspections) ? res.data.inspections : [],
      allocations: Array.isArray(res.data.allocations) ? res.data.allocations : [],
      movements: Array.isArray(res.data.movements) ? res.data.movements : [],
      lifecycle: Array.isArray(res.data.lifecycle) ? res.data.lifecycle : [],
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      if (!isAdmin && !isCustomer) {
        setAssets([]);
        setMode('live');
        message.warning('Asset Management is not available for staff accounts');
        return;
      }
      try {
        if (isAdmin) await loadCategoriesFromApi();
        const live = await loadLiveAssets();
        if (cancelled) return;
        let ops: Partial<Snapshot> = {};
        try {
          ops = await loadOpsBootstrap();
        } catch {
          /* related tables may not exist yet on older servers */
        }
        if (cancelled) return;
        const liveAssets = live.length ? live : [];
        applySnapshot({
          assets: liveAssets,
          maintenance: ops.maintenance || [],
          inspections: ops.inspections || [],
          allocations: ops.allocations || [],
          movements: ops.movements || [],
          lifecycle: ops.lifecycle?.length
            ? ops.lifecycle
            : liveAssets.map((asset) => ({
                id: `LFC-${asset.id}`,
                assetId: asset.id,
                assetName: asset.name,
                purchaseCost: asset.purchaseCost,
                bookValue: asset.purchaseCost,
                replacementCost: asset.replacementCost,
                usefulLife: asset.usefulLife,
                remainingLife: asset.usefulLife,
                annualMaintenance: '',
                totalLifecycle: asset.purchaseCost,
                condition: asset.condition,
                criticality: asset.criticality,
                priority: 'Medium',
                plannedYear: '',
                capitalBudget: asset.replacementCost,
                disposalDate: '',
                disposalMethod: '',
                residualValue: '',
              })),
        });
        setMode('live');
        if (isAdmin) void loadDeletedCount();
      } catch {
        if (cancelled) return;
        applySnapshot(EMPTY_SNAPSHOT);
        setMode('live');
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [
    applySnapshot,
    isAdmin,
    isCustomer,
    loadCategoriesFromApi,
    loadDeletedCount,
    loadLiveAssets,
    loadOpsBootstrap,
  ]);

  useEffect(() => {
    if (!isAdmin || tab !== 'Asset Register') return;
    if (mode === 'loading') return;
    let cancelled = false;
    (async () => {
      try {
        const live = await loadLiveAssets(registerListTab);
        if (!cancelled) {
          setAssets(live);
          syncCategoriesFromAssets(live);
        }
        if (!cancelled) void loadDeletedCount();
      } catch {
        /* keep current */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, loadDeletedCount, loadLiveAssets, mode, registerListTab, syncCategoriesFromAssets, tab]);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.COMPANIES}/options`, 'GET');
        const rows: any[] = Array.isArray(res?.data) ? res.data : [];
        setCompanies(
          Array.from(
            new Set(rows.map((row) => str(row.name || row.companyName)).filter(Boolean)),
          ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
        );
      } catch {
        /* ignore */
      }
      try {
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.JOB_SITES}/getSites`, 'GET');
        const rows: any[] = Array.isArray(res?.data) ? res.data : [];
        setSites(
          Array.from(
            new Set(rows.map((row) => str(row.name || row.siteName)).filter(Boolean)),
          ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
        );
      } catch {
        /* ignore */
      }
    };
    void loadOptions();
  }, []);

  const loadAllocStaffOptions = useCallback(
    async (customer: string, jobSite: string, keepEmployee?: string) => {
      const companyName = String(customer || '').trim();
      if (!companyName || mode !== 'live') {
        const keep = String(keepEmployee || '').trim();
        setStaffOptions(keep ? [{ id: 'current', name: keep }] : []);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/staff-options`,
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
        const keep = String(keepEmployee || allocEmployee || '').trim();
        if (keep && !mapped.some((row) => row.name.toLowerCase() === keep.toLowerCase())) {
          mapped.unshift({ id: 'current', name: keep });
        }
        setStaffOptions(mapped);
      } catch {
        const keep = String(keepEmployee || allocEmployee || '').trim();
        setStaffOptions(keep ? [{ id: 'current', name: keep }] : []);
      }
    },
    [allocEmployee, mode],
  );

  const loadAllocSiteOptions = useCallback(
    async (customer: string, keepSite?: string) => {
      const companyName = String(customer || '').trim();
      if (!companyName || mode !== 'live') {
        const keep = String(keepSite || '').trim();
        setAllocSiteOptions(keep ? [keep] : sites);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/site-options`,
          'GET',
          { companyName, customer: companyName },
        );
        const rows: any[] = isOk(res) && Array.isArray(res.data) ? res.data : [];
        const names = rows.map((row) => str(row).trim()).filter(Boolean);
        const keep = String(keepSite || '').trim();
        if (keep && !names.some((name) => name.toLowerCase() === keep.toLowerCase())) {
          names.unshift(keep);
        }
        setAllocSiteOptions(
          names.length
            ? names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
            : sites,
        );
      } catch {
        setAllocSiteOptions(sites);
      }
    },
    [mode, sites],
  );

  useEffect(() => {
    if (modal?.type !== 'allocation') return;
    void loadAllocStaffOptions(allocCustomer, allocJobSite, allocEmployee);
  }, [modal?.type, allocCustomer, allocJobSite, loadAllocStaffOptions]); // eslint-disable-line react-hooks/exhaustive-deps -- keep current employee without re-fetch loop

  useEffect(() => {
    if (modal?.type !== 'allocation') return;
    void loadAllocSiteOptions(allocCustomer, allocJobSite);
  }, [modal?.type, allocCustomer, loadAllocSiteOptions]); // eslint-disable-line react-hooks/exhaustive-deps -- site list by customer

  const loadFormSiteOptions = useCallback(
    async (customer: string, keepSite?: string) => {
      const companyName = String(customer || '').trim();
      if (!companyName || mode !== 'live') {
        const keep = String(keepSite || '').trim();
        const fallback = keep
          ? [keep, ...sites.filter((name) => name.toLowerCase() !== keep.toLowerCase())]
          : [...sites];
        setFormSiteOptions(fallback);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/site-options`,
          'GET',
          { companyName, customer: companyName },
        );
        const rows: any[] = isOk(res) && Array.isArray(res.data) ? res.data : [];
        const names = rows.map((row) => str(row).trim()).filter(Boolean);
        const keep = String(keepSite || '').trim();
        if (keep && !names.some((name) => name.toLowerCase() === keep.toLowerCase())) {
          names.unshift(keep);
        }
        setFormSiteOptions(
          names.length
            ? names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
            : sites,
        );
      } catch {
        setFormSiteOptions(sites);
      }
    },
    [mode, sites],
  );

  useEffect(() => {
    if (modal?.type !== 'asset') return;
    void loadFormSiteOptions(formCustomer || formCompany, formSite);
  }, [modal?.type, formCustomer, formCompany, loadFormSiteOptions]); // eslint-disable-line react-hooks/exhaustive-deps -- sites by customer

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((row) => {
      if (categoryFilter !== 'All categories' && row.category !== categoryFilter) return false;
      if (statusFilter !== 'All statuses' && row.status !== statusFilter) return false;
      if (isAdmin && ownershipFilter !== 'All ownership' && row.ownership !== ownershipFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        row.id,
        row.name,
        row.category,
        row.jobSite,
        row.location,
        row.serial,
        row.company,
        row.ownership,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [assets, query, categoryFilter, statusFilter, isAdmin, ownershipFilter]);

  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const total =
      isAdmin && (scopeCounts.all || scopeCounts.internal || scopeCounts.client)
        ? ownershipScope === 'internal'
          ? scopeCounts.internal
          : ownershipScope === 'client'
            ? scopeCounts.client
            : scopeCounts.all
        : assets.length;
    return {
      total,
      all: scopeCounts.all || assets.length,
      internal: scopeCounts.internal,
      client: scopeCounts.client,
      operational: assets.filter((row) => row.status === 'Operational').length,
      maintenance: assets.filter((row) => row.status === 'Under Maintenance').length,
      inspectionsDue: assets.filter((row) => row.nextInspection && row.nextInspection <= today).length,
      outOfService: assets.filter((row) => row.status === 'Out of Service').length,
      disposed: assets.filter((row) => row.status === 'Disposed').length,
    };
  }, [assets, isAdmin, ownershipScope, scopeCounts]);

  const saveAsset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key: string) => str(form.get(key));
    const editing = modal?.type === 'asset' ? modal.row : undefined;
    const row: Asset = {
      id: editing?.id || nextId('AST', assets),
      serverId: editing?.serverId,
      name: get('name'),
      photo: str(assetPhoto).trim() || get('photo'),
      category: get('category'),
      subcategory: get('subcategory'),
      ownership: formOwnership || get('ownership'),
      clientVisible: formClientVisible,
      manufacturer: get('manufacturer'),
      model: get('model'),
      serial: get('serial'),
      barcode: get('barcode'),
      company: formCompany || formCustomer || get('company'),
      customer: formCustomer || formCompany || get('customer'),
      jobSite: formSite || get('jobSite'),
      location: get('location'),
      assignedTo: get('assignedTo'),
      supplier: get('supplier'),
      purchaseDate: get('purchaseDate'),
      purchaseCost: get('purchaseCost'),
      installDate: get('installDate'),
      commissioningDate: get('commissioningDate'),
      warrantyExpiry: get('warrantyExpiry'),
      usefulLife: get('usefulLife'),
      replacementCost: get('replacementCost'),
      condition: get('condition'),
      criticality: get('criticality'),
      status: get('status'),
      lastMaintenance: get('lastMaintenance'),
      nextMaintenance: get('nextMaintenance'),
      lastInspection: get('lastInspection'),
      nextInspection: get('nextInspection'),
      documents: get('documents'),
      notes: get('notes'),
    };
    if (!row.name) {
      message.error('Asset name is required');
      return;
    }
    if (!row.category) {
      message.error('Category is required');
      return;
    }
    addCategory(row.category);

    if (readOnly) {
      message.warning('Asset changes are read-only for your account');
      return;
    }

    if (mode === 'live') {
      try {
        const ownershipType = ownershipToApi(row.ownership);
        const payload = {
          name: row.name,
          assetTag: row.id,
          category: row.category,
          ownershipType,
          clientVisible: Boolean(row.clientVisible),
          status: toApiStatus(row.status),
          companyId: 0,
          companyName: row.company || companies[0] || '',
          siteName: row.jobSite,
          locationDetail: row.location,
          manufacturer: row.manufacturer,
          model: row.model,
          serialNumber: row.serial,
          installDate: row.installDate || undefined,
          warrantyExpiry: row.warrantyExpiry || undefined,
          condition: row.condition.toLowerCase(),
          notes: row.notes,
          attachFiles: attachFilesFromPhoto(row.photo),
        };
        // Resolve company id from options list when possible
        const companyRes = await callAPIAsync(serviceType.COMMON, `${endPoint.COMPANIES}/options`, 'GET');
        const companyRows: any[] = Array.isArray(companyRes?.data) ? companyRes.data : [];
        const match = companyRows.find(
          (c) => str(c.name || c.companyName).toLowerCase() === row.company.toLowerCase(),
        );
        if (match?.id) {
          (payload as any).companyId = +match.id;
          (payload as any).companyName = str(match.name || match.companyName);
        } else if (companyRows[0]?.id) {
          (payload as any).companyId = +companyRows[0].id;
          (payload as any).companyName = str(companyRows[0].name || companyRows[0].companyName);
        }

        if (row.serverId) {
          await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/${row.serverId}`, 'PATCH', payload);
        } else {
          const res = await callAPIAsync(serviceType.COMMON, endPoint.ASSETS, 'POST', payload);
          if (res?.data?.id) row.serverId = +res.data.id;
        }
      } catch {
        message.warning('Saved locally — server sync failed');
      }
    }

    const nextAssets = editing
      ? assets.map((item) => (item.id === editing.id ? row : item))
      : [row, ...assets];
    setAssets(nextAssets);
    if (!editing) {
      const life: Lifecycle = {
        id: `LFC-${row.id}`,
        assetId: row.id,
        assetName: row.name,
        purchaseCost: row.purchaseCost,
        bookValue: row.purchaseCost,
        replacementCost: row.replacementCost,
        usefulLife: row.usefulLife,
        remainingLife: row.usefulLife,
        annualMaintenance: '',
        totalLifecycle: row.purchaseCost,
        condition: row.condition,
        criticality: row.criticality,
        priority: 'Medium',
        plannedYear: '',
        capitalBudget: row.replacementCost,
        disposalDate: '',
        disposalMethod: '',
        residualValue: '',
      };
      const nextLife = [life, ...lifecycle];
      setLifecycle(nextLife);
    } else {
    }
    reportSuccess(editing ? 'Asset updated successfully' : 'Asset created successfully', 'asset-save-ok');
    setModal(null);
  };

  const removeAsset = (row: Asset) => {
    if (readOnly) {
      message.warning('Asset changes are read-only for your account');
      return;
    }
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
        if (mode === 'live' && row.serverId) {
          try {
            await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/${row.serverId}`, 'DELETE', {});
          } catch {
            message.warning(permanent ? 'Could not delete on server' : 'Removed locally — server delete failed');
          }
        }
        setAssets((current) => current.filter((item) => item.id !== row.id));
        if (!permanent && mode !== 'live') {
        }
        reportSuccess(
          permanent ? 'Asset permanently deleted' : 'Asset moved to Deleted',
          'asset-delete-ok',
        );
        if (isAdmin) void loadDeletedCount();
      },
    });
  };

  const restoreAsset = (row: Asset) => {
    if (readOnly || !row.serverId) return;
    Modal.confirm({
      title: `Restore ${row.name}?`,
      content: 'This asset will return to the Asset Register list.',
      okText: 'Restore',
      cancelText: 'Cancel',
      onOk: async () => {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/${row.serverId}/restore`,
          'PATCH',
          {},
        );
        if (!isOk(res)) {
          message.error(res?.message || 'Could not restore asset');
          return;
        }
        setAssets((current) => current.filter((item) => item.id !== row.id));
        reportSuccess('Asset restored successfully', 'asset-restore-ok');
        void loadDeletedCount();
      },
    });
  };

  const saveRelated = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly) {
      message.warning('Asset changes are read-only for your account');
      return;
    }
    if (!modal) return;
    const form = new FormData(event.currentTarget);
    const get = (key: string) => str(form.get(key));
    const assetId = get('assetId');
    const asset = assets.find((row) => row.id === assetId);
    const apiBody = {
      assetDbId: asset?.serverId,
      assetId: asset?.serverId || assetId,
      assetCode: asset?.id || assetId,
      assetName: asset?.name || '',
    };

    const postOps = async (path: string, body: Record<string, unknown>) => {
      if (mode !== 'live' || !asset?.serverId) return null;
      try {
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/${path}`, 'POST', {
          ...apiBody,
          ...body,
        });
        if (!isOk(res)) {
          message.warning('Saved locally — server sync failed');
          return null;
        }
        return res?.data?.id ? String(res.data.id) : null;
      } catch {
        message.warning('Saved locally — server sync failed');
        return null;
      }
    };

    const patchOps = async (path: string, id: string, body: Record<string, unknown>) => {
      if (mode !== 'live') return id;
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/${path}/${id}`,
          'PATCH',
          { ...apiBody, ...body },
        );
        if (!isOk(res)) {
          message.warning('Saved locally — server sync failed');
          return id;
        }
        return res?.data?.id ? String(res.data.id) : id;
      } catch {
        message.warning('Saved locally — server sync failed');
        return id;
      }
    };

    if (modal.type === 'maintenance') {
      const editing = modal.row;
      const payload = {
        type: get('type'),
        description: get('description'),
        scheduledDate: get('scheduledDate'),
        completedDate: get('completedDate'),
        technician: get('technician'),
        provider: get('provider'),
        labourCost: get('labourCost'),
        partsCost: get('partsCost'),
        totalCost: get('totalCost') || String(Number(get('labourCost') || 0) + Number(get('partsCost') || 0)),
        checklist: get('checklist'),
        photos: serializePhotoList(relatedPhotos),
        documents: get('documents'),
        nextDate: get('nextDate'),
        status: get('status'),
      };
      const remoteId = editing
        ? await patchOps('maintenance', editing.id, payload)
        : await postOps('maintenance', payload);
      const row: Maintenance = {
        id: remoteId || editing?.id || nextId('MNT', maintenance),
        dbId: editing?.dbId,
        assetId,
        assetName: asset?.name || editing?.assetName || get('assetName'),
        ...payload,
      };
      const next = editing
        ? maintenance.map((item) => (item.id === editing.id ? row : item))
        : [row, ...maintenance];
      setMaintenance(next);
      reportSuccess(
        editing ? 'Maintenance updated successfully' : 'Maintenance recorded successfully',
        'asset-maintenance-ok',
      );
    }

    if (modal.type === 'inspection') {
      const editing = modal.row;
      const payload = {
        type: get('type'),
        date: get('date'),
        inspector: get('inspector'),
        checklist: get('checklist'),
        condition: get('condition'),
        defects: get('defects'),
        risk: get('risk'),
        actions: get('actions'),
        photos: serializePhotoList(relatedPhotos),
        nextInspection: get('nextInspection'),
        result: get('result'),
        signature: get('signature'),
      };
      const remoteId = editing
        ? await patchOps('inspections', editing.id, payload)
        : await postOps('inspections', payload);
      const row: Inspection = {
        id: remoteId || editing?.id || nextId('INS', inspections),
        dbId: editing?.dbId,
        assetId,
        assetName: asset?.name || editing?.assetName || get('assetName'),
        ...payload,
      };
      const next = editing
        ? inspections.map((item) => (item.id === editing.id ? row : item))
        : [row, ...inspections];
      setInspections(next);
      reportSuccess(
        editing ? 'Inspection updated successfully' : 'Inspection recorded successfully',
        'asset-inspection-ok',
      );
    }

    if (modal.type === 'allocation') {
      const editing = modal.row;
      const customer =
        get('customer') ||
        allocCustomer ||
        editing?.customer ||
        asset?.company ||
        formCompany ||
        companies[0] ||
        '';
      const employeeName = allocEmployee || get('employeeName');
      if (!employeeName.trim()) {
        message.warning("Select an employee assigned to this customer's sites");
        return;
      }
      const payload = {
        employeeName,
        company: asset?.company || editing?.company || formCompany || customer,
        customer,
        jobSite: allocJobSite || get('jobSite'),
        allocationDate: get('allocationDate'),
        expectedReturn: get('expectedReturn'),
        actualReturn: get('actualReturn'),
        conditionAtIssue: get('conditionAtIssue'),
        conditionAtReturn: get('conditionAtReturn'),
        issuedBy: get('issuedBy'),
        acknowledgement: get('acknowledgement'),
        status: get('status'),
      };
      const remoteId = editing
        ? await patchOps('allocations', editing.id, payload)
        : await postOps('allocations', payload);
      const row: Allocation = {
        id: remoteId || editing?.id || nextId('ALC', allocations),
        dbId: editing?.dbId,
        assetId,
        assetName: asset?.name || editing?.assetName || get('assetName'),
        ...payload,
      };
      const next = editing
        ? allocations.map((item) => (item.id === editing.id ? row : item))
        : [row, ...allocations];
      setAllocations(next);
      reportSuccess(
        editing ? 'Allocation updated successfully' : 'Allocation recorded successfully',
        'asset-allocation-ok',
      );
    }

    if (modal.type === 'movement') {
      const editing = modal.row;
      const payload = {
        type: get('type'),
        fromLocation: get('fromLocation'),
        toLocation: get('toLocation'),
        fromCustodian: get('fromCustodian'),
        toCustodian: get('toCustodian'),
        date: get('date'),
        authorisedBy: get('authorisedBy'),
        reason: get('reason'),
        notes: get('notes'),
      };
      const remoteId = editing
        ? await patchOps('movements', editing.id, payload)
        : await postOps('movements', payload);
      const row: Movement = {
        id: remoteId || editing?.id || nextId('MOV', movements),
        dbId: editing?.dbId,
        assetId,
        assetName: asset?.name || editing?.assetName || get('assetName'),
        ...payload,
      };
      const next = editing
        ? movements.map((item) => (item.id === editing.id ? row : item))
        : [row, ...movements];
      setMovements(next);
      reportSuccess(
        editing ? 'Movement updated successfully' : 'Movement recorded successfully',
        'asset-movement-ok',
      );
    }

    if (modal.type === 'lifecycle') {
      const payload = {
        purchaseCost: get('purchaseCost'),
        bookValue: get('bookValue'),
        replacementCost: get('replacementCost'),
        usefulLife: get('usefulLife'),
        remainingLife: get('remainingLife'),
        annualMaintenance: get('annualMaintenance'),
        totalLifecycle: get('totalLifecycle'),
        condition: get('condition'),
        criticality: get('criticality'),
        priority: get('priority'),
        plannedYear: get('plannedYear'),
        capitalBudget: get('capitalBudget'),
        disposalDate: get('disposalDate'),
        disposalMethod: get('disposalMethod'),
        residualValue: get('residualValue'),
      };
      const remoteId = await postOps('lifecycle', payload);
      const row: Lifecycle = {
        id: remoteId || nextId('LFC', lifecycle),
        assetId,
        assetName: asset?.name || get('assetName'),
        ...payload,
      };
      const next = [row, ...lifecycle.filter((item) => item.assetId !== assetId)];
      setLifecycle(next);
      reportSuccess('Lifecycle plan saved successfully', 'asset-lifecycle-ok');
    }

    setModal(null);
  };

  const removeRelated = (
    kind: 'maintenance' | 'inspections' | 'allocations' | 'movements',
    row: { id: string },
  ) => {
    if (readOnly) return;
    const label =
      kind === 'maintenance'
        ? 'maintenance record'
        : kind === 'inspections'
          ? 'inspection'
          : kind === 'allocations'
            ? 'allocation'
            : 'movement';
    Modal.confirm({
      title: `Delete this ${label}?`,
      content: 'This removes it from the active list.',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (mode === 'live') {
          try {
            const res = await callAPIAsync(
              serviceType.COMMON,
              `${endPoint.ASSETS}/${kind}/${row.id}`,
              'DELETE',
              {},
            );
            if (!isOk(res)) {
              message.error(res?.message || `Could not delete ${label}`);
              return;
            }
          } catch {
            message.error(`Could not delete ${label}`);
            return;
          }
        }
        if (kind === 'maintenance') {
          const next = maintenance.filter((item) => item.id !== row.id);
          setMaintenance(next);
        } else if (kind === 'inspections') {
          const next = inspections.filter((item) => item.id !== row.id);
          setInspections(next);
        } else if (kind === 'allocations') {
          const next = allocations.filter((item) => item.id !== row.id);
          setAllocations(next);
        } else {
          const next = movements.filter((item) => item.id !== row.id);
          setMovements(next);
        }
        reportSuccess(
          `${label.charAt(0).toUpperCase()}${label.slice(1)} deleted successfully`,
          `asset-${kind}-delete-ok`,
        );
      },
    });
  };

  const openAllocationModal = (row?: Allocation) => {
    const asset = row ? assets.find((a) => a.id === row.assetId) : undefined;
    const customer =
      row?.customer || row?.company || asset?.company || formCompany || companies[0] || '';
    const jobSite = row?.jobSite || '';
    const employee = row?.employeeName || '';
    setAllocAssetId(row?.assetId || '');
    setAllocCustomer(customer);
    setAllocJobSite(jobSite);
    setAllocEmployee(employee);
    if (employee) setStaffOptions([{ id: 'current', name: employee }]);
    if (jobSite) setAllocSiteOptions((prev) => (prev.includes(jobSite) ? prev : [jobSite, ...prev]));
    setModal({ type: 'allocation', row });
  };

  const assetOptions = [...assets]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .map((row) => ({ value: row.id, label: `${row.id} — ${row.name}` }));

  const modalTitle = () => {
    if (!modal) return '';
    if (modal.type === 'asset') return modal.row ? 'Edit asset' : 'Add asset';
    if (modal.type === 'view') return 'Asset details';
    if (modal.type === 'maintenance') return modal.row ? 'Edit maintenance' : 'Add maintenance';
    if (modal.type === 'inspection') return modal.row ? 'Edit inspection' : 'Add inspection';
    if (modal.type === 'allocation') return modal.row ? 'Edit allocation' : 'Add allocation';
    if (modal.type === 'movement') return modal.row ? 'Edit movement' : 'Record movement';
    if (modal.type === 'lifecycle') return 'Lifecycle planning';
    return '';
  };

  const openAssetModal = (row?: Asset) => {
    const ownership = row?.ownership || OWNERSHIP_OPTIONS.find((o) => o === 'Client') || OWNERSHIP_OPTIONS[0] || 'Client';
    const customer =
      str(row?.customer).trim() || str(row?.company).trim() || companies[0] || '';
    setFormCompany(str(row?.company).trim() || customer);
    setFormCustomer(customer);
    setFormSite(row?.jobSite || '');
    setFormSiteOptions(
      row?.jobSite
        ? [row.jobSite, ...sites.filter((name) => name !== row.jobSite)]
        : [...sites],
    );
    setFormCategory(row?.category || categories[0] || '');
    setFormOwnership(ownership);
    setFormClientVisible(
      row ? Boolean(row.clientVisible) : defaultClientVisible(ownership),
    );
    setClientVisibleTouched(Boolean(row));
    setAssetPhoto(str(row?.photo).trim());
    setModal({ type: 'asset', row });
    if (customer) void loadFormSiteOptions(customer, row?.jobSite || '');
  };

  const textSorter = (getValue: (row: Asset) => string) => (a: Asset, b: Asset) =>
    getValue(a).localeCompare(getValue(b), undefined, { sensitivity: 'base' });

  const registerColumns: ColumnsType<Asset> = [
    {
      title: 'Asset',
      key: 'name',
      dataIndex: 'name',
      sorter: textSorter((row) => row.name || ''),
      defaultSortOrder: 'ascend',
      render: (_: string, row) => (
        <div className="ast-item">
          {row.photo ? (
            <div className="ast-item-icon ast-item-icon--photo" title={row.name}>
              <img src={row.photo} alt="" />
            </div>
          ) : (
            <div className="ast-item-icon">{row.name.slice(0, 1)}</div>
          )}
          <div>
            <strong>{row.name}</strong>
            <small>{row.id}</small>
          </div>
        </div>
      ),
    },
    {
      title: 'Category',
      key: 'category',
      dataIndex: 'category',
      sorter: textSorter((row) => row.category || ''),
    },
    ...(isAdmin
      ? [
          {
            title: 'Ownership',
            key: 'ownership',
            dataIndex: 'ownership',
            sorter: textSorter((row) => row.ownership || ''),
          } as const,
        ]
      : []),
    {
      title: 'Condition',
      key: 'condition',
      dataIndex: 'condition',
      sorter: textSorter((row) => row.condition || ''),
    },
    {
      title: 'Status',
      key: 'status',
      dataIndex: 'status',
      sorter: textSorter((row) => row.status || ''),
      render: (value: string) => (
        <span className={`ast-status ${statusClass(value)}`}>{value}</span>
      ),
    },
    {
      title: 'Job site',
      key: 'jobSite',
      dataIndex: 'jobSite',
      sorter: textSorter((row) => row.jobSite || ''),
      render: (value: string) => value || '—',
    },
    {
      title: 'Action',
      key: 'actions',
      width: 120,
      align: 'right' as const,
      render: (_: unknown, row: Asset) => (
        <Space size={4} wrap={false} className="new-reports-row-actions">
          <Button
            type="link"
            size="small"
            className="ast-icon"
            title="View"
            icon={<EyeOutlined />}
            onClick={() => setModal({ type: 'view', row })}
          />
          {!readOnly && registerListTab === 'deleted' ? (
            <>
              <Button
                type="link"
                size="small"
                className="ast-icon"
                title="Restore"
                icon={<UndoOutlined />}
                onClick={() => restoreAsset(row)}
              />
              <Button
                type="link"
                size="small"
                className="ast-icon"
                title="Delete permanently"
                icon={<DeleteOutlined />}
                onClick={() => removeAsset(row)}
              />
            </>
          ) : null}
          {!readOnly && registerListTab === 'active' ? (
            <>
              <Button
                type="link"
                size="small"
                className="ast-icon"
                title="Edit"
                icon={<EditOutlined />}
                onClick={() => openAssetModal(row)}
              />
              <Button
                type="link"
                size="small"
                className="ast-icon"
                title="Delete"
                icon={<DeleteOutlined />}
                onClick={() => removeAsset(row)}
              />
            </>
          ) : null}
        </Space>
      ),
    },
  ];

  const primaryAction = () => {
    if (readOnly) return;
    if (tab === 'Asset Register') openAssetModal();
    else if (tab === 'Maintenance') {
      setRelatedPhotos([]);
      setModal({ type: 'maintenance' });
    } else if (tab === 'Inspections') {
      setRelatedPhotos([]);
      setModal({ type: 'inspection' });
    } else if (tab === 'Allocations') openAllocationModal();
    else if (tab === 'Asset Movements') setModal({ type: 'movement' });
    else if (tab === 'Lifecycle Planning') setModal({ type: 'lifecycle' });
  };

  const primaryLabel = readOnly
    ? ''
    : tab === 'Asset Register' && registerListTab === 'active'
      ? 'Add Asset'
      : tab === 'Asset Register'
        ? ''
      : tab === 'Maintenance'
        ? 'Add maintenance'
        : tab === 'Inspections'
          ? 'Add inspection'
          : tab === 'Allocations'
            ? 'Add allocation'
            : tab === 'Asset Movements'
              ? 'Record movement'
              : tab === 'Lifecycle Planning'
                ? 'Update lifecycle'
                : '';

  const registerTitle = isCustomer ? 'My Assets' : 'Asset Register';
  const pageTitle = isCustomer ? 'Asset Management' : 'Asset Register';

  return (
    <Layout title={pageTitle}>
      <div className="ast-page">
        <header className="ast-heading">
          <div>
            <h1>{pageTitle}</h1>
            <p>
              {isCustomer
                ? 'View your company assets, maintenance history, inspections and lifecycle plans'
                : 'Manage, track and maintain company, customer and site assets throughout their lifecycle'}
            </p>
          </div>
          {primaryLabel ? (
            <button type="button" className="ast-primary" onClick={primaryAction}>
              <PlusOutlined /> {primaryLabel}
            </button>
          ) : null}
        </header>

        <section className="ast-metrics">
          {(
            [
              [isCustomer ? 'My Assets' : 'Total Assets', stats.total, ''],
              ['Operational', stats.operational, ''],
              ['Under Maintenance', stats.maintenance, 'amber'],
              ['Inspections Due', stats.inspectionsDue, 'blue'],
              ['Out of Service', stats.outOfService, 'red'],
              ...(isCustomer
                ? []
                : ([['Disposed Assets', stats.disposed, 'blue']] as [string, number, string][])),
            ] as [string, number, string][]
          ).map(([label, value, tone]) => (
            <article key={label} className={`ast-metric ${tone}`.trim()}>
              <strong>{value}</strong>
              <span>{label}</span>
            </article>
          ))}
        </section>

        <nav className="ast-tabs" aria-label="Asset Register sections">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              className={tab === name ? 'active' : ''}
              onClick={() => setTab(name)}
            >
              {name === 'Asset Register' && <AppstoreOutlined />}
              {name === 'Maintenance' && <ToolOutlined />}
              {name === 'Inspections' && <AuditOutlined />}
              {name === 'Allocations' && <CheckCircleOutlined />}
              {name === 'Asset Movements' && <SwapOutlined />}
              {name === 'Lifecycle Planning' && <WarningOutlined />}
              {name === 'Reports' && <BarChartOutlined />}
              {name === 'Asset Register' ? registerTitle : name}
            </button>
          ))}
        </nav>

        {tab === 'Asset Register' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>{registerTitle}</h2>
              <div className="ast-tools">
                <label className="ast-search">
                  <SearchOutlined />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search assets..."
                  />
                </label>
                {isAdmin ? (
                  <select
                    value={ownershipScope}
                    onChange={(event) => setOwnershipScope(event.target.value as OwnershipScope)}
                    aria-label="Asset scope"
                  >
                    <option value="all">All Assets</option>
                    <option value="client">Client Assets</option>
                    <option value="internal">Internal Assets</option>
                  </select>
                ) : null}
                <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                  <option>All categories</option>
                  {categories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                {registerListTab === 'active' ? (
                  <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option>All statuses</option>
                    {STATUSES.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                ) : null}
                {isAdmin ? (
                  <select
                    value={ownershipFilter}
                    onChange={(event) => setOwnershipFilter(event.target.value)}
                  >
                    <option>All ownership</option>
                    {OWNERSHIP_OPTIONS.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                ) : null}
              </div>
            </div>

            {isAdmin ? (
              <Tabs
                className="sv-s360-tabs"
                activeKey={registerListTab}
                onChange={(key) => setRegisterListTab(key as 'active' | 'deleted')}
                items={[
                  { key: 'active', label: 'Assets' },
                  { key: 'deleted', label: `Deleted (${deletedCount})` },
                ]}
              />
            ) : null}

            <div className="ast-scroll ast-register-table-panel">
              <Table
                className="ast-register-table"
                rowKey="id"
                columns={registerColumns}
                dataSource={filteredAssets}
                pagination={false}
                locale={{
                  emptyText:
                    mode === 'loading'
                      ? 'Loading assets…'
                      : registerListTab === 'deleted'
                        ? 'No deleted assets.'
                        : 'No assets match your filters.',
                }}
              />
            </div>
          </section>
        ) : null}

        {tab === 'Maintenance' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Maintenance</h2>
            </div>
            <div className="ast-scroll">
              <table>
                <thead>
                  <tr>
                    {MAINTENANCE_COLUMNS.filter((col) => !isCustomer || col.key !== 'totalCost').map(
                      (col) => (
                        <th key={col.key}>{col.label}</th>
                      ),
                    )}
                    {!readOnly ? <th>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {maintenance.map((row) => (
                    <tr key={row.id}>
                      <td>{row.assetName}</td>
                      <td>{row.type}</td>
                      <td>{row.description}</td>
                      <td>{row.scheduledDate || '—'}</td>
                      <td>{row.completedDate || '—'}</td>
                      <td>{row.technician || '—'}</td>
                      {!isCustomer ? (
                        <td>{row.totalCost ? `$${row.totalCost}` : '—'}</td>
                      ) : null}
                      <td>
                        <span className={`ast-status ${statusClass(row.status)}`}>{row.status}</span>
                      </td>
                      {!readOnly ? (
                        <td>
                          <Space size={4}>
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Edit"
                              icon={<EditOutlined />}
                              onClick={() => {
                                setRelatedPhotos(parsePhotoList(row.photos));
                                setModal({ type: 'maintenance', row });
                              }}
                            />
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Delete"
                              icon={<DeleteOutlined />}
                              onClick={() => removeRelated('maintenance', row)}
                            />
                          </Space>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {!maintenance.length ? (
                    <tr>
                      <td colSpan={(isCustomer ? 7 : 8) + (readOnly ? 0 : 1)} className="ast-empty">
                        No maintenance records yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === 'Inspections' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Inspections</h2>
            </div>
            <div className="ast-scroll">
              <table>
                <thead>
                  <tr>
                    {INSPECTION_COLUMNS.map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                    {!readOnly ? <th>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {inspections.map((row) => (
                    <tr key={row.id}>
                      <td>{row.assetName}</td>
                      <td>{row.type}</td>
                      <td>{row.date}</td>
                      <td>{row.inspector}</td>
                      <td>{row.condition}</td>
                      <td>{row.risk}</td>
                      <td>
                        <span className={`ast-status ${statusClass(row.result)}`}>{row.result}</span>
                      </td>
                      <td>{row.nextInspection || '—'}</td>
                      {!readOnly ? (
                        <td>
                          <Space size={4}>
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Edit"
                              icon={<EditOutlined />}
                              onClick={() => {
                                setRelatedPhotos(parsePhotoList(row.photos));
                                setModal({ type: 'inspection', row });
                              }}
                            />
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Delete"
                              icon={<DeleteOutlined />}
                              onClick={() => removeRelated('inspections', row)}
                            />
                          </Space>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {!inspections.length ? (
                    <tr>
                      <td colSpan={readOnly ? 8 : 9} className="ast-empty">
                        No inspections recorded.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === 'Allocations' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Allocations</h2>
            </div>
            <div className="ast-scroll">
              <table>
                <thead>
                  <tr>
                    {ALLOC_COLUMNS.map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                    {!readOnly ? <th>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((row) => (
                    <tr key={row.id}>
                      <td>{row.assetName}</td>
                      <td>{row.employeeName}</td>
                      <td>{row.customer || row.company || '—'}</td>
                      <td>{row.jobSite || '—'}</td>
                      <td>{row.allocationDate}</td>
                      <td>{row.expectedReturn || '—'}</td>
                      <td>{row.conditionAtIssue}</td>
                      <td>
                        <span className={`ast-status ${statusClass(row.status)}`}>{row.status}</span>
                      </td>
                      {!readOnly ? (
                        <td>
                          <Space size={4}>
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Edit"
                              icon={<EditOutlined />}
                              onClick={() => openAllocationModal(row)}
                            />
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Delete"
                              icon={<DeleteOutlined />}
                              onClick={() => removeRelated('allocations', row)}
                            />
                          </Space>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {!allocations.length ? (
                    <tr>
                      <td colSpan={readOnly ? 8 : 9} className="ast-empty">
                        No allocations yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === 'Asset Movements' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Asset Movements</h2>
            </div>
            <div className="ast-scroll">
              <table>
                <thead>
                  <tr>
                    {MOVEMENT_COLUMNS.map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                    {!readOnly ? <th>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {movements.map((row) => (
                    <tr key={row.id}>
                      <td>{row.assetName}</td>
                      <td>{row.type}</td>
                      <td>{row.fromLocation}</td>
                      <td>{row.toLocation}</td>
                      <td>{row.date}</td>
                      <td>{row.authorisedBy}</td>
                      <td>{row.reason}</td>
                      {!readOnly ? (
                        <td>
                          <Space size={4}>
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Edit"
                              icon={<EditOutlined />}
                              onClick={() => setModal({ type: 'movement', row })}
                            />
                            <Button
                              type="link"
                              size="small"
                              className="ast-icon"
                              title="Delete"
                              icon={<DeleteOutlined />}
                              onClick={() => removeRelated('movements', row)}
                            />
                          </Space>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {!movements.length ? (
                    <tr>
                      <td colSpan={readOnly ? 7 : 8} className="ast-empty">
                        No movements recorded.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === 'Lifecycle Planning' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Lifecycle Planning</h2>
            </div>
            <div className="ast-scroll">
              <table>
                <thead>
                  <tr>
                    {LIFECYCLE_COLUMNS.filter(
                      (col) =>
                        !isCustomer ||
                        (col.key !== 'purchaseCost' && col.key !== 'replacementCost'),
                    ).map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lifecycle.map((row) => (
                    <tr key={row.id}>
                      <td>{row.assetName}</td>
                      {!isCustomer ? (
                        <>
                          <td>{row.purchaseCost ? `$${row.purchaseCost}` : '—'}</td>
                          <td>{row.replacementCost ? `$${row.replacementCost}` : '—'}</td>
                        </>
                      ) : null}
                      <td>{row.usefulLife || '—'}</td>
                      <td>{row.remainingLife || '—'}</td>
                      <td>{row.criticality}</td>
                      <td>
                        <span className={`ast-status ${statusClass(row.priority)}`}>{row.priority}</span>
                      </td>
                      <td>{row.plannedYear || '—'}</td>
                    </tr>
                  ))}
                  {!lifecycle.length ? (
                    <tr>
                      <td colSpan={isCustomer ? 6 : 8} className="ast-empty">
                        No lifecycle plans yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === 'Reports' ? (
          <section className="ast-panel">
            <AssetReportsPanel isAdmin={isAdmin} isCustomer={isCustomer} />
          </section>
        ) : null}

        <p className="ast-demo">
          {mode === 'live'
            ? isCustomer
              ? 'Synced with Service360 · Your company assets only (read-only).'
              : 'Synced with Service360 · Register, maintenance, inspections, allocations, movements, lifecycle and reports.'
            : 'Loading asset data…'}
        </p>

        {modal ? (
          <div className="ast-overlay">
            <section className="ast-dialog" role="dialog" aria-modal="true" aria-label="Asset details">
              <h2>{modalTitle()}</h2>

              {modal.type === 'view' ? (
                <>
                  {modal.row.photo ? (
                    <div className="ast-view-icon">
                      <div className="ast-item-icon ast-item-icon--photo" title={modal.row.name}>
                        <img src={modal.row.photo} alt="" />
                      </div>
                      <small>Asset photo</small>
                    </div>
                  ) : null}
                  <dl>
                    {(
                      [
                        ['Asset ID', modal.row.id],
                        ['Asset name', modal.row.name],
                        ['Category', modal.row.category],
                        ['Subcategory', modal.row.subcategory || '—'],
                        ['Ownership', modal.row.ownership],
                        ['Client visible', modal.row.clientVisible ? 'Yes' : 'No'],
                        ['Manufacturer', modal.row.manufacturer || '—'],
                        ['Model', modal.row.model || '—'],
                        ['Serial number', modal.row.serial || '—'],
                        ['Barcode / QR', modal.row.barcode || '—'],
                        ['Company', modal.row.company || '—'],
                        ['Customer', modal.row.customer || '—'],
                        ['Job site', modal.row.jobSite || '—'],
                        ['Location', modal.row.location || '—'],
                        ['Assigned to', modal.row.assignedTo || '—'],
                        ['Condition', modal.row.condition],
                        ['Criticality', modal.row.criticality],
                        ['Status', modal.row.status],
                        ...(!isCustomer
                          ? ([
                              [
                                'Purchase cost',
                                modal.row.purchaseCost ? `$${modal.row.purchaseCost}` : '—',
                              ],
                              [
                                'Replacement cost',
                                modal.row.replacementCost ? `$${modal.row.replacementCost}` : '—',
                              ],
                            ] as [string, string][])
                          : []),
                        ['Warranty expiry', modal.row.warrantyExpiry || '—'],
                        ['Next maintenance', modal.row.nextMaintenance || '—'],
                        ['Next inspection', modal.row.nextInspection || '—'],
                        ['Notes', modal.row.notes || '—'],
                      ] as [string, string][]
                    ).map(([label, value]) => (
                      <React.Fragment key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  <footer>
                    <button type="button" onClick={() => setModal(null)}>
                      Close
                    </button>
                    {!readOnly ? (
                      <button
                        type="button"
                        className="ast-primary"
                        onClick={() => openAssetModal(modal.row)}
                      >
                        Edit
                      </button>
                    ) : null}
                  </footer>
                </>
              ) : (
                <form
                  onSubmit={(event) => {
                    if (modal.type === 'asset') void saveAsset(event);
                    else void saveRelated(event);
                  }}
                >
                  <div className="ast-fields">
                    {modal.type === 'asset' ? (
                      <>
                        <Field label="Asset name" name="name" value={modal.row?.name} required />
                        <CategoryPicker
                          value={formCategory}
                          options={categories}
                          disabled={readOnly}
                          onChange={setFormCategory}
                          onAdd={addCategory}
                          onRemove={removeCategory}
                        />
                        <Field
                          label="Subcategory"
                          name="subcategory"
                          value={modal.row?.subcategory}
                          placeholder="Specific asset type"
                        />
                        <div>
                          <span className="ast-loc__label">Ownership</span>
                          <Select
                            value={formOwnership || undefined}
                            style={{ width: '100%' }}
                            options={OWNERSHIP_OPTIONS.map((name) => ({
                              value: name,
                              label: name,
                            }))}
                            onChange={(value) => {
                              const next = String(value || OWNERSHIP_OPTIONS[0] || 'Client');
                              setFormOwnership(next);
                              if (!clientVisibleTouched) {
                                setFormClientVisible(defaultClientVisible(next));
                              }
                            }}
                            getPopupContainer={() => document.body}
                            dropdownStyle={{ zIndex: 11000 }}
                          />
                          <input type="hidden" name="ownership" value={formOwnership} readOnly />
                        </div>
                        <label className="ast-client-visible">
                          <input
                            type="checkbox"
                            checked={formClientVisible}
                            disabled={readOnly}
                            onChange={(event) => {
                              setClientVisibleTouched(true);
                              setFormClientVisible(event.target.checked);
                            }}
                          />
                          <span>
                            Client visible
                            <small>
                              Show this asset to the customer portal. Independent of ownership
                              (hired / leased / third-party stay hidden unless you tick this).
                            </small>
                          </span>
                        </label>
                        <div className="ast-span-2 ast-photo-field">
                          <span className="ast-loc__label">Asset photo (avatar)</span>
                          <UploadImageMultil
                            key={`asset-photo-${modal.row?.id || 'new'}`}
                            title=""
                            isImage
                            files={assetPhoto ? [assetPhoto] : []}
                            onChange={(files: string[]) => setAssetPhoto(str(files?.[0] || ''))}
                          />
                          <input type="hidden" name="photo" value={assetPhoto} readOnly />
                          {assetPhoto ? (
                            <div className="ast-view-icon" style={{ marginTop: 8 }}>
                              <div className="ast-item-icon ast-item-icon--photo" title="Avatar preview">
                                <img src={assetPhoto} alt="" />
                              </div>
                              <small>Row avatar preview</small>
                            </div>
                          ) : null}
                        </div>
                        <Field label="Manufacturer" name="manufacturer" value={modal.row?.manufacturer} />
                        <Field label="Model" name="model" value={modal.row?.model} />
                        <Field label="Serial number" name="serial" value={modal.row?.serial} />
                        <Field label="Barcode / QR code" name="barcode" value={modal.row?.barcode || modal.row?.id} />
                        <div>
                          <span className="ast-loc__label">Customer</span>
                          <Select
                            showSearch
                            allowClear
                            placeholder={
                              companies.length ? 'Select customer company' : 'No customers loaded'
                            }
                            value={formCustomer || undefined}
                            style={{ width: '100%' }}
                            options={companies.map((name) => ({
                              value: name,
                              label: name,
                            }))}
                            notFoundContent={
                              companies.length ? 'No match' : 'No customer companies available'
                            }
                            onChange={(value) => {
                              const next = String(value || '');
                              setFormCustomer(next);
                              setFormCompany(next);
                              setFormSite('');
                              void loadFormSiteOptions(next, '');
                            }}
                            getPopupContainer={() => document.body}
                            dropdownStyle={{ zIndex: 11000 }}
                          />
                          <input type="hidden" name="customer" value={formCustomer} readOnly />
                          <input type="hidden" name="company" value={formCompany || formCustomer} readOnly />
                          {!companies.length ? (
                            <small style={{ color: '#b45309', display: 'block', marginTop: 4 }}>
                              No customer companies found. Add companies under Directory first.
                            </small>
                          ) : null}
                        </div>
                        <div>
                          <span className="ast-loc__label">Job site</span>
                          <Select
                            dropdownClassName="ast-site-dropdown"
                            showSearch
                            allowClear
                            optionFilterProp="children"
                            placeholder={
                              formCustomer || formCompany
                                ? 'Select site for this customer'
                                : 'Select customer first'
                            }
                            value={formSite || undefined}
                            style={{ width: '100%' }}
                            getPopupContainer={() => document.body}
                            dropdownStyle={{ zIndex: 11000 }}
                            onChange={(value) => setFormSite(String(value || ''))}
                          >
                            {(formSiteOptions.length ? formSiteOptions : sites).map((name) => (
                              <Select.Option key={name} value={name}>
                                {name}
                              </Select.Option>
                            ))}
                          </Select>
                          <input type="hidden" name="jobSite" value={formSite} readOnly />
                        </div>
                        <Field
                          label="Location"
                          name="location"
                          value={modal.row?.location}
                          placeholder="Building, floor, room or storage"
                        />
                        <Field label="Assigned to" name="assignedTo" value={modal.row?.assignedTo} />
                        <Field label="Supplier" name="supplier" value={modal.row?.supplier} />
                        <Field label="Purchase date" name="purchaseDate" type="date" value={modal.row?.purchaseDate} />
                        <Field label="Purchase cost" name="purchaseCost" type="number" value={modal.row?.purchaseCost} />
                        <Field label="Installation date" name="installDate" type="date" value={modal.row?.installDate} />
                        <Field
                          label="Commissioning date"
                          name="commissioningDate"
                          type="date"
                          value={modal.row?.commissioningDate}
                        />
                        <Field
                          label="Warranty expiry"
                          name="warrantyExpiry"
                          type="date"
                          value={modal.row?.warrantyExpiry}
                        />
                        <Field
                          label="Expected useful life (years)"
                          name="usefulLife"
                          type="number"
                          value={modal.row?.usefulLife}
                        />
                        <Field
                          label="Replacement cost"
                          name="replacementCost"
                          type="number"
                          value={modal.row?.replacementCost}
                        />
                        <SelectField
                          label="Condition"
                          name="condition"
                          options={CONDITION_VALUES}
                          value={modal.row?.condition}
                        />
                        <SelectField
                          label="Criticality"
                          name="criticality"
                          options={CRITICALITY}
                          value={modal.row?.criticality}
                        />
                        <SelectField label="Status" name="status" options={STATUSES} value={modal.row?.status} />
                        <Field
                          label="Last maintenance"
                          name="lastMaintenance"
                          type="date"
                          value={modal.row?.lastMaintenance}
                        />
                        <Field
                          label="Next maintenance"
                          name="nextMaintenance"
                          type="date"
                          value={modal.row?.nextMaintenance}
                        />
                        <Field
                          label="Last inspection"
                          name="lastInspection"
                          type="date"
                          value={modal.row?.lastInspection}
                        />
                        <Field
                          label="Next inspection"
                          name="nextInspection"
                          type="date"
                          value={modal.row?.nextInspection}
                        />
                        <Field
                          label="Documents"
                          name="documents"
                          value={modal.row?.documents}
                          className="ast-span-2"
                          placeholder="Manuals, certificates, invoices"
                        />
                        <TextArea label="Notes" name="notes" value={modal.row?.notes} />
                      </>
                    ) : null}

                    {modal.type !== 'asset' ? (
                      <>
                        <label className="ast-span-2">
                          Asset
                          <select
                            name="assetId"
                            required
                            defaultValue={
                              modal.type === 'allocation'
                                ? allocAssetId || modal.row?.assetId || ''
                                : 'row' in modal && modal.row
                                  ? modal.row.assetId
                                  : ''
                            }
                            onChange={(event) => {
                              if (modal.type !== 'allocation') return;
                              const nextId = event.target.value;
                              setAllocAssetId(nextId);
                              const nextAsset = assets.find((a) => a.id === nextId);
                              const customer =
                                nextAsset?.company || formCompany || companies[0] || '';
                              setAllocCustomer(customer);
                              if (nextAsset?.jobSite) setAllocJobSite(nextAsset.jobSite);
                              setAllocEmployee('');
                            }}
                          >
                            <option value="">— Select asset —</option>
                            {assetOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    ) : null}

                    {modal.type === 'maintenance' ? (
                      <>
                        <SelectField
                          label="Maintenance type"
                          name="type"
                          options={MAINTENANCE_TYPES}
                          value={modal.row?.type}
                        />
                        <SelectField
                          label="Status"
                          name="status"
                          options={MAINTENANCE_STATUSES}
                          value={modal.row?.status}
                        />
                        <Field
                          label="Scheduled date"
                          name="scheduledDate"
                          type="date"
                          value={modal.row?.scheduledDate}
                        />
                        <Field
                          label="Completion date"
                          name="completedDate"
                          type="date"
                          value={modal.row?.completedDate}
                        />
                        <Field
                          label="Assigned technician"
                          name="technician"
                          value={modal.row?.technician}
                        />
                        <Field label="Service provider" name="provider" value={modal.row?.provider} />
                        <Field
                          label="Labour cost"
                          name="labourCost"
                          type="number"
                          value={modal.row?.labourCost}
                        />
                        <Field
                          label="Parts / material cost"
                          name="partsCost"
                          type="number"
                          value={modal.row?.partsCost}
                        />
                        <Field
                          label="Total maintenance cost"
                          name="totalCost"
                          type="number"
                          value={modal.row?.totalCost}
                        />
                        <Field
                          label="Next maintenance date"
                          name="nextDate"
                          type="date"
                          value={modal.row?.nextDate}
                        />
                        <TextArea
                          label="Work description"
                          name="description"
                          value={modal.row?.description}
                        />
                        <TextArea
                          label="Maintenance checklist"
                          name="checklist"
                          value={modal.row?.checklist}
                        />
                        <div className="ast-span-2 ast-photo-field">
                          <span className="ast-loc__label">Before / after photos</span>
                          <UploadImageMultil
                            key={`mnt-photos-${modal.row?.id || 'new'}`}
                            title=""
                            isImage
                            multiple
                            files={relatedPhotos}
                            onChange={(files: string[]) => setRelatedPhotos(files || [])}
                          />
                          <input
                            type="hidden"
                            name="photos"
                            value={serializePhotoList(relatedPhotos)}
                            readOnly
                          />
                          {relatedPhotos.length ? (
                            <Image.PreviewGroup>
                              <div className="ast-photo-thumbs">
                                {relatedPhotos.map((url) => (
                                  <Image
                                    key={url}
                                    src={url}
                                    width={72}
                                    height={72}
                                    style={{ objectFit: 'cover', borderRadius: 4 }}
                                  />
                                ))}
                              </div>
                            </Image.PreviewGroup>
                          ) : null}
                        </div>
                        <Field
                          label="Supporting documents"
                          name="documents"
                          className="ast-span-2"
                          value={modal.row?.documents}
                        />
                      </>
                    ) : null}

                    {modal.type === 'inspection' ? (
                      <>
                        <SelectField
                          label="Inspection type"
                          name="type"
                          options={INSPECTION_TYPES}
                          value={modal.row?.type}
                        />
                        <Field
                          label="Inspection date"
                          name="date"
                          type="date"
                          value={modal.row?.date}
                          required
                        />
                        <Field
                          label="Inspector"
                          name="inspector"
                          value={modal.row?.inspector}
                          required
                        />
                        <SelectField
                          label="Condition rating"
                          name="condition"
                          options={CONDITION_VALUES}
                          value={modal.row?.condition}
                        />
                        <SelectField
                          label="Risk rating"
                          name="risk"
                          options={RISK_RATINGS}
                          value={modal.row?.risk}
                        />
                        <SelectField
                          label="Result"
                          name="result"
                          options={INSPECTION_RESULTS}
                          value={modal.row?.result}
                        />
                        <Field
                          label="Next inspection"
                          name="nextInspection"
                          type="date"
                          value={modal.row?.nextInspection}
                        />
                        <Field label="Signature" name="signature" value={modal.row?.signature} />
                        <TextArea
                          label="Inspection checklist"
                          name="checklist"
                          value={modal.row?.checklist}
                        />
                        <TextArea label="Defects" name="defects" value={modal.row?.defects} />
                        <TextArea
                          label="Corrective actions"
                          name="actions"
                          value={modal.row?.actions}
                        />
                        <div className="ast-span-2 ast-photo-field">
                          <span className="ast-loc__label">Photos</span>
                          <UploadImageMultil
                            key={`insp-photos-${modal.row?.id || 'new'}`}
                            title=""
                            isImage
                            multiple
                            files={relatedPhotos}
                            onChange={(files: string[]) => setRelatedPhotos(files || [])}
                          />
                          <input
                            type="hidden"
                            name="photos"
                            value={serializePhotoList(relatedPhotos)}
                            readOnly
                          />
                        </div>
                      </>
                    ) : null}

                    {modal.type === 'allocation' ? (
                      <>
                        <div>
                          <span className="ast-loc__label">Employee</span>
                          <Select
                            showSearch
                            allowClear
                            optionFilterProp="label"
                            placeholder={
                              allocCustomer
                                ? 'Select staff on customer sites'
                                : 'Select asset / customer first'
                            }
                            value={allocEmployee || undefined}
                            style={{ width: '100%' }}
                            options={staffOptions.map((row) => ({
                              value: row.name,
                              label: row.name,
                            }))}
                            onChange={(value) => setAllocEmployee(String(value || ''))}
                            getPopupContainer={() => document.body}
                            dropdownStyle={{ zIndex: 11000 }}
                            notFoundContent={
                              allocCustomer
                                ? "No staff assigned to this customer's sites"
                                : 'Pick an asset first'
                            }
                          />
                          <input type="hidden" name="employeeName" value={allocEmployee} readOnly />
                        </div>
                        <Field
                          label="Customer"
                          name="customer"
                          value={allocCustomer || formCompany || companies[0] || ''}
                        />
                        <div>
                          <span className="ast-loc__label">Job site</span>
                          <Select
                            showSearch
                            allowClear
                            optionFilterProp="label"
                            placeholder="Select customer job site"
                            value={allocJobSite || undefined}
                            style={{ width: '100%' }}
                            options={(allocSiteOptions.length
                              ? allocSiteOptions
                              : sites
                            ).map((name) => ({
                              value: name,
                              label: name,
                            }))}
                            onChange={(value) => {
                              setAllocJobSite(String(value || ''));
                              setAllocEmployee('');
                            }}
                            getPopupContainer={() => document.body}
                            dropdownStyle={{ zIndex: 11000 }}
                          />
                          <input type="hidden" name="jobSite" value={allocJobSite} readOnly />
                        </div>
                        <Field
                          label="Allocation date"
                          name="allocationDate"
                          type="date"
                          value={modal.row?.allocationDate}
                          required
                        />
                        <Field
                          label="Expected return"
                          name="expectedReturn"
                          type="date"
                          value={modal.row?.expectedReturn}
                        />
                        <Field
                          label="Actual return"
                          name="actualReturn"
                          type="date"
                          value={modal.row?.actualReturn}
                        />
                        <SelectField
                          label="Condition at issue"
                          name="conditionAtIssue"
                          options={CONDITION_VALUES}
                          value={modal.row?.conditionAtIssue}
                        />
                        <SelectField
                          label="Condition at return"
                          name="conditionAtReturn"
                          options={CONDITION_VALUES}
                          value={modal.row?.conditionAtReturn}
                        />
                        <Field label="Issued by" name="issuedBy" value={modal.row?.issuedBy} />
                        <SelectField
                          label="Status"
                          name="status"
                          options={ALLOCATION_STATUSES}
                          value={modal.row?.status}
                        />
                        <Field
                          label="Acknowledgement"
                          name="acknowledgement"
                          value={modal.row?.acknowledgement}
                          className="ast-span-2"
                        />
                      </>
                    ) : null}

                    {modal.type === 'movement' ? (
                      <>
                        <SelectField
                          label="Movement type"
                          name="type"
                          options={MOVEMENT_TYPES}
                          value={modal.row?.type}
                        />
                        <Field
                          label="Movement date"
                          name="date"
                          type="date"
                          value={modal.row?.date}
                          required
                        />
                        <Field
                          label="Previous location"
                          name="fromLocation"
                          value={modal.row?.fromLocation}
                        />
                        <Field
                          label="New location"
                          name="toLocation"
                          value={modal.row?.toLocation}
                          required
                        />
                        <Field
                          label="Previous custodian"
                          name="fromCustodian"
                          value={modal.row?.fromCustodian}
                        />
                        <Field
                          label="New custodian"
                          name="toCustodian"
                          value={modal.row?.toCustodian}
                        />
                        <Field
                          label="Authorised by"
                          name="authorisedBy"
                          value={modal.row?.authorisedBy}
                        />
                        <Field
                          label="Reason"
                          name="reason"
                          className="ast-span-2"
                          value={modal.row?.reason}
                        />
                        <TextArea label="Notes" name="notes" value={modal.row?.notes} />
                      </>
                    ) : null}

                    {modal.type === 'lifecycle' ? (
                      <>
                        <Field label="Original purchase cost" name="purchaseCost" type="number" />
                        <Field label="Current book value" name="bookValue" type="number" />
                        <Field label="Replacement cost" name="replacementCost" type="number" />
                        <Field label="Expected useful life (years)" name="usefulLife" type="number" />
                        <Field label="Remaining useful life (years)" name="remainingLife" type="number" />
                        <Field label="Annual maintenance cost" name="annualMaintenance" type="number" />
                        <Field label="Total lifecycle cost" name="totalLifecycle" type="number" />
                        <SelectField label="Condition rating" name="condition" options={CONDITION_VALUES} />
                        <SelectField label="Asset criticality" name="criticality" options={CRITICALITY} />
                        <SelectField label="Replacement priority" name="priority" options={REPLACEMENT_PRIORITY} />
                        <Field label="Planned replacement year" name="plannedYear" placeholder="2027" />
                        <Field label="Capital budget" name="capitalBudget" type="number" />
                        <Field label="Disposal date" name="disposalDate" type="date" />
                        <SelectField label="Disposal method" name="disposalMethod" options={['', ...DISPOSAL_METHODS]} />
                        <Field label="Residual value" name="residualValue" type="number" />
                      </>
                    ) : null}
                  </div>
                  <footer>
                    <button type="button" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="ast-primary">
                      Save record
                    </button>
                  </footer>
                </form>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </Layout>
  );
};

export default AssetsPage;
