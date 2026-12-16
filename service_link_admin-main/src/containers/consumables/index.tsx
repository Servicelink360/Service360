import Layout from '@app/components/layout/Layout';
import { dateTimeFormat } from '@app/config/data.config';
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  EyeOutlined,
  HistoryOutlined,
  MailOutlined,
  PlusOutlined,
  SendOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  UndoOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Link, useHistory, useLocation } from 'react-router-dom';
import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  Divider,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Popover,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { userType } from '../../constants/statusUser';
import { callAPIAsync, callAPIUploadAsync } from '../../library/helpers/api';
import EmailTemplateEditor from './EmailTemplateEditor';
import './consumables.css';
import '../shared/directory-s360.css';

type ConsumablesMainTab = 'order' | 'history' | 'catalog' | 'supplies' | 'email';
type ConsumablesTabIcon = React.ComponentType<{ style?: React.CSSProperties; className?: string }>;

/** Main section tabs — same chrome pattern as PPE Management. */
const CONSUMABLES_TABS: Array<{ key: ConsumablesMainTab; label: string; Icon: ConsumablesTabIcon }> = [
  { key: 'order', label: 'Order consumables', Icon: ShoppingCartOutlined },
  { key: 'catalog', label: 'Catalog', Icon: AppstoreOutlined },
  { key: 'supplies', label: 'Suppliers', Icon: TeamOutlined },
  { key: 'history', label: 'Order history', Icon: HistoryOutlined },
  { key: 'email', label: 'Email template', Icon: MailOutlined },
];

type ConsumableRow = {
  id: number;
  name: string;
  category?: string | null;
  stockCode?: string | null;
  unit: string;
  description?: string | null;
  isActive: boolean;
};

/** Starter category only — admins add more (e.g. Plumbing Products) via select-or-add. */
const DEFAULT_CONSUMABLE_CATEGORIES = ['Cleaning Products'];
const CONSUMABLE_CATEGORIES_KEY = 'consumable-categories-list';

function mergeCategoryList(...lists: Array<Iterable<string> | string[] | undefined>) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const name = String(raw || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function loadConsumableCategories(): string[] {
  try {
    const raw = localStorage.getItem(CONSUMABLE_CATEGORIES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return mergeCategoryList(DEFAULT_CONSUMABLE_CATEGORIES, parsed.map(String));
      }
    }
  } catch {
    /* ignore */
  }
  return [...DEFAULT_CONSUMABLE_CATEGORIES];
}

function persistConsumableCategories(all: string[]) {
  try {
    localStorage.setItem(CONSUMABLE_CATEGORIES_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

type PartyOptionGroup = {
  label: string;
  options: Array<{ value: string; label: string }>;
};

/** Select-or-add supplier — same UX as personnel type. */
function SupplierPartyPicker({
  value,
  onChange,
  groups,
  onQuickAdd,
  onRemoveSupplier,
  placeholder = 'Select or add supplier',
  disabled = false,
  size = 'large',
}: {
  value?: string;
  onChange?: (value: string | undefined) => void;
  groups: PartyOptionGroup[];
  onQuickAdd: (name: string) => Promise<string | null>;
  onRemoveSupplier?: (supplierId: number) => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  size?: 'middle' | 'large';
}) {
  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const selected = String(value || '').trim();
  const selectedLabel =
    groups
      .flatMap((g) => g.options)
      .find((opt) => opt.value === selected)?.label || selected;

  const selectParty = (partyKey: string) => {
    onChange?.(partyKey);
    setOpen(false);
  };

  const handleAdd = async () => {
    const label = String(newLabel || '').trim();
    if (!label) {
      message.warning('Enter a supplier name first');
      return;
    }
    setAdding(true);
    try {
      const partyKey = await onQuickAdd(label);
      if (!partyKey) return;
      setNewLabel('');
      selectParty(partyKey);
    } finally {
      setAdding(false);
    }
  };

  const panel = (
    <div
      className="consumables-supplier-panel"
      style={{
        background: '#fff',
        borderRadius: 2,
        boxShadow: '0 3px 6px -4px rgba(0,0,0,.12), 0 6px 16px 0 rgba(0,0,0,.08)',
        width: 420,
        maxWidth: '90vw',
      }}
    >
      <div style={{ maxHeight: 280, overflowY: 'auto', padding: '4px 0' }}>
        {groups.every((g) => !g.options.length) ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No suppliers yet" />
        ) : (
          groups.map((group) =>
            group.options.length ? (
              <div key={group.label}>
                <div
                  style={{
                    padding: '6px 12px 4px',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: '#8c8c8c',
                  }}
                >
                  {group.label}
                </div>
                {group.options.map((opt) => {
                  const isSupplier = opt.value.startsWith('supplier:');
                  const supplierId = isSupplier
                    ? Number(opt.value.slice('supplier:'.length))
                    : null;
                  return (
                    <div
                      key={opt.value}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 12px',
                        borderBottom: '1px solid #f0f0f0',
                        cursor: 'pointer',
                        background: selected === opt.value ? '#f6ffed' : undefined,
                      }}
                      onClick={() => selectParty(opt.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          selectParty(opt.value);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                    >
                      <span style={{ flex: 1, fontSize: 14, color: 'rgba(0, 0, 0, 0.88)' }}>
                        {opt.label}
                      </span>
                      {isSupplier && onRemoveSupplier && Number.isFinite(supplierId) ? (
                        <Button
                          type="text"
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          loading={removing}
                          aria-label={`Remove ${opt.label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setRemoving(true);
                            void Promise.resolve(onRemoveSupplier(supplierId as number)).finally(
                              () => setRemoving(false),
                            );
                          }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null,
          )
        )}
      </div>
      <Divider style={{ margin: 0 }} />
      <div style={{ padding: '8px 12px' }}>
        <Space style={{ width: '100%' }}>
          <Input
            placeholder="New supplier name"
            value={newLabel}
            disabled={disabled || adding}
            maxLength={120}
            onChange={(event) => setNewLabel(event.target.value)}
            onPressEnter={(event) => {
              event.preventDefault();
              void handleAdd();
            }}
            onClick={(event) => event.stopPropagation()}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={disabled || adding}
            loading={adding}
            onClick={(event) => {
              event.stopPropagation();
              void handleAdd();
            }}
          >
            Add
          </Button>
        </Space>
      </div>
    </div>
  );

  const triggerHeight = size === 'large' ? 40 : 32;

  return (
    <div className="consumables-supplier-field">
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
          className="consumables-supplier-trigger ant-select ant-select-single ant-select-show-arrow"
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
              className={
                selectedLabel
                  ? 'ant-select-selection-item'
                  : 'ant-select-selection-placeholder'
              }
              style={{
                color: selectedLabel ? 'rgba(0, 0, 0, 0.88)' : 'rgba(0, 0, 0, 0.25)',
                opacity: 1,
              }}
            >
              {selectedLabel || placeholder}
            </span>
            <span className="ant-select-arrow" style={{ userSelect: 'none' }}>
              <DownOutlined />
            </span>
          </div>
        </div>
      </Popover>
      <style>{`
        .consumables-supplier-trigger .ant-select-selector {
          height: ${triggerHeight}px;
          align-items: center;
          display: flex;
        }
      `}</style>
    </div>
  );
}

/** Form-compatible select-or-add category (same UX as Assets). */
function ConsumableCategoryPicker({
  value,
  onChange,
  options,
  onAdd,
  onRemove,
  placeholder = 'Select or add category',
  removing = false,
  disabled = false,
}: {
  value?: string;
  onChange?: (value: string | undefined) => void;
  options: Array<{ value: string; label: string }>;
  onAdd: (label: string) => void;
  onRemove: (label: string) => void | Promise<void>;
  placeholder?: string;
  removing?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const selected = String(value || '').trim();

  const selectCategory = (label: string) => {
    onChange?.(label);
    setOpen(false);
  };

  const handleAdd = () => {
    const label = String(newLabel || '').trim();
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
      className="consumables-category-panel"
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
          options.map((opt) => (
            <div
              key={opt.value}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderBottom: '1px solid #f0f0f0',
                cursor: 'pointer',
                background:
                  selected.toLowerCase() === opt.value.toLowerCase() ? '#e6f4ff' : undefined,
              }}
              onClick={() => selectCategory(opt.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  selectCategory(opt.value);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span style={{ flex: 1, fontSize: 14, color: 'rgba(0, 0, 0, 0.88)' }}>
                {opt.label}
              </span>
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                loading={removing}
                aria-label={`Remove ${opt.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  void onRemove(opt.value);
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
            disabled={disabled || removing}
            maxLength={64}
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
            disabled={disabled || removing}
            loading={removing}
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
    <div className="consumables-category-field">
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
          className="consumables-category-trigger ant-select ant-select-single ant-select-show-arrow"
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
              className={
                selected ? 'ant-select-selection-item' : 'ant-select-selection-placeholder'
              }
              style={{
                color: selected ? 'rgba(0, 0, 0, 0.88)' : 'rgba(0, 0, 0, 0.25)',
                opacity: 1,
              }}
            >
              {selected || placeholder}
            </span>
            <span className="ant-select-arrow" style={{ userSelect: 'none' }}>
              <DownOutlined />
            </span>
          </div>
        </div>
      </Popover>
      <style>{`
        .consumables-category-trigger .ant-select-selector {
          height: 32px;
          align-items: center;
          display: flex;
        }
      `}</style>
    </div>
  );
}

type SupplierRow = {
  id: number;
  companyId?: number | null;
  name: string;
  category?: string | null;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  website?: string | null;
  notes?: string | null;
  isActive: boolean;
};

type CompanyOption = {
  id: number;
  name?: string;
  companyName?: string;
};

type DeliveryItem = {
  consumableId?: number | null;
  name: string;
  category?: string | null;
  stockCode?: string | null;
  unit: string;
  quantity: number;
};

type DeliveryEvent = {
  id: number;
  action: string;
  emailedTo?: string | null;
  emailedCc?: string | null;
  detail?: string | null;
  createdAt: string;
  actorName?: string;
};

type DeliveryRow = {
  id: number;
  customerId?: number | null;
  supplierId?: number | null;
  companyId?: number | null;
  customerName: string;
  companyName: string;
  siteName?: string;
  subject: string;
  notes?: string | null;
  itemsJson: string;
  items?: DeliveryItem[];
  emailedTo?: string | null;
  emailedCc?: string | null;
  emailedAt?: string | null;
  emailStatus: string;
  emailError?: string | null;
  createdAt: string;
  deletedAt?: string | null;
  /** Customer portal: brand sender (e.g. SERVICELINK). */
  fromLabel?: string | null;
  fromSender?: string | null;
  createdUser?: { fullName?: string; username?: string };
  events?: DeliveryEvent[];
};

type CustomerOption = {
  id: number;
  label: string;
  email?: string;
  companyName?: string;
  companyId?: number | null;
};

type SiteOption = {
  id: number;
  name: string;
  customerIds: number[];
  companyIds: number[];
};

type EmailSettings = {
  logoUrl?: string | null;
  logoWidth?: number | null;
  logoHeight?: number | null;
  headingText?: string | null;
  introText?: string | null;
  closingText?: string | null;
  signatureHtml?: string | null;
  bodyHtml?: string | null;
};

type ConfirmSendPreview = {
  supplierLabel: string;
  siteName: string;
  emailTo: string;
  emailCc: string;
  subject: string;
  itemCount: number;
  items: Array<{ name: string; quantity: number; unit: string }>;
};

type PartyContact = {
  userId: number | null;
  email: string;
  label: string;
  canDelete: boolean;
};

function parseItems(raw: string | null | undefined): DeliveryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function deliveryItems(row: DeliveryRow | null | undefined): DeliveryItem[] {
  if (!row) return [];
  if (Array.isArray(row.items) && row.items.length) return row.items;
  return parseItems(row.itemsJson);
}

function eventActionLabel(action: string) {
  switch (action) {
    case 'created':
      return 'Created';
    case 'updated':
      return 'Edited';
    case 'send_ok':
      return 'Sent';
    case 'send_failed':
      return 'Send failed';
    case 'deleted':
      return 'Deleted';
    case 'restored':
      return 'Restored';
    default:
      return action;
  }
}

function sanitizeText(value: unknown) {
  return String(value || '')
    .replace(/\uFFFD/g, '')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function ConsumablesPage() {
  const routerHistory = useHistory();
  const location = useLocation();
  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );
  const fromMessages = searchParams.get('from') === 'messages';
  const deliveryIdParam = Number(searchParams.get('deliveryId') || 0);
  const profileRaw = localStorage.getItem('profile');
  const profile = profileRaw ? JSON.parse(profileRaw) : null;
  const isAdmin = +profile?.type === userType.ADMIN;
  const isCustomer = +profile?.type === userType.CUSTOMER;

  const [tab, setTab] = useState<ConsumablesMainTab>('order');
  const [historyListTab, setHistoryListTab] = useState<'active' | 'deleted'>('active');
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<ConsumableRow[]>([]);
  /** Active (non-deleted) catalog for Order item picker — independent of Catalog tab/search. */
  const [orderCatalog, setOrderCatalog] = useState<ConsumableRow[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  /** Companies linked only via soft-deleted suppliers — hide from Order party Client companies. */
  const [excludedSupplierCompanyIds, setExcludedSupplierCompanyIds] = useState<number[]>([]);
  const [history, setHistory] = useState<DeliveryRow[]>([]);
  const [deletedCount, setDeletedCount] = useState(0);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [partySiteNames, setPartySiteNames] = useState<string[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [selectedPartyKey, setSelectedPartyKey] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [editing, setEditing] = useState<ConsumableRow | null>(null);
  const [catalogForm] = Form.useForm();
  const [categories, setCategories] = useState<string[]>(() => loadConsumableCategories());
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState('All categories');
  const [orderCategoryFilter, setOrderCategoryFilter] = useState('All categories');
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryAddOpen, setCategoryAddOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRow | null>(null);
  const [supplierForm] = Form.useForm();
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [contactOpen, setContactOpen] = useState(false);
  const [manageContactsOpen, setManageContactsOpen] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [companyCustomerOptions, setCompanyCustomerOptions] = useState<
    Array<{
      id: number;
      label: string;
      email: string;
      phone?: string;
      position?: string;
      landLine?: string;
      linked?: boolean;
    }>
  >([]);
  const [selectedCompanyCustomerIds, setSelectedCompanyCustomerIds] = useState<number[]>([]);
  const [contactForm] = Form.useForm();
  const [sendForm] = Form.useForm();
  const [lineItems, setLineItems] = useState<DeliveryItem[]>([]);
  const [catalogPick, setCatalogPick] = useState<number[]>([]);
  const [catalogPickKey, setCatalogPickKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [partyContacts, setPartyContacts] = useState<PartyContact[]>([]);
  const [catalogKeyword, setCatalogKeyword] = useState('');
  const [supplierKeyword, setSupplierKeyword] = useState('');
  const [historyKeyword, setHistoryKeyword] = useState('');
  const [historySelectedKeys, setHistorySelectedKeys] = useState<React.Key[]>([]);
  const [historyBulkBusy, setHistoryBulkBusy] = useState(false);
  const [catalogListTab, setCatalogListTab] = useState<'active' | 'deleted'>('active');
  const [catalogDeletedCount, setCatalogDeletedCount] = useState(0);
  const [catalogSelectedKeys, setCatalogSelectedKeys] = useState<React.Key[]>([]);
  const [catalogBulkBusy, setCatalogBulkBusy] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const isCatalogDeletedTab = catalogListTab === 'deleted';
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [viewDelivery, setViewDelivery] = useState<DeliveryRow | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmPreview, setConfirmPreview] = useState<ConfirmSendPreview | null>(null);
  const [emailForm] = Form.useForm();
  const [emailSettings, setEmailSettings] = useState<EmailSettings>({});
  const [emailSaving, setEmailSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);

  const loadOrderCatalog = useCallback(async () => {
    try {
      const res = await callAPIAsync(serviceType.COMMON, endPoint.CONSUMABLES, 'GET', {});
      if (res?.code === 1) {
        const rows: ConsumableRow[] = Array.isArray(res.data?.rows) ? res.data.rows : [];
        setOrderCatalog(rows.filter((row) => row.isActive !== false));
        setCategories((prev) => {
          const next = mergeCategoryList(
            DEFAULT_CONSUMABLE_CATEGORIES,
            prev,
            rows.map((row) => String(row.category || '')),
          );
          if (
            next.length === prev.length &&
            next.every((name, index) => name === prev[index])
          ) {
            return prev;
          }
          persistConsumableCategories(next);
          return next;
        });
      }
    } catch {
      /* keep previous order catalog */
    }
  }, []);

  const loadCatalog = useCallback(async (opts?: {
    keyword?: string;
    listTab?: 'active' | 'deleted';
  }) => {
    const keyword = opts?.keyword != null ? opts.keyword : catalogKeyword;
    const tabKey = opts?.listTab || catalogListTab;
    setCatalogLoading(true);
    try {
      const res = await callAPIAsync(serviceType.COMMON, endPoint.CONSUMABLES, 'GET', {
        ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
        ...(tabKey === 'deleted' ? { includeDeleted: '1' } : {}),
      });
      if (res?.code === 1) {
        const rows: ConsumableRow[] = Array.isArray(res.data?.rows) ? res.data.rows : [];
        setCatalog(rows);
        setCatalogDeletedCount(Number(res.data?.deletedCount || 0));
        // Keep Order picker in sync when viewing active catalog (full list, not search slice).
        if (tabKey === 'active' && !keyword.trim()) {
          setOrderCatalog(rows.filter((row) => row.isActive !== false));
        }
        setCategories((prev) => {
          const next = mergeCategoryList(
            DEFAULT_CONSUMABLE_CATEGORIES,
            prev,
            rows.map((row) => String(row.category || '')),
          );
          if (
            next.length === prev.length &&
            next.every((name, index) => name === prev[index])
          ) {
            return prev;
          }
          persistConsumableCategories(next);
          return next;
        });
      } else {
        setCatalog([]);
        message.error(res?.message || 'Could not load catalog');
      }
    } catch {
      setCatalog([]);
      message.error('Could not load catalog');
    } finally {
      setCatalogLoading(false);
    }
  }, [catalogKeyword, catalogListTab]);

  const loadSuppliers = useCallback(async (opts?: { keyword?: string }) => {
    const keyword = opts?.keyword != null ? opts.keyword : supplierKeyword;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/suppliers`,
      'GET',
      keyword.trim() ? { keyword: keyword.trim() } : {},
    );
    if (res?.code === 1) {
      const rows: SupplierRow[] = res.data?.rows || [];
      setSuppliers(rows);
      const excluded = Array.isArray(res.data?.excludedCompanyIds)
        ? (res.data.excludedCompanyIds as unknown[])
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0)
        : [];
      setExcludedSupplierCompanyIds(excluded);
      setCategories((prev) => {
        const next = mergeCategoryList(
          DEFAULT_CONSUMABLE_CATEGORIES,
          prev,
          rows.map((row) => String(row.category || '')),
        );
        if (
          next.length === prev.length &&
          next.every((name, index) => name === prev[index])
        ) {
          return prev;
        }
        persistConsumableCategories(next);
        return next;
      });
    }
  }, [supplierKeyword]);

  const companyLabel = (c: CompanyOption) =>
    String(c.companyName || c.name || '').trim() || `Company #${c.id}`;

  const loadCompanies = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.COMPANIES}/options`,
      'GET',
      {},
    );
    if (res?.code === 1 && Array.isArray(res.data)) {
      setCompanies(res.data);
    } else {
      setCompanies([]);
    }
  }, []);

  const companyOptions = useMemo(
    () =>
      companies
        .slice()
        .sort((a, b) => companyLabel(a).localeCompare(companyLabel(b)))
        .map((c) => ({ value: +c.id, label: companyLabel(c) })),
    [companies],
  );

  const loadHistory = useCallback(async (listTab?: 'active' | 'deleted', keywordOverride?: string) => {
    const tabKey = listTab || historyListTab;
    const keyword = keywordOverride != null ? keywordOverride : historyKeyword;
    setLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.CONSUMABLES}/deliveries/list`,
        'GET',
        {
          limit: 100,
          page: 1,
          ...(tabKey === 'deleted' ? { deleted: '1' } : {}),
          ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
        },
      );
      if (res?.code === 1) {
        setHistory(Array.isArray(res.data?.rows) ? res.data.rows : []);
        setDeletedCount(Number(res.data?.deletedCount || 0));
      } else {
        setHistory([]);
        message.error(res?.message || 'Could not load order history');
      }
      return res;
    } catch {
      setHistory([]);
      message.error('Could not load order history');
      return null;
    } finally {
      setLoading(false);
    }
  }, [historyListTab, historyKeyword]);

  const loadCustomers = useCallback(async () => {
    const res = await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', {
      type: userType.CUSTOMER,
      limit: 2000,
      page: 1,
      orderBy: 'fullName',
      orderValue: 'ASC',
    });
    if (res?.code !== 1) return;
    const rows = res.data?.rows || [];
    setCustomers(
      rows.map((u: any) => {
        const company = sanitizeText(
          u.customerInfo?.company?.name ||
            u.customerInfo?.companyName ||
            u.companyName ||
            '',
        );
        const name = sanitizeText(u.fullName || u.username || `Customer #${u.id}`);
        const companyId =
          u.customerInfo?.companyId != null
            ? +u.customerInfo.companyId
            : u.customerInfo?.company?.id != null
              ? +u.customerInfo.company.id
              : null;
        return {
          id: +u.id,
          label: name,
          email: String(u.email || u.customerInfo?.companyEmail || '').trim(),
          companyName: company,
          companyId: companyId && companyId > 0 ? companyId : null,
        };
      }),
    );
  }, []);

  const loadSites = useCallback(async () => {
    setSitesLoading(true);
    try {
      const res = await callAPIAsync(serviceType.COMMON, `${endPoint.JOB_SITES}/getSites`, 'GET');
      const list = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.rows)
          ? res.data.rows
          : [];
      setSites(
        list
          .map((s: any) => ({
            id: +s.id,
            name: sanitizeText(s.name || s.siteName || s.addressName || ''),
            customerIds: Array.isArray(s.customerIds)
              ? s.customerIds.map((id: unknown) => +id).filter((id: number) => id > 0)
              : [],
            companyIds: Array.isArray(s.companyIds)
              ? s.companyIds.map((id: unknown) => +id).filter((id: number) => id > 0)
              : [],
          }))
          .filter((s: SiteOption) => s.id && s.name),
      );
    } catch {
      setSites([]);
    } finally {
      setSitesLoading(false);
    }
  }, []);

  const stripEmailTokens = (html: string) =>
    String(html || '')
      .replace(/\{\{\s*logo\s*\}\}/gi, '')
      .replace(/\{\{\s*itemsTable\s*\}\}/gi, '');

  const loadEmailSettings = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/email-settings`,
      'GET',
      {},
    );
    if (res?.code !== 1 || !res.data) return;
    const data = res.data as EmailSettings;
    setEmailSettings(data);
    emailForm.setFieldsValue({
      logoUrl: data.logoUrl || '',
      logoWidth: Math.min(400, Math.max(40, Number(data.logoWidth) || 140)),
      logoHeight: Math.min(400, Math.max(24, Number(data.logoHeight) || 72)),
      headingText: stripEmailTokens(data.headingText || '') || '<p>Consumables delivery</p>',
      introText: stripEmailTokens(data.introText || ''),
      closingText: stripEmailTokens(data.closingText || ''),
      signatureHtml: stripEmailTokens(data.signatureHtml || ''),
    });
  }, [emailForm]);

  useEffect(() => {
    if (isCustomer) {
      setTab('history');
      setLoading(true);
      loadHistory('active').finally(() => setLoading(false));
      return;
    }
    if (!isAdmin) return;
    setLoading(true);
    Promise.all([
      loadCatalog(),
      loadOrderCatalog(),
      loadSuppliers(),
      loadCompanies(),
      loadHistory(),
      loadCustomers(),
      loadSites(),
      loadEmailSettings(),
    ]).finally(() => setLoading(false));
  }, [
    isAdmin,
    isCustomer,
    loadCatalog,
    loadOrderCatalog,
    loadSuppliers,
    loadCompanies,
    loadHistory,
    loadCustomers,
    loadSites,
    loadEmailSettings,
  ]);

  // Open delivery from messages "Open delivery" deep-link.
  useEffect(() => {
    if (!Number.isFinite(deliveryIdParam) || deliveryIdParam <= 0) return;
    if (viewDelivery?.id === deliveryIdParam) return;
    let cancelled = false;
    void (async () => {
      setTab('history');
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.CONSUMABLES}/deliveries/${deliveryIdParam}`,
        'GET',
        {},
      );
      if (cancelled) return;
      if (res?.code === 1 && res.data) {
        setViewDelivery(res.data);
        return;
      }
      const match = history.find((row) => +row.id === +deliveryIdParam);
      if (match) setViewDelivery(match);
    })();
    return () => {
      cancelled = true;
    };
  }, [deliveryIdParam, viewDelivery?.id, history]);

  const goBackToMessages = () => routerHistory.push('/messages');

  const backToMessagesButton = fromMessages ? (
    <button
      type="button"
      onClick={goBackToMessages}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        alignSelf: 'flex-start',
        margin: '0 0 12px',
        padding: '8px 12px',
        border: '1px solid #d9e8d4',
        borderRadius: 8,
        background: '#e8f5e3',
        color: '#2f6b22',
        fontSize: 13,
        fontWeight: 600,
        lineHeight: 1.2,
        cursor: 'pointer',
      }}
    >
      <ArrowLeftOutlined style={{ fontSize: 12 }} />
      <span>Back to messages</span>
    </button>
  ) : null;

  const watchedPartyKey = Form.useWatch('partyKey', sendForm);
  const watchedSiteName = Form.useWatch('siteName', sendForm);
  const watchedEmailTo = Form.useWatch('emailTo', sendForm);
  const watchedEmailCc = Form.useWatch('emailCc', sendForm);
  const watchedSubject = Form.useWatch('subject', sendForm);
  const watchedNotes = Form.useWatch('notes', sendForm);

  const orderFormHasInput = useMemo(() => {
    const hasText = (value: unknown) => String(value ?? '').trim().length > 0;
    const hasList = (value: unknown) =>
      Array.isArray(value) ? value.some((item) => hasText(item)) : hasText(value);
    return (
      hasText(watchedPartyKey) ||
      hasText(watchedSiteName) ||
      hasList(watchedEmailTo) ||
      hasList(watchedEmailCc) ||
      hasText(watchedSubject) ||
      hasText(watchedNotes) ||
      lineItems.length > 0
    );
  }, [
    watchedPartyKey,
    watchedSiteName,
    watchedEmailTo,
    watchedEmailCc,
    watchedSubject,
    watchedNotes,
    lineItems.length,
  ]);

  useEffect(() => {
    setSelectedPartyKey(watchedPartyKey ? String(watchedPartyKey) : null);
  }, [watchedPartyKey]);

  const emailToSet = useMemo(() => {
    const list = Array.isArray(watchedEmailTo)
      ? watchedEmailTo
      : String(watchedEmailTo || '')
          .split(/[;,]+/)
          .map((e) => e.trim())
          .filter(Boolean);
    return new Set(list.map((e) => String(e).trim().toLowerCase()).filter(Boolean));
  }, [watchedEmailTo]);

  // Keep CC free of anyone already in To (avoids duplicate delivery).
  useEffect(() => {
    if (!emailToSet.size) return;
    const raw = watchedEmailCc;
    const list = Array.isArray(raw)
      ? raw.map((e) => String(e || '').trim()).filter(Boolean)
      : String(raw || '')
          .split(/[;,]+/)
          .map((e) => e.trim())
          .filter(Boolean);
    const next = list.filter((e) => !emailToSet.has(e.toLowerCase()));
    if (next.length !== list.length) {
      sendForm.setFieldsValue({ emailCc: next });
    }
  }, [emailToSet, watchedEmailCc, sendForm]);

  const activeSuppliers = useMemo(
    () => suppliers.filter((row) => row.isActive !== false),
    [suppliers],
  );

  const partyCompanyId = useMemo(() => {
    const key = selectedPartyKey || '';
    if (key.startsWith('company:')) return +key.slice('company:'.length) || null;
    if (key.startsWith('supplier:')) {
      const id = +key.slice('supplier:'.length);
      const supplier = activeSuppliers.find((s) => s.id === id);
      return supplier?.companyId ? +supplier.companyId : null;
    }
    return null;
  }, [selectedPartyKey, activeSuppliers]);

  const partyCompanyName = useMemo(() => {
    if (partyCompanyId) {
      const match = companies.find((c) => +c.id === +partyCompanyId);
      if (match) return companyLabel(match);
    }
    const key = selectedPartyKey || '';
    if (key.startsWith('supplier:')) {
      const id = +key.slice('supplier:'.length);
      const supplier = activeSuppliers.find((s) => s.id === id);
      return String(supplier?.name || '').trim();
    }
    return '';
  }, [partyCompanyId, companies, selectedPartyKey, activeSuppliers]);

  const normalizeSiteName = (raw: unknown) => {
    const name = sanitizeText(raw);
    if (!name || name === '-' || name.toLowerCase() === 'n/a') return '';
    return name;
  };

  const loadPartySites = useCallback(
    async (opts?: { companyId?: number | null; companyName?: string }) => {
      const companyId = Number(opts?.companyId) || 0;
      const companyName = String(opts?.companyName || '').trim();
      if (!companyId && !companyName) {
        setPartySiteNames([]);
        return;
      }
      try {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/site-options`,
          'GET',
          {
            ...(companyId > 0 ? { companyId } : {}),
            ...(companyName ? { companyName, customer: companyName } : {}),
          },
        );
        const rows: unknown[] = Array.isArray(res?.data) ? res.data : [];
        setPartySiteNames(rows.map((row) => normalizeSiteName(row)).filter(Boolean));
      } catch {
        setPartySiteNames([]);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isAdmin) return;
    void loadPartySites({
      companyId: partyCompanyId,
      companyName: partyCompanyName,
    });
  }, [isAdmin, partyCompanyId, partyCompanyName, loadPartySites]);

  const siteOptions = useMemo(() => {
    const currentSite = normalizeSiteName(watchedSiteName);
    const partyCustomerIds = new Set(
      customers
        .filter((c) => partyCompanyId && c.companyId === partyCompanyId)
        .map((c) => c.id),
    );

    // Company match first when available; otherwise full job-site list.
    // Never replace the list with a sparse party-only result (that broke Edit order).
    let companyMatched: SiteOption[] = [];
    if (partyCompanyId) {
      companyMatched = sites.filter(
        (s) =>
          s.companyIds.includes(partyCompanyId) ||
          s.customerIds.some((id) => partyCustomerIds.has(id)),
      );
    }
    const baseRows = companyMatched.length ? companyMatched : sites;

    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];
    const pushName = (raw: string, front = false) => {
      const label = normalizeSiteName(raw);
      if (!label) return;
      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      if (front) options.unshift({ value: label, label });
      else options.push({ value: label, label });
    };

    for (const name of partySiteNames) pushName(name);
    for (const row of baseRows) pushName(row.name);
    // If company filter was too narrow, still append remaining job sites.
    if (companyMatched.length) {
      for (const row of sites) pushName(row.name);
    }
    if (currentSite) pushName(currentSite, true);
    return options;
  }, [sites, partySiteNames, watchedSiteName, customers, partyCompanyId]);

  const supplierCompanyIds = useMemo(() => {
    const ids = new Set<number>();
    activeSuppliers.forEach((s) => {
      if (s.companyId && +s.companyId > 0) ids.add(+s.companyId);
    });
    return ids;
  }, [activeSuppliers]);

  const partyOptions = useMemo(() => {
    const excludedCompanies = new Set<number>([
      ...supplierCompanyIds,
      ...excludedSupplierCompanyIds,
    ]);
    const supplierOpts = activeSuppliers.map((row) => ({
      value: `supplier:${row.id}`,
      label: row.name,
    }));
    const clientOpts = companies
      .filter((c) => !excludedCompanies.has(+c.id))
      .map((c) => ({
        value: `company:${c.id}`,
        label: companyLabel(c),
      }));
    const groups: Array<{ label: string; options: Array<{ value: string; label: string }> }> = [];
    if (supplierOpts.length) groups.push({ label: 'Suppliers', options: supplierOpts });
    if (clientOpts.length) groups.push({ label: 'Client companies', options: clientOpts });
    return groups;
  }, [activeSuppliers, companies, supplierCompanyIds, excludedSupplierCompanyIds]);

  const loadPartyContacts = useCallback(async (partyKey?: string | null) => {
    const key = partyKey != null ? partyKey : selectedPartyKey;
    if (!key) {
      setPartyContacts([]);
      return;
    }
    const contacts: PartyContact[] = [];
    const pushContact = (
      email: string,
      label: string,
      userId: number | null,
      canDelete: boolean,
    ) => {
      const e = String(email || '').trim();
      if (!e || contacts.some((o) => o.email.toLowerCase() === e.toLowerCase())) return;
      contacts.push({ email: e, label, userId, canDelete: canDelete && !!userId });
    };

    const params: Record<string, string | number> = {};
    if (key.startsWith('supplier:')) {
      const id = +key.slice('supplier:'.length);
      const supplier = activeSuppliers.find((s) => s.id === id);
      if (supplier?.email) pushContact(supplier.email, supplier.name, null, false);
      params.supplierId = id;
    } else if (key.startsWith('company:')) {
      params.companyId = +key.slice('company:'.length);
    }

    if (params.companyId || params.supplierId) {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.CONSUMABLES}/contacts`,
        'GET',
        params,
      );
      if (res?.code === 1) {
        (res.data?.rows || []).forEach((row: any) => {
          pushContact(row.email, row.label || row.email, +row.id, true);
        });
      }
    }
    setPartyContacts(contacts);
  }, [selectedPartyKey, activeSuppliers]);

  useEffect(() => {
    void loadPartyContacts(selectedPartyKey);
  }, [selectedPartyKey, loadPartyContacts]);

  const removeContactFromForm = (email: string) => {
    const drop = (field: 'emailTo' | 'emailCc') => {
      const raw = sendForm.getFieldValue(field);
      const list = Array.isArray(raw)
        ? raw.map((e) => String(e || '').trim()).filter(Boolean)
        : String(raw || '')
            .split(/[;,]+/)
            .map((e) => e.trim())
            .filter(Boolean);
      sendForm.setFieldsValue({
        [field]: list.filter((e) => e.toLowerCase() !== email.toLowerCase()),
      });
    };
    drop('emailTo');
    drop('emailCc');
  };

  const deleteContactPerson = async (userId: number, email: string, name: string) => {
    const key = selectedPartyKey || '';
    const params: Record<string, string | number> = {};
    if (key.startsWith('supplier:')) params.supplierId = +key.slice('supplier:'.length);
    else if (key.startsWith('company:')) params.companyId = +key.slice('company:'.length);
    else if (partyCompanyId) params.companyId = partyCompanyId;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/contacts/${userId}`,
      'DELETE',
      params,
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not remove contact');
      return;
    }
    message.success(res?.message || `${name || email} removed from contacts`);
    removeContactFromForm(email);
    await Promise.all([loadCustomers(), loadPartyContacts()]);
  };

  const emailContactOptions = useMemo(
    () =>
      partyContacts.map((c) => ({
        value: c.email,
        label: c.canDelete ? `${c.label} <${c.email}>` : `${c.label} <${c.email}> (company)`,
      })),
    [partyContacts],
  );

  const emailCcOptions = useMemo(
    () => emailContactOptions.filter((o) => !emailToSet.has(String(o.value).toLowerCase())),
    [emailContactOptions, emailToSet],
  );

  const openCatalogModal = (row?: ConsumableRow) => {
    setEditing(row || null);
    catalogForm.setFieldsValue(
      row
        ? {
            name: row.name,
            category: row.category || undefined,
            stockCode: row.stockCode || '',
            unit: row.unit,
            description: row.description || '',
            isActive: row.isActive !== false,
          }
        : {
            name: '',
            category: DEFAULT_CONSUMABLE_CATEGORIES[0],
            stockCode: '',
            unit: 'each',
            description: '',
            isActive: true,
          },
    );
    setCatalogOpen(true);
  };

  const openSupplierModal = (row?: SupplierRow) => {
    setEditingSupplier(row || null);
    let companyId = row?.companyId ? +row.companyId : undefined;
    if (!companyId && row?.name) {
      const match = companies.find(
        (c) => companyLabel(c).toLowerCase() === String(row.name).trim().toLowerCase(),
      );
      if (match) companyId = +match.id;
    }
    supplierForm.setFieldsValue(
      row
        ? {
            name: row.name,
            companyId: companyId || undefined,
            category: row.category || undefined,
            contactName: row.contactName || '',
            email: row.email || '',
            phone: row.phone || '',
            address: row.address || '',
            website: row.website || '',
            notes: row.notes || '',
            isActive: row.isActive !== false,
          }
        : {
            name: '',
            companyId: undefined,
            category: undefined,
            contactName: '',
            email: '',
            phone: '',
            address: '',
            website: '',
            notes: '',
            isActive: true,
          },
    );
    setSupplierOpen(true);
  };

  const saveEmailSettings = async () => {
    const values = await emailForm.validateFields();
    setEmailSaving(true);
    const headingText =
      stripEmailTokens(values.headingText || '') || '<p>Consumables delivery</p>';
    const introText = stripEmailTokens(values.introText || '');
    const closingText = stripEmailTokens(values.closingText || '');
    const signatureHtml = stripEmailTokens(values.signatureHtml || '');
    const payload: EmailSettings = {
      logoUrl: values.logoUrl || '',
      logoWidth: Math.min(400, Math.max(40, Number(values.logoWidth) || 140)),
      logoHeight: Math.min(400, Math.max(24, Number(values.logoHeight) || 72)),
      headingText,
      introText,
      closingText,
      signatureHtml,
      // Keep send path using one body with tokens for items + logo.
      bodyHtml: `${introText}<p>{{itemsTable}}</p>${closingText}<p>{{logo}}</p>${signatureHtml}`,
    };
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/email-settings`,
      'PATCH',
      payload,
    );
    setEmailSaving(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save email template');
      return;
    }
    setEmailSettings(res.data || payload);
    message.success(res?.message || 'Email template saved');
  };

  const persistEmailLogo = async (logoUrl: string | null) => {
    const values = emailForm.getFieldsValue();
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/email-settings`,
      'PATCH',
      {
        ...values,
        logoUrl: logoUrl || '',
      },
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not update logo');
      return false;
    }
    emailForm.setFieldsValue({ logoUrl: logoUrl || '' });
    setEmailSettings(res.data || { ...values, logoUrl: logoUrl || '' });
    return true;
  };

  const uploadEmailLogo = async (file: File) => {
    setLogoUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file, file.name || 'consumables-logo.png');
      const res: any = await callAPIUploadAsync(
        serviceType.COMMON,
        endPoint.UPLOAD_FILE,
        'POST',
        formData,
      );
      const url =
        typeof res?.data === 'string'
          ? res.data
          : res?.data?.url || res?.data?.Location || res?.data?.fileUrl || null;
      if (res?.code !== 1 || !url) {
        message.error(res?.message || 'Logo upload failed');
        return;
      }
      const ok = await persistEmailLogo(String(url));
      if (ok) message.success('Logo added');
    } finally {
      setLogoUploading(false);
    }
  };

  const removeEmailLogo = async () => {
    setLogoUploading(true);
    try {
      const ok = await persistEmailLogo('');
      if (ok) message.success('Logo removed');
    } finally {
      setLogoUploading(false);
    }
  };

  const logoUploadRequest = async ({
    file,
    onSuccess,
    onError,
  }: {
    file: string | Blob | File;
    onSuccess?: (body: unknown, xhr: XMLHttpRequest) => void;
    onError?: (error: Error) => void;
  }) => {
    try {
      await uploadEmailLogo(file as File);
      onSuccess?.({}, new XMLHttpRequest());
    } catch (e) {
      onError?.(e as Error);
    }
  };

  const saveCatalog = async () => {
    const values = await catalogForm.validateFields();
    const payload = {
      name: values.name,
      category: values.category || '',
      stockCode: values.stockCode || '',
      unit: values.unit || 'each',
      description: values.description || '',
      isActive: values.isActive !== false,
    };
    const res = editing
      ? await callAPIAsync(serviceType.COMMON, `${endPoint.CONSUMABLES}/${editing.id}`, 'PATCH', payload)
      : await callAPIAsync(serviceType.COMMON, endPoint.CONSUMABLES, 'POST', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save consumable');
      return;
    }
    message.success(editing ? 'Consumable updated' : 'Consumable created');
    setCatalogOpen(false);
    void loadCatalog();
    void loadOrderCatalog();
  };

  const removeCatalog = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.CONSUMABLES}/${id}`, 'DELETE');
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not delete');
      return false;
    }
    if (!opts?.silent) {
      message.success(res?.message || 'Moved to Deleted');
      clearCatalogSelection();
      await loadCatalog({ listTab: 'active' });
      void loadOrderCatalog();
    }
    return true;
  };

  const permanentDeleteCatalog = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/${id}`,
      'DELETE',
      { permanent: '1' },
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not permanently delete');
      return false;
    }
    if (!opts?.silent) {
      message.success(res?.message || 'Consumable permanently deleted');
      clearCatalogSelection();
      await loadCatalog({ listTab: 'deleted' });
    }
    return true;
  };

  const quickAddSupplier = async (rawName: string): Promise<string | null> => {
    const name = String(rawName || '').trim();
    if (!name) {
      message.warning('Enter a supplier name first');
      return null;
    }
    const existing = activeSuppliers.find(
      (row) => String(row.name || '').trim().toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      message.info(`Supplier already listed: ${existing.name}`);
      return `supplier:${existing.id}`;
    }
    // Only link to a directory company when the name matches an existing client company.
    const matched = companies.find(
      (c) => companyLabel(c).toLowerCase() === name.toLowerCase(),
    );
    const payload = {
      companyId: matched ? +matched.id : null,
      name: matched ? companyLabel(matched) : name,
      category: null,
      contactName: '',
      email: '',
      phone: '',
      address: '',
      website: '',
      notes: '',
      isActive: true,
    };
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/suppliers`,
      'POST',
      payload,
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not add supplier');
      return null;
    }
    const newId = Number(res?.data?.id);
    message.success(`Supplier added: ${payload.name}`);
    await loadSuppliers();
    if (Number.isFinite(newId) && newId > 0) {
      return `supplier:${newId}`;
    }
    const refreshed = (await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/suppliers`,
      'GET',
      { keyword: payload.name, limit: 20 },
    )) as any;
    const rows: SupplierRow[] = refreshed?.data?.rows || [];
    const found = rows.find(
      (row) => String(row.name || '').trim().toLowerCase() === payload.name.toLowerCase(),
    );
    return found ? `supplier:${found.id}` : null;
  };

  const applyPartyKeyChange = (nextKey?: string) => {
    const key = nextKey ? String(nextKey) : null;
    setSelectedPartyKey(key);
    setManageContactsOpen(false);
    sendForm.setFieldsValue({
      partyKey: key || undefined,
      emailTo: [],
      emailCc: [],
      siteName: undefined,
    });
    setPartySiteNames([]);
    const label = partyLabelFromKey(key);
    if (label && label !== '-') {
      const currentSubject = String(sendForm.getFieldValue('subject') || '').trim();
      if (!currentSubject || currentSubject.startsWith('Consumables order - ')) {
        sendForm.setFieldsValue({
          subject: `Consumables order - ${label}`,
        });
      }
    }
  };

  const saveSupplier = async () => {
    const values = await supplierForm.validateFields();
    const name = String(values.name || '').trim();
    if (!name) {
      message.error('Company name is required');
      return;
    }
    // Only link to a directory company when the name matches an existing client company.
    // New supplier names stay in Supplies only — they are not added to /companies.
    const matched = companies.find(
      (c) => companyLabel(c).toLowerCase() === name.toLowerCase(),
    );
    const companyId = matched ? +matched.id : null;
    const payload = {
      companyId,
      name: matched ? companyLabel(matched) : name,
      category: String(values.category || '').trim() || null,
      contactName: values.contactName || '',
      email: values.email || '',
      phone: values.phone || '',
      address: values.address || '',
      website: values.website || '',
      notes: values.notes || '',
      isActive: values.isActive !== false,
    };
    const res = editingSupplier
      ? await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.CONSUMABLES}/suppliers/${editingSupplier.id}`,
          'PATCH',
          payload,
        )
      : await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.CONSUMABLES}/suppliers`,
          'POST',
          payload,
        );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save supplier');
      return;
    }
    message.success(editingSupplier ? 'Supplier updated' : 'Supplier added');
    setSupplierOpen(false);
    loadSuppliers();
  };

  const removeSupplier = async (id: number) => {
    const removed = suppliers.find((row) => Number(row.id) === Number(id));
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/suppliers/${id}`,
      'DELETE',
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete');
      return;
    }
    message.success('Supplier removed');
    const companyId = Number(removed?.companyId);
    if (Number.isFinite(companyId) && companyId > 0) {
      setExcludedSupplierCompanyIds((prev) =>
        prev.includes(companyId) ? prev : [...prev, companyId],
      );
      if (selectedPartyKey === `company:${companyId}` || selectedPartyKey === `supplier:${id}`) {
        setSelectedPartyKey(null);
        sendForm.setFieldsValue({ partyKey: undefined });
      }
    }
    loadSuppliers();
  };

  const lineConsumableIds = useMemo(
    () =>
      lineItems
        .map((row) => Number(row.consumableId))
        .filter((id) => Number.isFinite(id) && id > 0),
    [lineItems],
  );

  const addLinesFromCatalog = (consumableIds: number[]) => {
    const ids = consumableIds
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length) return;
    setLineItems((current) => {
      let next = [...current];
      for (const id of ids) {
        if (next.some((row) => Number(row.consumableId) === id)) continue;
        const item =
          orderCatalog.find((row) => Number(row.id) === id) ||
          catalog.find((row) => Number(row.id) === id);
        if (!item) continue;
        next = [
          ...next,
          {
            consumableId: id,
            name: item.name,
            category: item.category || null,
            stockCode: item.stockCode || null,
            unit: item.unit,
            quantity: 1,
          },
        ];
      }
      return next;
    });
  };

  const removeLinesFromCatalog = (consumableIds: number[]) => {
    const remove = new Set(
      consumableIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0),
    );
    if (!remove.size) return;
    setLineItems((current) =>
      current.filter((row) => !remove.has(Number(row.consumableId))),
    );
  };

  const clearOrderForm = () => {
    sendForm.resetFields();
    setLineItems([]);
    setEditingOrderId(null);
    setSendError(null);
    setSelectedPartyKey(null);
    setConfirmOpen(false);
    setConfirmPreview(null);
    setOrderCategoryFilter('All categories');
    setCatalogPick([]);
    setCatalogPickKey((k) => k + 1);
  };

  const parsePartyKey = (key: string | null | undefined) => {
    const raw = String(key || '');
    if (raw.startsWith('supplier:')) {
      return { supplierId: +raw.slice('supplier:'.length), companyId: null as number | null };
    }
    if (raw.startsWith('company:')) {
      return { supplierId: null as number | null, companyId: +raw.slice('company:'.length) };
    }
    return { supplierId: null as number | null, companyId: null as number | null };
  };

  const partyLabelFromKey = (key: string | null | undefined) => {
    const { supplierId, companyId } = parsePartyKey(key);
    if (supplierId) {
      return activeSuppliers.find((s) => s.id === supplierId)?.name || `Supplier #${supplierId}`;
    }
    if (companyId) {
      const c = companies.find((row) => +row.id === companyId);
      return c ? companyLabel(c) : `Company #${companyId}`;
    }
    return '-';
  };

  const resolvePartyCompany = (key: string | null | undefined) => {
    const { supplierId, companyId } = parsePartyKey(key);
    if (companyId) {
      const c = companies.find((row) => +row.id === companyId);
      return {
        companyId,
        companyName: c ? companyLabel(c) : partyLabelFromKey(key),
      };
    }
    if (supplierId) {
      const supplier = activeSuppliers.find((s) => s.id === supplierId);
      if (supplier?.companyId) {
        const c = companies.find((row) => +row.id === +supplier.companyId!);
        return {
          companyId: +supplier.companyId,
          companyName: c ? companyLabel(c) : supplier.name,
        };
      }
      const byName = companies.find(
        (c) =>
          companyLabel(c).toLowerCase() === String(supplier?.name || '').trim().toLowerCase(),
      );
      if (byName) {
        return { companyId: +byName.id, companyName: companyLabel(byName) };
      }
      return {
        companyId: null as number | null,
        companyName: supplier?.name || '',
      };
    }
    return { companyId: null as number | null, companyName: '' };
  };

  const loadCompanyCustomerPicker = async (partyKey?: string | null) => {
    const key = partyKey != null ? partyKey : selectedPartyKey;
    const party = resolvePartyCompany(key);
    if (!party.companyId) {
      setCompanyCustomerOptions([]);
      return;
    }
    const params: Record<string, string | number> = {
      companyId: party.companyId,
      picker: '1',
    };
    if (key?.startsWith('supplier:')) params.supplierId = +key.slice('supplier:'.length);
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/contacts`,
      'GET',
      params,
    );
    if (res?.code !== 1) {
      setCompanyCustomerOptions([]);
      return;
    }
    setCompanyCustomerOptions(
      (res.data?.rows || []).map((row: any) => ({
        id: +row.id,
        label: String(row.label || row.email || '').trim(),
        email: String(row.email || '').trim(),
        phone: String(row.phone || '').trim(),
        position: String(row.position || '').trim(),
        landLine: String(row.landLine || '').trim(),
        linked: !!row.linked,
      })),
    );
  };

  const openAddContact = () => {
    if (!selectedPartyKey) {
      message.warning('Select a supplier or client company first');
      return;
    }
    const party = resolvePartyCompany(selectedPartyKey);
    if (!party.companyId) {
      message.warning(
        'Link this supplier to a directory company (matching name on Suppliers) before adding contacts',
      );
      return;
    }
    contactForm.setFieldsValue({
      fullName: '',
      email: '',
      phone: '',
      position: '',
      landLine: '',
      comments: '',
    });
    setSelectedCompanyCustomerIds([]);
    void loadCompanyCustomerPicker(selectedPartyKey);
    setContactOpen(true);
  };

  const attachEmailToOrder = (email: string) => {
    const raw = sendForm.getFieldValue('emailTo');
    const current = Array.isArray(raw)
      ? raw.map((e) => String(e || '').trim()).filter(Boolean)
      : String(raw || '')
          .split(/[;,]+/)
          .map((e) => e.trim())
          .filter(Boolean);
    const key = email.toLowerCase();
    const nextTo = current.some((e) => e.toLowerCase() === key)
      ? current
      : [...current, email];
    const rawCc = sendForm.getFieldValue('emailCc');
    const nextCc = (
      Array.isArray(rawCc)
        ? rawCc.map((e) => String(e || '').trim()).filter(Boolean)
        : String(rawCc || '')
            .split(/[;,]+/)
            .map((e) => e.trim())
            .filter(Boolean)
    ).filter((e) => e.toLowerCase() !== key);
    sendForm.setFieldsValue({ emailTo: nextTo, emailCc: nextCc });
  };

  const linkExistingContact = async (
    party: { companyId: number; companyName: string },
    person: { email: string; label?: string; phone?: string; position?: string },
  ) => {
    const key = selectedPartyKey || '';
    const linkBody: Record<string, string | number> = {
      companyId: party.companyId,
      email: person.email,
      fullName: person.label || '',
      phone: person.phone || '',
      position: person.position || '',
    };
    if (key.startsWith('supplier:')) linkBody.supplierId = +key.slice('supplier:'.length);
    return callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/contacts`,
      'POST',
      linkBody,
    );
  };

  const saveNewContact = async () => {
    const party = resolvePartyCompany(selectedPartyKey);
    if (!party.companyId) {
      message.error('Cannot add contact without a linked directory company');
      return;
    }

    setContactSaving(true);
    try {
      if (selectedCompanyCustomerIds.length) {
        const picked = companyCustomerOptions.filter((c) =>
          selectedCompanyCustomerIds.includes(c.id),
        );
        if (!picked.length) {
          message.warning('Select at least one customer');
          return;
        }
        let ok = 0;
        for (const person of picked) {
          const res = await linkExistingContact(party as { companyId: number; companyName: string }, {
            email: person.email,
            label: person.label,
            phone: person.phone,
            position: person.position,
          });
          if (res?.code === 1) {
            ok += 1;
            attachEmailToOrder(person.email);
          }
        }
        if (!ok) {
          message.error('Could not add selected customers');
          return;
        }
        message.success(
          ok === 1 ? 'Contact added' : `${ok} contacts added`,
        );
        setContactOpen(false);
        setSelectedCompanyCustomerIds([]);
        await Promise.all([loadCustomers(), loadPartyContacts()]);
        return;
      }

      const values = await contactForm.validateFields();
      const email = String(values.email || '').trim().toLowerCase();
      const fullName = String(values.fullName || '').trim();
      const phone = String(values.phone || '').trim();
      const position = String(values.position || '').trim();
      const landLine = String(values.landLine || '').trim();
      const comments = String(values.comments || '').trim();

      const linked = await linkExistingContact(party as { companyId: number; companyName: string }, {
        email,
        label: fullName,
        phone: phone || landLine,
        position,
      });
      if (linked?.code === 1) {
        message.success(linked?.message || 'Contact added');
        setContactOpen(false);
        await Promise.all([loadCustomers(), loadPartyContacts()]);
        attachEmailToOrder(email);
        return;
      }

      const parts = fullName.split(/\s+/).filter(Boolean);
      const firstName = parts[0] || fullName;
      const lastName = parts.slice(1).join(' ') || '';
      const password = `Tmp${Math.random().toString(36).slice(2, 10)}!A1`;
      const res = await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'POST', {
        type: userType.CUSTOMER,
        email,
        username: email,
        password,
        firstName,
        lastName,
        fullName,
        phone,
        position,
        landLine,
        description: comments,
        companyId: party.companyId,
        companyName: party.companyName || undefined,
        companyEmail: email,
        companyPhone: phone || landLine || '',
        allowDelete: 1,
      });
      if (res?.code === 1) {
        message.success('Contact person added');
        setContactOpen(false);
        await Promise.all([loadCustomers(), loadPartyContacts()]);
        attachEmailToOrder(email);
        return;
      }
      if (res?.code === 6) {
        const again = await linkExistingContact(party as { companyId: number; companyName: string }, {
          email,
          label: fullName,
          phone: phone || landLine,
          position,
        });
        if (again?.code === 1) {
          message.success(again?.message || 'Contact added back');
          setContactOpen(false);
          await Promise.all([loadCustomers(), loadPartyContacts()]);
          attachEmailToOrder(email);
          return;
        }
        message.error(again?.message || res?.message || 'Could not add contact person');
        return;
      }
      message.error(res?.message || linked?.message || 'Could not add contact person');
    } finally {
      setContactSaving(false);
    }
  };

  const startEditOrder = (row: DeliveryRow, opts?: { failedRetry?: boolean }) => {
    setEditingOrderId(row.id);
    setViewDelivery(null);
    setLineItems(deliveryItems(row));
    setOrderCategoryFilter('All categories');
    setCatalogPick([]);
    setCatalogPickKey((k) => k + 1);
    void loadOrderCatalog();
    let partyKey: string | undefined;
    if (row.supplierId) partyKey = `supplier:${row.supplierId}`;
    else if (row.companyId) partyKey = `company:${row.companyId}`;
    else {
      const byName = suppliers.find(
        (s) =>
          s.name.trim().toLowerCase() ===
          String(row.companyName || row.customerName || '')
            .trim()
            .toLowerCase(),
      );
      if (byName) partyKey = `supplier:${byName.id}`;
      else {
        const company = companies.find(
          (c) =>
            companyLabel(c).toLowerCase() ===
            String(row.companyName || row.customerName || '')
              .trim()
              .toLowerCase(),
        );
        if (company) partyKey = `company:${company.id}`;
      }
    }
    setSelectedPartyKey(partyKey || null);
    setSendError(
      opts?.failedRetry || row.emailStatus === 'failed'
        ? row.emailError || 'Previous email send failed. Fix the address and send again.'
        : null,
    );
    const emails = String(row.emailedTo || '')
      .split(/[;,]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const ccEmails = String(row.emailedCc || '')
      .split(/[;,]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const siteName = normalizeSiteName(row.siteName) || undefined;
    sendForm.setFieldsValue({
      partyKey,
      siteName,
      emailTo: emails,
      emailCc: ccEmails,
      subject: row.subject || '',
      notes: row.notes || '',
    });
    setTab('order');
    // Ensure job sites are loaded when opening Edit (not just on first page mount).
    void loadSites();
    void loadPartySites({
      companyId: partyKey?.startsWith('company:')
        ? +partyKey.slice('company:'.length) || null
        : partyKey?.startsWith('supplier:')
          ? activeSuppliers.find((s) => s.id === +partyKey.slice('supplier:'.length))?.companyId ||
            null
          : null,
      companyName: partyKey ? partyLabelFromKey(partyKey) : '',
    });
    if (opts?.failedRetry || row.emailStatus === 'failed') {
      message.warning('Fix the email if needed, then send again');
    } else {
      message.info('Edit the order, then Update and email to resend');
    }
  };

  const openViewDelivery = async (row: DeliveryRow) => {
    setViewDelivery(row);
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/deliveries/${row.id}`,
      'GET',
      {},
    );
    if (res?.code === 1 && res.data) setViewDelivery(res.data);
  };

  const softDeleteDelivery = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/deliveries/${id}`,
      'DELETE',
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not delete order');
      return false;
    }
    if (!opts?.silent) {
      message.success(res?.message || 'Order moved to Deleted');
      if (viewDelivery?.id === id) setViewDelivery(null);
      clearHistorySelection();
      await loadHistory('active');
    } else if (viewDelivery?.id === id) {
      setViewDelivery(null);
    }
    return true;
  };

  const permanentDeleteDelivery = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/deliveries/${id}`,
      'DELETE',
      { permanent: '1' },
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not permanently delete order');
      return false;
    }
    if (!opts?.silent) {
      message.success(res?.message || 'Order permanently deleted');
      if (viewDelivery?.id === id) setViewDelivery(null);
      clearHistorySelection();
      await loadHistory('deleted');
    } else if (viewDelivery?.id === id) {
      setViewDelivery(null);
    }
    return true;
  };

  const restoreDelivery = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/deliveries/${id}/restore`,
      'POST',
      {},
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not restore order');
      return false;
    }
    if (!opts?.silent) {
      message.success(res?.message || 'Order restored to Orders');
      if (viewDelivery?.id === id) setViewDelivery(null);
      clearHistorySelection();
      // Stay on Deleted tab (same as New Reports) and refresh list + count.
      await loadHistory('deleted');
    } else if (viewDelivery?.id === id) {
      setViewDelivery(null);
    }
    return true;
  };

  const selectedHistoryIds = useMemo(
    () =>
      historySelectedKeys
        .map((key) => Number(key))
        .filter((id) => Number.isFinite(id) && id > 0),
    [historySelectedKeys],
  );

  const clearHistorySelection = () => setHistorySelectedKeys([]);

  const bulkSoftDeleteHistory = async () => {
    if (!selectedHistoryIds.length) return;
    setHistoryBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedHistoryIds) {
        if (await softDeleteDelivery(id, { silent: true })) okCount += 1;
      }
      clearHistorySelection();
      await loadHistory('active');
      message.success(
        okCount === 1 ? 'Order moved to Deleted' : `${okCount} orders moved to Deleted`,
      );
    } finally {
      setHistoryBulkBusy(false);
    }
  };

  const bulkRestoreHistory = async () => {
    if (!selectedHistoryIds.length) return;
    setHistoryBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedHistoryIds) {
        if (await restoreDelivery(id, { silent: true })) okCount += 1;
      }
      clearHistorySelection();
      await loadHistory('deleted');
      message.success(
        okCount === 1 ? 'Order restored to Orders' : `${okCount} orders restored to Orders`,
      );
    } finally {
      setHistoryBulkBusy(false);
    }
  };

  const bulkPermanentDeleteHistory = async () => {
    if (!selectedHistoryIds.length) return;
    setHistoryBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedHistoryIds) {
        if (await permanentDeleteDelivery(id, { silent: true })) okCount += 1;
      }
      clearHistorySelection();
      await loadHistory('deleted');
      message.success(
        okCount === 1
          ? 'Order permanently deleted'
          : `${okCount} orders permanently deleted`,
      );
    } finally {
      setHistoryBulkBusy(false);
    }
  };

  const deleteAllHistoryOnPage = () => {
    if (!history.length || historyListTab !== 'deleted') return;
    const ids = history.map((row) => row.id).filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length) return;
    Modal.confirm({
      title: `Permanently delete all ${ids.length} order${ids.length === 1 ? '' : 's'} on this page?`,
      content: 'This cannot be undone.',
      okText: 'Delete all on page',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        setHistoryBulkBusy(true);
        try {
          let okCount = 0;
          for (const id of ids) {
            if (await permanentDeleteDelivery(id, { silent: true })) okCount += 1;
          }
          clearHistorySelection();
          await loadHistory('deleted');
          message.success(
            okCount === 1
              ? 'Order permanently deleted'
              : `${okCount} orders permanently deleted`,
          );
        } finally {
          setHistoryBulkBusy(false);
        }
      },
    });
  };

  const historyRowSelection = {
    selectedRowKeys: historySelectedKeys,
    onChange: (keys: React.Key[]) => setHistorySelectedKeys(keys),
    preserveSelectedRowKeys: false,
    selections: [Table.SELECTION_ALL, Table.SELECTION_INVERT, Table.SELECTION_NONE],
    getCheckboxProps: (record: DeliveryRow) => ({
      disabled: !record?.id,
    }),
  };

  const historyBulkBar = (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 10,
      }}
    >
      <span style={{ color: '#65756d', fontSize: 13 }}>
        {selectedHistoryIds.length
          ? `${selectedHistoryIds.length} selected`
          : '0 selected · choose rows for bulk actions'}
      </span>
      <Space wrap>
        {historyListTab === 'deleted' ? (
          <>
            <Popconfirm
              title={`Restore ${selectedHistoryIds.length} selected order${selectedHistoryIds.length === 1 ? '' : 's'} to Orders?`}
              okText="Restore"
              cancelText="Cancel"
              disabled={!selectedHistoryIds.length || historyBulkBusy}
              onConfirm={() => void bulkRestoreHistory()}
            >
              <Button
                icon={<UndoOutlined />}
                disabled={!selectedHistoryIds.length || historyBulkBusy}
                loading={historyBulkBusy}
              >
                Restore selected
                {selectedHistoryIds.length ? ` (${selectedHistoryIds.length})` : ''}
              </Button>
            </Popconfirm>
            <Popconfirm
              title={
                <span>
                  Permanently delete {selectedHistoryIds.length} selected order
                  {selectedHistoryIds.length === 1 ? '' : 's'}?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    This cannot be undone.
                  </div>
                </span>
              }
              okText="Delete permanently"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              disabled={!selectedHistoryIds.length || historyBulkBusy}
              onConfirm={() => void bulkPermanentDeleteHistory()}
            >
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled={!selectedHistoryIds.length || historyBulkBusy}
                loading={historyBulkBusy}
              >
                Delete permanently
                {selectedHistoryIds.length ? ` (${selectedHistoryIds.length})` : ''}
              </Button>
            </Popconfirm>
            {history.length ? (
              <Button
                danger
                disabled={historyBulkBusy}
                loading={historyBulkBusy}
                onClick={deleteAllHistoryOnPage}
              >
                Delete all on page
              </Button>
            ) : null}
          </>
        ) : (
          <Popconfirm
            title={
              <span>
                Move {selectedHistoryIds.length} selected order
                {selectedHistoryIds.length === 1 ? '' : 's'} to Deleted?
                <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                  You can permanently delete them later from the Deleted tab.
                </div>
              </span>
            }
            okText="Move to Deleted"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
            disabled={!selectedHistoryIds.length || historyBulkBusy}
            onConfirm={() => void bulkSoftDeleteHistory()}
          >
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!selectedHistoryIds.length || historyBulkBusy}
              loading={historyBulkBusy}
            >
              Move to Deleted
              {selectedHistoryIds.length ? ` (${selectedHistoryIds.length})` : ''}
            </Button>
          </Popconfirm>
        )}
      </Space>
    </div>
  );

  const normalizeEmailList = (value: unknown) => {
    const raw = Array.isArray(value)
      ? value.map((e) => String(e || '').trim()).filter(Boolean)
      : String(value || '')
          .split(/[;,]+/)
          .map((e) => e.trim())
          .filter(Boolean);
    const seen = new Set<string>();
    const unique: string[] = [];
    raw.forEach((email) => {
      const key = email.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(email);
    });
    return unique;
  };

  const splitToAndCc = (toValue: unknown, ccValue: unknown) => {
    const emails = normalizeEmailList(toValue);
    const toSet = new Set(emails.map((e) => e.toLowerCase()));
    const ccEmails = normalizeEmailList(ccValue).filter((e) => !toSet.has(e.toLowerCase()));
    return { emails, ccEmails };
  };

  const openSendConfirm = async () => {
    const values = await sendForm.validateFields();
    if (!lineItems.length) {
      message.warning('Add at least one consumable item');
      return;
    }
    const { emails, ccEmails } = splitToAndCc(values.emailTo, values.emailCc);
    setConfirmPreview({
      supplierLabel: partyLabelFromKey(values.partyKey),
      siteName: normalizeSiteName(values.siteName) || '—',
      emailTo: emails.join(', '),
      emailCc: ccEmails.join(', '),
      subject: String(values.subject || '').trim() || 'Consumables order',
      itemCount: lineItems.length,
      items: lineItems.map((row) => ({
        name: row.name,
        quantity: row.quantity,
        unit: row.unit,
      })),
    });
    setConfirmOpen(true);
  };

  const buildDeliveryPayload = (values: any, sendEmail: boolean) => {
    const { supplierId, companyId } = parsePartyKey(values.partyKey);
    const label = partyLabelFromKey(values.partyKey);
    const { emails, ccEmails } = splitToAndCc(values.emailTo, values.emailCc);
    const firstEmail = emails[0] || '';
    const contact =
      partyContacts.find((c) => c.email.toLowerCase() === firstEmail.toLowerCase()) || null;
    return {
      supplierId: supplierId || undefined,
      companyId: companyId || undefined,
      companyName: label,
      customerName: contact?.label || label,
      contactName: contact?.label || undefined,
      siteName: normalizeSiteName(values.siteName),
      subject: values.subject || '',
      notes: values.notes || '',
      emailTo: emails.join(', '),
      emailCc: ccEmails.join(', '),
      sendEmail,
      items: lineItems,
    };
  };

  const saveDraftOrder = async () => {
    const values = await sendForm.validateFields(['partyKey']);
    if (!lineItems.length) {
      message.warning('Add at least one consumable item');
      return;
    }
    setSavingDraft(true);
    setSendError(null);
    const payload = buildDeliveryPayload(
      { ...sendForm.getFieldsValue(true), partyKey: values.partyKey },
      false,
    );
    if (!payload.emailTo) {
      payload.emailTo = '';
    }
    const res = editingOrderId
      ? await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.CONSUMABLES}/deliveries/${editingOrderId}`,
          'PATCH',
          payload,
        )
      : await callAPIAsync(serviceType.COMMON, `${endPoint.CONSUMABLES}/deliveries`, 'POST', payload);
    setSavingDraft(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save draft');
      return;
    }
    message.success('Draft saved (not emailed)');
    clearOrderForm();
    loadHistory();
    setTab('history');
  };

  const sendToSupplier = async () => {
    const values = await sendForm.validateFields();
    if (!lineItems.length) {
      message.warning('Add at least one consumable item');
      return;
    }
    setConfirmOpen(false);
    setSending(true);
    setSendError(null);
    const payload = buildDeliveryPayload(values, true);
    const res = editingOrderId
      ? await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.CONSUMABLES}/deliveries/${editingOrderId}`,
          'PATCH',
          payload,
        )
      : await callAPIAsync(serviceType.COMMON, `${endPoint.CONSUMABLES}/deliveries`, 'POST', payload);
    setSending(false);
    if (res?.code !== 1) {
      const err = res?.message || 'Could not send consumables';
      setSendError(err);
      message.error(err);
      return;
    }
    const saved = res?.data as DeliveryRow | undefined;
    if (res?.emailFailed || saved?.emailStatus === 'failed') {
      const err =
        saved?.emailError || res?.message || 'Email failed to send (Brevo). Fix the address and try again.';
      if (saved?.id) setEditingOrderId(saved.id);
      setSendError(err);
      message.error(err);
      loadHistory();
      return;
    }
    message.success(
      res?.message ||
        (editingOrderId ? 'Order updated and emailed' : 'Consumables emailed to supplier'),
    );
    clearOrderForm();
    loadHistory();
    setTab('history');
  };

  const resendDeliveryOnly = async (row: DeliveryRow) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/deliveries/${row.id}/send`,
      'POST',
      {
        emailTo: row.emailedTo || undefined,
        emailCc: row.emailedCc || undefined,
      },
    );
    if (res?.code !== 1 || res?.emailFailed || res?.data?.emailStatus === 'failed') {
      message.error(res?.data?.emailError || res?.message || 'Resend failed');
      loadHistory();
      return;
    }
    message.success('Email resent');
    setViewDelivery(null);
    loadHistory();
  };

  const restoreCatalogItem = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.CONSUMABLES}/${id}/restore`,
      'POST',
      {},
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not restore');
      return false;
    }
    if (!opts?.silent) {
      message.success('Consumable restored to Catalog');
      clearCatalogSelection();
      // Stay on Deleted (New Reports style) and refresh list + count.
      await loadCatalog({ listTab: 'deleted' });
      void loadOrderCatalog();
    }
    return true;
  };

  const selectedCatalogIds = useMemo(
    () =>
      catalogSelectedKeys
        .map((key) => Number(key))
        .filter((id) => Number.isFinite(id) && id > 0),
    [catalogSelectedKeys],
  );

  const clearCatalogSelection = () => setCatalogSelectedKeys([]);

  const bulkRemoveCatalog = async () => {
    if (!selectedCatalogIds.length) return;
    setCatalogBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedCatalogIds) {
        if (await removeCatalog(id, { silent: true })) okCount += 1;
      }
      clearCatalogSelection();
      await loadCatalog({ listTab: 'active' });
      void loadOrderCatalog();
      message.success(
        okCount === 1 ? 'Moved to Deleted' : `${okCount} consumables moved to Deleted`,
      );
    } finally {
      setCatalogBulkBusy(false);
    }
  };

  const bulkRestoreCatalog = async () => {
    if (!selectedCatalogIds.length) return;
    setCatalogBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedCatalogIds) {
        if (await restoreCatalogItem(id, { silent: true })) okCount += 1;
      }
      clearCatalogSelection();
      await loadCatalog({ listTab: 'deleted' });
      void loadOrderCatalog();
      message.success(
        okCount === 1
          ? 'Consumable restored to Catalog'
          : `${okCount} consumables restored to Catalog`,
      );
    } finally {
      setCatalogBulkBusy(false);
    }
  };

  const bulkPermanentDeleteCatalog = async () => {
    if (!selectedCatalogIds.length) return;
    setCatalogBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedCatalogIds) {
        if (await permanentDeleteCatalog(id, { silent: true })) okCount += 1;
      }
      clearCatalogSelection();
      await loadCatalog({ listTab: 'deleted' });
      message.success(
        okCount === 1
          ? 'Consumable permanently deleted'
          : `${okCount} consumables permanently deleted`,
      );
    } finally {
      setCatalogBulkBusy(false);
    }
  };

  const deleteAllCatalogOnPage = () => {
    if (!catalog.length || !isCatalogDeletedTab) return;
    const ids = catalog.map((row) => row.id).filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length) return;
    Modal.confirm({
      title: `Permanently delete all ${ids.length} consumable${ids.length === 1 ? '' : 's'} on this page?`,
      content: 'This cannot be undone.',
      okText: 'Delete all on page',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        setCatalogBulkBusy(true);
        try {
          let okCount = 0;
          for (const id of ids) {
            if (await permanentDeleteCatalog(id, { silent: true })) okCount += 1;
          }
          clearCatalogSelection();
          await loadCatalog({ listTab: 'deleted' });
          message.success(
            okCount === 1
              ? 'Consumable permanently deleted'
              : `${okCount} consumables permanently deleted`,
          );
        } finally {
          setCatalogBulkBusy(false);
        }
      },
    });
  };

  const catalogRowSelection = {
    selectedRowKeys: catalogSelectedKeys,
    onChange: (keys: React.Key[]) => setCatalogSelectedKeys(keys),
    preserveSelectedRowKeys: false,
    selections: [Table.SELECTION_ALL, Table.SELECTION_INVERT, Table.SELECTION_NONE],
    getCheckboxProps: (record: ConsumableRow) => ({
      disabled: !record?.id,
    }),
  };

  const catalogBulkBar = (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 10,
      }}
    >
      <span style={{ color: '#65756d', fontSize: 13 }}>
        {selectedCatalogIds.length
          ? `${selectedCatalogIds.length} selected`
          : '0 selected · choose rows for bulk actions'}
      </span>
      <Space wrap>
        {isCatalogDeletedTab ? (
          <>
            <Popconfirm
              title={`Restore ${selectedCatalogIds.length} selected consumable${selectedCatalogIds.length === 1 ? '' : 's'} to Catalog?`}
              okText="Restore"
              cancelText="Cancel"
              disabled={!selectedCatalogIds.length || catalogBulkBusy}
              onConfirm={() => void bulkRestoreCatalog()}
            >
              <Button
                icon={<UndoOutlined />}
                disabled={!selectedCatalogIds.length || catalogBulkBusy}
                loading={catalogBulkBusy}
              >
                Restore selected
                {selectedCatalogIds.length ? ` (${selectedCatalogIds.length})` : ''}
              </Button>
            </Popconfirm>
            <Popconfirm
              title={
                <span>
                  Permanently delete {selectedCatalogIds.length} selected consumable
                  {selectedCatalogIds.length === 1 ? '' : 's'}?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    This cannot be undone.
                  </div>
                </span>
              }
              okText="Delete permanently"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              disabled={!selectedCatalogIds.length || catalogBulkBusy}
              onConfirm={() => void bulkPermanentDeleteCatalog()}
            >
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled={!selectedCatalogIds.length || catalogBulkBusy}
                loading={catalogBulkBusy}
              >
                Delete permanently
                {selectedCatalogIds.length ? ` (${selectedCatalogIds.length})` : ''}
              </Button>
            </Popconfirm>
            {catalog.length ? (
              <Button
                danger
                disabled={catalogBulkBusy}
                loading={catalogBulkBusy}
                onClick={deleteAllCatalogOnPage}
              >
                Delete all on page
              </Button>
            ) : null}
          </>
        ) : (
          <Popconfirm
            title={
              <span>
                Move {selectedCatalogIds.length} selected consumable
                {selectedCatalogIds.length === 1 ? '' : 's'} to Deleted?
                <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                  You can restore or permanently delete them later from the Deleted tab.
                </div>
              </span>
            }
            okText="Move to Deleted"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
            disabled={!selectedCatalogIds.length || catalogBulkBusy}
            onConfirm={() => void bulkRemoveCatalog()}
          >
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!selectedCatalogIds.length || catalogBulkBusy}
              loading={catalogBulkBusy}
            >
              Move to Deleted
              {selectedCatalogIds.length ? ` (${selectedCatalogIds.length})` : ''}
            </Button>
          </Popconfirm>
        )}
      </Space>
    </div>
  );

  const catalogColumns: ColumnsType<ConsumableRow> = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      sorter: (a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), undefined, {
          sensitivity: 'base',
        }),
    },
    {
      title: 'Category',
      dataIndex: 'category',
      key: 'category',
      width: 160,
      sorter: (a, b) =>
        String(a.category || '').localeCompare(String(b.category || ''), undefined, {
          sensitivity: 'base',
        }),
      render: (value) => (value ? <Tag color="blue">{value}</Tag> : '—'),
    },
    {
      title: 'Stock code',
      dataIndex: 'stockCode',
      key: 'stockCode',
      width: 140,
      sorter: (a, b) =>
        String(a.stockCode || '').localeCompare(String(b.stockCode || ''), undefined, {
          sensitivity: 'base',
          numeric: true,
        }),
      render: (value) => value || '-',
    },
    {
      title: 'Unit',
      dataIndex: 'unit',
      key: 'unit',
      width: 100,
      sorter: (a, b) =>
        String(a.unit || '').localeCompare(String(b.unit || ''), undefined, {
          sensitivity: 'base',
        }),
    },
    {
      title: 'Description',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      sorter: (a, b) =>
        String(a.description || '').localeCompare(String(b.description || ''), undefined, {
          sensitivity: 'base',
        }),
    },
    {
      title: 'Active',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 90,
      sorter: (a, b) => Number(b.isActive !== false) - Number(a.isActive !== false),
      render: (value) => (value === false ? <Tag>Off</Tag> : <Tag color="green">On</Tag>),
    },
    {
      title: '',
      key: 'actions',
      width: isCatalogDeletedTab ? 120 : 120,
      render: (_, row) =>
        isCatalogDeletedTab ? (
          <Space size={0}>
            <Popconfirm
              title="Restore this consumable to Catalog?"
              okText="Restore"
              cancelText="Cancel"
              onConfirm={() => void restoreCatalogItem(row.id)}
            >
              <Tooltip title="Restore">
                <Button type="link" size="small" icon={<UndoOutlined />} />
              </Tooltip>
            </Popconfirm>
            <Popconfirm
              title={
                <span>
                  Permanently delete this consumable?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    This cannot be undone.
                  </div>
                </span>
              }
              okText="Delete permanently"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              onConfirm={() => void permanentDeleteCatalog(row.id)}
            >
              <Tooltip title="Delete permanently">
                <Button type="link" danger size="small" icon={<DeleteOutlined />} />
              </Tooltip>
            </Popconfirm>
          </Space>
        ) : (
          <Space size={0}>
            <Tooltip title="Edit">
              <Button
                type="link"
                size="small"
                icon={<EditOutlined />}
                onClick={() => openCatalogModal(row)}
              />
            </Tooltip>
            <Popconfirm
              title={
                <span>
                  Move this consumable to Deleted?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    You can restore or permanently delete it later from the Deleted tab.
                  </div>
                </span>
              }
              okText="Move to Deleted"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              onConfirm={() => void removeCatalog(row.id)}
            >
              <Tooltip title="Delete">
                <Button type="link" danger size="small" icon={<DeleteOutlined />} />
              </Tooltip>
            </Popconfirm>
          </Space>
        ),
    },
  ];

  const supplierColumns: ColumnsType<SupplierRow> = [
    { title: 'Company', dataIndex: 'name', key: 'name' },
    {
      title: 'Category',
      dataIndex: 'category',
      key: 'category',
      width: 140,
      ellipsis: true,
      render: (value) => (value ? <Tag>{value}</Tag> : '—'),
    },
    { title: 'Contact', dataIndex: 'contactName', key: 'contactName', ellipsis: true },
    { title: 'Email', dataIndex: 'email', key: 'email', ellipsis: true },
    { title: 'Phone', dataIndex: 'phone', key: 'phone', width: 140 },
    { title: 'Address', dataIndex: 'address', key: 'address', ellipsis: true },
    {
      title: 'Active',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 90,
      render: (value) => (value === false ? <Tag>Off</Tag> : <Tag color="green">On</Tag>),
    },
    {
      title: '',
      key: 'actions',
      width: 120,
      render: (_, row) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => openSupplierModal(row)} />
          <Popconfirm title="Remove this supplier?" onConfirm={() => removeSupplier(row.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const isDeletedHistoryTab = historyListTab === 'deleted';

  const historyColumns: ColumnsType<DeliveryRow> = [
    {
      title: 'Sent',
      key: 'emailedAt',
      width: 150,
      render: (_, row) => {
        const when = row.emailedAt || (row.emailStatus === 'pending' ? null : row.createdAt);
        if (!when) return '—';
        return moment(when).format(dateTimeFormat);
      },
    },
    {
      title: 'Supplier / company',
      key: 'supplier',
      width: 180,
      ellipsis: true,
      render: (_, row) => row.companyName || row.customerName || '-',
    },
    {
      title: 'Site',
      dataIndex: 'siteName',
      key: 'siteName',
      width: 140,
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Subject',
      dataIndex: 'subject',
      key: 'subject',
      width: 180,
      ellipsis: true,
    },
    {
      title: 'Email',
      key: 'email',
      width: 200,
      ellipsis: true,
      render: (_, row) => {
        const to = row.emailedTo || '-';
        const tip = [to, row.emailedCc ? `CC ${row.emailedCc}` : '', row.emailError || '']
          .filter(Boolean)
          .join('\n');
        return (
          <div className="consumables-email-cell" title={tip}>
            <div className="consumables-email-to">{to}</div>
            {row.emailedCc ? <div className="consumables-email-cc">CC {row.emailedCc}</div> : null}
          </div>
        );
      },
    },
    {
      title: 'Status',
      key: 'status',
      width: 96,
      render: (_, row) => {
        if (row.emailStatus === 'failed') return <Tag color="red">failed</Tag>;
        if (row.emailStatus === 'pending') return <Tag>draft</Tag>;
        if (row.emailStatus === 'sent' || row.emailedAt) return <Tag color="green">sent</Tag>;
        return <Tag>{row.emailStatus || '—'}</Tag>;
      },
    },
    {
      title: '',
      key: 'actions',
      width: isDeletedHistoryTab ? 120 : 160,
      fixed: 'right' as const,
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="View">
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => openViewDelivery(row)}
            />
          </Tooltip>
          {!isDeletedHistoryTab ? (
            <>
              <Tooltip title="Edit">
                <Button
                  type="link"
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => startEditOrder(row)}
                />
              </Tooltip>
              {row.emailStatus === 'failed' ? (
                <Tooltip title="Fix and retry">
                  <Button
                    type="link"
                    size="small"
                    danger
                    icon={<SendOutlined />}
                    onClick={() => startEditOrder(row, { failedRetry: true })}
                  />
                </Tooltip>
              ) : row.emailStatus === 'pending' ? null : (
                <Tooltip title="Resend">
                  <Button
                    type="link"
                    size="small"
                    icon={<SendOutlined />}
                    onClick={() => void resendDeliveryOnly(row)}
                  />
                </Tooltip>
              )}
              <Popconfirm
                title={
                  <span>
                    Move this order to Deleted?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      You can permanently delete it later from the Deleted tab.
                    </div>
                  </span>
                }
                okText="Move to Deleted"
                okButtonProps={{ danger: true }}
                cancelText="Cancel"
                onConfirm={() => softDeleteDelivery(row.id)}
              >
                <Tooltip title="Delete">
                  <Button type="link" danger size="small" icon={<DeleteOutlined />} />
                </Tooltip>
              </Popconfirm>
            </>
          ) : (
            <>
              <Popconfirm
                title="Restore this order to Orders?"
                okText="Restore"
                cancelText="Cancel"
                onConfirm={() => void restoreDelivery(row.id)}
              >
                <Tooltip title="Restore">
                  <Button type="link" size="small" icon={<UndoOutlined />} />
                </Tooltip>
              </Popconfirm>
              <Popconfirm
                title={
                  <span>
                    Permanently delete this order?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      This cannot be undone.
                    </div>
                  </span>
                }
                okText="Delete permanently"
                okButtonProps={{ danger: true }}
                cancelText="Cancel"
                onConfirm={() => permanentDeleteDelivery(row.id)}
              >
                <Tooltip title="Delete permanently">
                  <Button type="link" danger size="small" icon={<DeleteOutlined />} />
                </Tooltip>
              </Popconfirm>
            </>
          )}
        </Space>
      ),
    },
  ];

  const activeCatalog = useMemo(() => {
    const source = orderCatalog.length
      ? orderCatalog
      : catalog.filter((row) => {
          // Catalog tab may be on Deleted — only use those rows as fallback when Order list empty.
          return true;
        });
    return source.filter((row) => row.isActive !== false && row.id);
  }, [orderCatalog, catalog]);

  const catalogCategoryOptions = useMemo(
    () => categories.map((cat) => ({ value: cat, label: cat })),
    [categories],
  );

  const catalogFilterOptions = useMemo(() => {
    const used = new Set(
      catalog
        .map((row) => String(row.category || '').trim())
        .filter(Boolean)
        .map((c) => c.toLowerCase()),
    );
    const hasUncategorized = catalog.some((row) => !String(row.category || '').trim());
    const opts = [{ value: 'All categories', label: 'All categories' }];
    for (const cat of categories) {
      opts.push({ value: cat, label: cat });
    }
    if (hasUncategorized || used.size === 0) {
      opts.push({ value: 'Uncategorized', label: 'Uncategorized' });
    }
    return opts;
  }, [categories, catalog]);

  const filteredCatalog = useMemo(() => {
    const filter = catalogCategoryFilter;
    let rows = [...catalog];
    if (filter === 'Uncategorized') {
      rows = rows.filter((row) => !String(row.category || '').trim());
    } else if (filter && filter !== 'All categories') {
      rows = rows.filter(
        (row) =>
          String(row.category || '').trim().toLowerCase() === filter.toLowerCase(),
      );
    }
    return rows.sort((a, b) => {
      const ca = String(a.category || 'Uncategorized');
      const cb = String(b.category || 'Uncategorized');
      const byCat = ca.localeCompare(cb, undefined, { sensitivity: 'base' });
      if (byCat) return byCat;
      return String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      });
    });
  }, [catalog, catalogCategoryFilter]);

  const orderPickRows = useMemo(() => {
    const filter = orderCategoryFilter;
    let rows = [...activeCatalog];
    if (filter === 'Uncategorized') {
      rows = rows.filter((row) => !String(row.category || '').trim());
    } else if (filter && filter !== 'All categories') {
      rows = rows.filter(
        (row) =>
          String(row.category || '').trim().toLowerCase() === filter.toLowerCase(),
      );
    }
    return rows.sort((a, b) => {
      const ca = String(a.category || 'Uncategorized');
      const cb = String(b.category || 'Uncategorized');
      const byCat = ca.localeCompare(cb, undefined, { sensitivity: 'base' });
      if (byCat) return byCat;
      return String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      });
    });
  }, [activeCatalog, orderCategoryFilter]);

  const orderCategoryFilterOptions = useMemo(() => {
    const opts = [{ value: 'All categories', label: 'All categories' }];
    for (const cat of categories) {
      opts.push({ value: cat, label: cat });
    }
    if (activeCatalog.some((row) => !String(row.category || '').trim())) {
      opts.push({ value: 'Uncategorized', label: 'Uncategorized' });
    }
    return opts;
  }, [categories, activeCatalog]);

  const addCatalogCategoryLabel = (
    name: string,
    opts?: { selectFilter?: boolean; announce?: boolean },
  ) => {
    const label = String(name || '').trim();
    if (!label) return false;
    const exists = categories.some((c) => c.toLowerCase() === label.toLowerCase());
    if (exists) {
      if (opts?.announce) message.info(`Category already exists: ${label}`);
      if (opts?.selectFilter) setCatalogCategoryFilter(label);
      return false;
    }
    setCategories((prev) => {
      const next = mergeCategoryList(DEFAULT_CONSUMABLE_CATEGORIES, prev, [label]);
      persistConsumableCategories(next);
      return next;
    });
    if (opts?.selectFilter) setCatalogCategoryFilter(label);
    if (opts?.announce !== false) message.success(`Category added: ${label}`);
    return true;
  };

  const submitNewCategory = () => {
    const label = String(newCategoryName || '').trim();
    if (!label) {
      message.warning('Enter a category name first');
      return;
    }
    addCatalogCategoryLabel(label, { selectFilter: true, announce: true });
    setCategoryAddOpen(false);
    setNewCategoryName('');
  };

  const removeCatalogCategory = async (name: string) => {
    const label = String(name || '').trim();
    if (!label) return;
    const isDefault = DEFAULT_CONSUMABLE_CATEGORIES.some(
      (c) => c.toLowerCase() === label.toLowerCase(),
    );
    setCategorySaving(true);
    try {
      const affected = catalog.filter(
        (row) =>
          String(row.category || '').trim().toLowerCase() === label.toLowerCase(),
      );
      if (affected.length) {
        message.error(`Cannot remove "${label}" — still used by catalog items`);
        return;
      }
      const affectedSuppliers = suppliers.filter(
        (row) =>
          String(row.category || '').trim().toLowerCase() === label.toLowerCase(),
      );
      if (affectedSuppliers.length) {
        message.error(`Cannot remove "${label}" — still used by suppliers`);
        return;
      }
      if (isDefault) {
        message.warning(`"${label}" stays as a default category`);
        return;
      }
      setCategories((prev) => {
        const next = mergeCategoryList(
          DEFAULT_CONSUMABLE_CATEGORIES,
          prev.filter((c) => c.toLowerCase() !== label.toLowerCase()),
        );
        persistConsumableCategories(next);
        return next;
      });
      if (catalogCategoryFilter.toLowerCase() === label.toLowerCase()) {
        setCatalogCategoryFilter('All categories');
      }
      if (orderCategoryFilter.toLowerCase() === label.toLowerCase()) {
        setOrderCategoryFilter('All categories');
      }
      if (
        String(catalogForm.getFieldValue('category') || '').toLowerCase() ===
        label.toLowerCase()
      ) {
        catalogForm.setFieldsValue({ category: DEFAULT_CONSUMABLE_CATEGORIES[0] });
      }
      if (
        String(supplierForm.getFieldValue('category') || '').toLowerCase() ===
        label.toLowerCase()
      ) {
        supplierForm.setFieldsValue({ category: undefined });
      }
      message.success(`Category removed: ${label}`);
    } finally {
      setCategorySaving(false);
    }
  };

  if (isCustomer) {
    const isCustomerDeletedTab = historyListTab === 'deleted';
    const customerHistoryColumns: ColumnsType<DeliveryRow> = [
      {
        title: 'From',
        key: 'from',
        width: 140,
        ellipsis: true,
        render: (_, row) =>
          String(row.fromLabel || row.fromSender || '').trim() || 'SERVICELINK',
      },
      {
        title: 'Date',
        key: 'date',
        width: 150,
        render: (_, row) => {
          const when = row.emailedAt || row.createdAt;
          return when ? moment(when).format(dateTimeFormat) : '-';
        },
      },
      { title: 'Site', dataIndex: 'siteName', key: 'siteName', ellipsis: true },
      { title: 'Subject', dataIndex: 'subject', key: 'subject', ellipsis: true },
      {
        title: 'Items',
        key: 'items',
        width: 80,
        render: (_, row) => deliveryItems(row).length || 0,
      },
      {
        title: 'Action',
        key: 'actions',
        width: isCustomerDeletedTab ? 130 : 130,
        render: (_, row) => (
          <Space size={0} onClick={(e) => e.stopPropagation()}>
            <Tooltip title="View">
              <Button
                type="link"
                size="small"
                icon={<EyeOutlined />}
                onClick={() => openViewDelivery(row)}
              />
            </Tooltip>
            <Link
              to={`/messages?consumableDeliveryId=${row.id}`}
              title="Message about this delivery"
            >
              <Button
                type="link"
                size="small"
                icon={<MailOutlined />}
                aria-label="Message about this delivery"
              />
            </Link>
            {isCustomerDeletedTab ? (
              <>
                <Popconfirm
                  title="Restore this delivery to the list?"
                  okText="Restore"
                  cancelText="No"
                  onConfirm={() => restoreDelivery(row.id)}
                >
                  <Tooltip title="Restore">
                    <Button type="link" size="small" icon={<UndoOutlined />} />
                  </Tooltip>
                </Popconfirm>
                <Popconfirm
                  title="Remove this delivery from Deleted permanently?"
                  okText="Remove"
                  okButtonProps={{ danger: true }}
                  cancelText="No"
                  onConfirm={() => permanentDeleteDelivery(row.id)}
                >
                  <Tooltip title="Delete permanently">
                    <Button type="link" danger size="small" icon={<DeleteOutlined />} />
                  </Tooltip>
                </Popconfirm>
              </>
            ) : (
              <Popconfirm
                title="Move this delivery to Deleted? You can restore it from the Deleted tab."
                okText="Yes"
                cancelText="No"
                onConfirm={() => softDeleteDelivery(row.id)}
              >
                <Tooltip title="Delete">
                  <Button type="link" danger size="small" icon={<DeleteOutlined />} />
                </Tooltip>
              </Popconfirm>
            )}
          </Space>
        ),
      },
    ];

    return (
      <Layout title="Consumables">
        <div className="consumables-page">
          {backToMessagesButton}
          <div className="consumables-list-chrome">
            <div className="consumables-list-chrome-top">
              <div>
                <h2 className="consumables-list-chrome-title">
                  {isCustomerDeletedTab ? 'Deleted' : 'Consumables'}
                </h2>
                <p className="consumables-list-chrome-sub">
                  {isCustomerDeletedTab
                    ? 'Removed deliveries'
                    : 'Deliveries sent to your company'}
                </p>
              </div>
              <Space wrap>
                <Input.Search
                  allowClear
                  placeholder="Search"
                  style={{ width: 220 }}
                  value={historyKeyword}
                  onChange={(e) => setHistoryKeyword(e.target.value)}
                  onSearch={(value) => {
                    setHistoryKeyword(value);
                    void loadHistory(historyListTab, value);
                  }}
                />
              </Space>
            </div>
            <Tabs
              className="sv-s360-tabs"
              activeKey={historyListTab}
              onChange={(key) => {
                const next = key as 'active' | 'deleted';
                setHistoryListTab(next);
                clearHistorySelection();
                setHistory([]);
                void loadHistory(next);
              }}
              items={[
                { key: 'active', label: 'Orders' },
                { key: 'deleted', label: `Deleted (${deletedCount})` },
              ]}
            />
            <div className="consumables-list-table-panel">
              {historyBulkBar}
              <Table
                rowKey="id"
                loading={loading}
                columns={customerHistoryColumns}
                dataSource={history}
                rowSelection={historyRowSelection}
                pagination={{ pageSize: 20 }}
                locale={{
                  emptyText: isCustomerDeletedTab
                    ? 'No deleted orders.'
                    : 'No consumables sent to your company yet',
                }}
              />
            </div>
          </div>

          <Modal
            title={viewDelivery?.subject || 'Delivery'}
            open={!!viewDelivery}
            width={720}
            onCancel={() => {
              setViewDelivery(null);
              if (fromMessages) goBackToMessages();
            }}
            footer={[
              fromMessages ? (
                <Button
                  key="back-messages"
                  icon={<ArrowLeftOutlined />}
                  onClick={goBackToMessages}
                >
                  Back to messages
                </Button>
              ) : (
                <Button key="close" onClick={() => setViewDelivery(null)}>
                  Close
                </Button>
              ),
              !fromMessages && viewDelivery ? (
                <Link
                  key="message"
                  to={`/messages?consumableDeliveryId=${viewDelivery.id}`}
                  title="Message about this delivery"
                >
                  <Button icon={<MailOutlined />}>Message</Button>
                </Link>
              ) : null,
            ]}
          >
            {viewDelivery ? (
              <div>
                <p>
                  <strong>From:</strong>{' '}
                  {String(viewDelivery.fromLabel || viewDelivery.fromSender || '').trim() ||
                    'SERVICELINK'}
                </p>
                <p>
                  <strong>Company:</strong>{' '}
                  {viewDelivery.companyName || viewDelivery.customerName}
                </p>
                {viewDelivery.siteName ? (
                  <p>
                    <strong>Site:</strong> {viewDelivery.siteName}
                  </p>
                ) : null}
                {viewDelivery.notes ? (
                  <p>
                    <strong>Notes:</strong> {viewDelivery.notes}
                  </p>
                ) : null}
                <Table
                  size="small"
                  pagination={false}
                  rowKey={(_, index) => `view-${index}`}
                  dataSource={deliveryItems(viewDelivery)}
                  columns={[
                    { title: 'Item', dataIndex: 'name' },
                    {
                      title: 'Category',
                      dataIndex: 'category',
                      width: 140,
                      render: (value) => value || '-',
                    },
                    { title: 'Qty', dataIndex: 'quantity', width: 80 },
                    { title: 'Unit', dataIndex: 'unit', width: 90 },
                    {
                      title: 'Stock code',
                      dataIndex: 'stockCode',
                      width: 110,
                      render: (value) => value || '-',
                    },
                  ]}
                />
              </div>
            ) : null}
          </Modal>
        </div>
      </Layout>
    );
  }

  if (!isAdmin) {
    return (
      <Layout title="Consumables">
        <p>Only admins can manage consumables.</p>
      </Layout>
    );
  }

  return (
    <Layout title="Consumables">
      <div className="consumables-page">
      {backToMessagesButton}
      <header className="consumables-heading">
        <div className="consumables-title">
          <span className="consumables-emblem">
            <ShoppingCartOutlined />
          </span>
          <div>
            <h1>Consumables</h1>
            <p>Order supplies, manage catalog and suppliers</p>
          </div>
        </div>
        {tab === 'catalog' && !isCatalogDeletedTab ? (
          <button
            type="button"
            className="consumables-primary"
            onClick={() => openCatalogModal()}
          >
            <PlusOutlined /> Add consumable
          </button>
        ) : tab === 'supplies' ? (
          <button
            type="button"
            className="consumables-primary"
            onClick={() => openSupplierModal()}
          >
            <PlusOutlined /> Add supplier
          </button>
        ) : tab === 'order' && !editingOrderId ? (
          <button
            type="button"
            className="consumables-primary"
            disabled={!orderFormHasInput}
            onClick={() => {
              if (!orderFormHasInput) return;
              clearOrderForm();
              setTab('order');
            }}
          >
            <PlusOutlined /> New order
          </button>
        ) : null}
      </header>

      <nav className="consumables-tabs" aria-label="Consumables sections">
        {CONSUMABLES_TABS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'active' : ''}
            onClick={() => {
              setTab(key);
              if (key === 'order') void loadOrderCatalog();
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </nav>

      <section className="consumables-panel">
          {tab === 'order' ? (
              <div className="consumables-order">
                {sendError ? (
                  <Alert
                    type="error"
                    showIcon
                    closable
                    onClose={() => setSendError(null)}
                    message="Email send failed"
                    description={
                      <div>
                        <div>{sendError}</div>
                        <div style={{ marginTop: 6, color: '#6b7280' }}>
                          Check the To / CC addresses below, then send again. The order is saved.
                        </div>
                      </div>
                    }
                  />
                ) : null}
                <section className="consumables-card">
                  <header className="consumables-card__head">
                    <div>
                      <h3>{editingOrderId ? `Edit order #${editingOrderId}` : 'Delivery details'}</h3>
                      <p>
                        {editingOrderId
                          ? sendError
                            ? 'Fix the email if needed, then send again.'
                            : 'Update this order, then save and email again.'
                          : 'Choose the supplier and where this order should be emailed.'}
                      </p>
                    </div>
                    {editingOrderId ? (
                      <Button type="link" onClick={clearOrderForm}>
                        Cancel edit
                      </Button>
                    ) : null}
                  </header>
                  <div className="consumables-card__body">
                    <Form form={sendForm} layout="vertical" requiredMark="optional">
                      <div className="consumables-grid">
                        <Form.Item
                          name="partyKey"
                          label="Supplier"
                          rules={[{ required: true, message: 'Select or add a supplier' }]}
                          required
                          extra="Pick a supplier or client company, or add a new supplier name"
                        >
                          <SupplierPartyPicker
                            size="large"
                            placeholder="Select or add supplier"
                            groups={partyOptions}
                            onQuickAdd={quickAddSupplier}
                            onRemoveSupplier={removeSupplier}
                            onChange={(value) => applyPartyKeyChange(value)}
                          />
                        </Form.Item>
                        <Form.Item
                          name="siteName"
                          label="Site"
                          extra={
                            sitesLoading
                              ? 'Loading job sites…'
                              : siteOptions.length
                                ? 'Pick a job site (optional)'
                                : 'No job sites found — add sites under Job sites, or leave blank'
                          }
                        >
                          <Select
                            allowClear
                            showSearch
                            size="large"
                            placeholder={sitesLoading ? 'Loading sites…' : 'Select site'}
                            optionFilterProp="label"
                            options={siteOptions}
                            loading={sitesLoading}
                            notFoundContent={
                              sitesLoading ? 'Loading sites…' : 'No sites found'
                            }
                          />
                        </Form.Item>
                        <Form.Item
                          name="emailTo"
                          label="To"
                          rules={[
                            {
                              required: true,
                              type: 'array',
                              min: 1,
                              message: 'Select at least one contact',
                            },
                          ]}
                          required
                          extra={
                            selectedPartyKey ? (
                              <div className="consumables-contact-actions">
                                <span style={{ color: '#6b7280', fontSize: 12 }}>
                                  Primary recipients
                                </span>
                                <Button
                                  type="link"
                                  size="small"
                                  onClick={() => setManageContactsOpen(true)}
                                >
                                  Manage contacts
                                  {partyContacts.length
                                    ? ` (${partyContacts.length})`
                                    : ''}
                                </Button>
                              </div>
                            ) : (
                              'Select a supplier or client company first'
                            )
                          }
                        >
                          <Select
                            mode="tags"
                            size="large"
                            showSearch
                            allowClear
                            tokenSeparators={[',', ';']}
                            placeholder={
                              selectedPartyKey
                                ? 'Who should receive this order'
                                : 'Select supplier first'
                            }
                            optionFilterProp="label"
                            options={emailContactOptions}
                            disabled={!selectedPartyKey}
                            onChange={(values: string[]) => {
                              const to = (values || [])
                                .map((e) => String(e || '').trim())
                                .filter(Boolean);
                              const toKeys = new Set(to.map((e) => e.toLowerCase()));
                              const rawCc = sendForm.getFieldValue('emailCc');
                              const cc = (
                                Array.isArray(rawCc)
                                  ? rawCc.map((e) => String(e || '').trim()).filter(Boolean)
                                  : []
                              ).filter((e) => !toKeys.has(e.toLowerCase()));
                              sendForm.setFieldsValue({ emailTo: to, emailCc: cc });
                            }}
                          />
                        </Form.Item>
                        <Form.Item
                          name="emailCc"
                          label="CC"
                          extra={
                            selectedPartyKey
                              ? 'Optional copies — people already in To are left out (no duplicate email)'
                              : 'Select a supplier or client company first'
                          }
                        >
                          <Select
                            mode="tags"
                            size="large"
                            showSearch
                            allowClear
                            tokenSeparators={[',', ';']}
                            placeholder={
                              selectedPartyKey
                                ? 'Optional CC (not already in To)'
                                : 'Select supplier first'
                            }
                            optionFilterProp="label"
                            options={emailCcOptions}
                            disabled={!selectedPartyKey}
                            onChange={(values: string[]) => {
                              const cc = (values || [])
                                .map((e) => String(e || '').trim())
                                .filter((e) => e && !emailToSet.has(e.toLowerCase()));
                              sendForm.setFieldsValue({ emailCc: cc });
                            }}
                          />
                        </Form.Item>
                      </div>
                      <Form.Item name="subject" label="Subject">
                        <Input size="large" placeholder="Consumables order" />
                      </Form.Item>
                      <Form.Item name="notes" label="Notes" style={{ marginBottom: 0 }}>
                        <Input.TextArea rows={3} placeholder="Optional notes for the supplier" />
                      </Form.Item>
                    </Form>
                  </div>
                </section>

                <section className="consumables-card">
                  <header className="consumables-card__head">
                    <div>
                      <h3>Items</h3>
                      <p>Add consumables from the catalog and set quantities.</p>
                    </div>
                    <Tag color="green">{lineItems.length} item{lineItems.length === 1 ? '' : 's'}</Tag>
                  </header>
                  <div className="consumables-card__body">
                    <div className="consumables-items-toolbar">
                      <Select
                        size="large"
                        style={{ minWidth: 160 }}
                        value={orderCategoryFilter}
                        options={orderCategoryFilterOptions}
                        onChange={(value) => {
                          setOrderCategoryFilter(String(value));
                          setCatalogPick([]);
                          setCatalogPickKey((k) => k + 1);
                        }}
                        placeholder="Category"
                      />
                      <Select
                        key={catalogPickKey}
                        className="consumables-items-pick"
                        mode="multiple"
                        size="large"
                        placeholder="Add item from catalog"
                        showSearch
                        allowClear
                        showArrow
                        maxTagCount={0}
                        maxTagPlaceholder={() => null}
                        optionLabelProp="label"
                        style={{ minWidth: 280, flex: 1, maxWidth: 480 }}
                        value={lineConsumableIds}
                        filterOption={(input, option) =>
                          String(option?.label ?? '')
                            .toLowerCase()
                            .includes(String(input || '').toLowerCase())
                        }
                        onDropdownVisibleChange={(open) => {
                          if (open) void loadOrderCatalog();
                        }}
                        onChange={(value) => {
                          const next = (value || []).map((id) => Number(id));
                          const prev = lineConsumableIds;
                          const added = next.filter((id) => !prev.includes(id));
                          const removed = prev.filter((id) => !next.includes(id));
                          // Check → add to Items table; uncheck → remove from table.
                          if (added.length) addLinesFromCatalog(added);
                          if (removed.length) removeLinesFromCatalog(removed);
                        }}
                        getPopupContainer={() => document.body}
                        dropdownStyle={{ zIndex: 1200 }}
                      >
                        {orderPickRows.map((row) => {
                          const label = row.stockCode
                            ? `${row.stockCode} - ${row.name} (${row.unit})`
                            : `${row.name} (${row.unit})`;
                          const id = Number(row.id);
                          const checked = lineConsumableIds.includes(id);
                          return (
                            <Select.Option key={id} value={id} label={label}>
                              <Checkbox
                                checked={checked}
                                style={{ pointerEvents: 'none', marginRight: 8 }}
                              />
                              {label}
                            </Select.Option>
                          );
                        })}
                      </Select>
                    </div>

                    {lineItems.length ? (
                      <Table
                        rowKey={(_, index) => `line-${index}`}
                        size="middle"
                        pagination={false}
                        dataSource={lineItems}
                        columns={[
                          { title: 'Item', dataIndex: 'name' },
                          {
                            title: 'Category',
                            dataIndex: 'category',
                            width: 160,
                            render: (value) => value || '-',
                          },
                          {
                            title: 'Qty',
                            dataIndex: 'quantity',
                            width: 120,
                            render: (value, _, index) => (
                              <InputNumber
                                min={1}
                                value={value}
                                onChange={(next) =>
                                  setLineItems((current) =>
                                    current.map((row, i) =>
                                      i === index ? { ...row, quantity: Number(next) || 1 } : row,
                                    ),
                                  )
                                }
                              />
                            ),
                          },
                          { title: 'Unit', dataIndex: 'unit', width: 100 },
                          {
                            title: 'Stock code',
                            dataIndex: 'stockCode',
                            width: 120,
                            render: (value) => value || '-',
                          },
                          {
                            title: '',
                            width: 90,
                            render: (_, __, index) => (
                              <Button
                                type="link"
                                danger
                                onClick={() =>
                                  setLineItems((current) => current.filter((_, i) => i !== index))
                                }
                              >
                                Remove
                              </Button>
                            ),
                          },
                        ]}
                      />
                    ) : (
                      <div className="consumables-empty">No items yet. Pick from the catalog above.</div>
                    )}

                    <div className="consumables-actions">
                      {editingOrderId ? (
                        <Button onClick={clearOrderForm}>Cancel</Button>
                      ) : null}
                      <Button loading={savingDraft} onClick={() => void saveDraftOrder()}>
                        Save draft
                      </Button>
                      <Button
                        type="primary"
                        danger={!!sendError}
                        icon={<SendOutlined />}
                        loading={sending}
                        onClick={openSendConfirm}
                      >
                        {sendError
                          ? 'Retry send'
                          : editingOrderId
                            ? 'Update and email'
                            : 'Save and email'}
                      </Button>
                    </div>
                  </div>
                </section>
              </div>
          ) : null}

          {tab === 'history' ? (
              <div className="consumables-list-chrome">
                <div className="consumables-list-chrome-top">
                  <div>
                    <h2 className="consumables-list-chrome-title">
                      {isDeletedHistoryTab ? 'Deleted' : 'Order history'}
                    </h2>
                    <p className="consumables-list-chrome-sub">
                      {isDeletedHistoryTab
                        ? 'Removed consumables orders'
                        : 'Consumables emails sent to suppliers'}
                    </p>
                  </div>
                  <Space wrap>
                    <Input.Search
                      allowClear
                      placeholder="Search orders"
                      style={{ width: 220 }}
                      value={historyKeyword}
                      onChange={(e) => setHistoryKeyword(e.target.value)}
                      onSearch={(value) => {
                        setHistoryKeyword(value);
                        void loadHistory(historyListTab, value);
                      }}
                    />
                  </Space>
                </div>
                <Tabs
                  className="sv-s360-tabs"
                  activeKey={historyListTab}
                  onChange={(key) => {
                    const next = key as 'active' | 'deleted';
                    setHistoryListTab(next);
                    clearHistorySelection();
                    setHistory([]);
                    void loadHistory(next);
                  }}
                  items={[
                    { key: 'active', label: 'Orders' },
                    { key: 'deleted', label: `Deleted (${deletedCount})` },
                  ]}
                />
                <div className="consumables-list-table-panel">
                  {historyBulkBar}
                  <Table
                    rowKey="id"
                    loading={loading}
                    columns={historyColumns}
                    dataSource={history}
                    rowSelection={historyRowSelection}
                    pagination={{ pageSize: 20 }}
                    scroll={{ x: 1100 }}
                    locale={{
                      emptyText: isDeletedHistoryTab
                        ? 'No deleted orders.'
                        : 'No orders yet',
                    }}
                  />
                </div>
              </div>
          ) : null}

          {tab === 'catalog' ? (
              <div className="consumables-list-chrome">
                <div className="consumables-list-chrome-top">
                  <div>
                    <h2 className="consumables-list-chrome-title">
                      {isCatalogDeletedTab ? 'Deleted' : 'Catalog'}
                    </h2>
                    <p className="consumables-list-chrome-sub">
                      {isCatalogDeletedTab
                        ? 'Removed consumable items'
                        : 'Consumable items available to order'}
                    </p>
                  </div>
                  <Space wrap>
                    <Input.Search
                      allowClear
                      placeholder="Search catalog"
                      style={{ width: 220 }}
                      value={catalogKeyword}
                      onChange={(e) => setCatalogKeyword(e.target.value)}
                      onSearch={(value) => {
                        setCatalogKeyword(value);
                        void loadCatalog({ keyword: value });
                      }}
                    />
                    {!isCatalogDeletedTab ? (
                      <>
                        <Select
                          style={{ minWidth: 180 }}
                          value={catalogCategoryFilter}
                          options={catalogFilterOptions}
                          onChange={(value) => setCatalogCategoryFilter(String(value))}
                          placeholder="Category"
                        />
                        <Button
                          icon={<PlusOutlined />}
                          onClick={() => {
                            setNewCategoryName('');
                            setCategoryAddOpen(true);
                          }}
                        >
                          Add category
                        </Button>
                      </>
                    ) : null}
                  </Space>
                </div>
                <Tabs
                  className="sv-s360-tabs"
                  activeKey={catalogListTab}
                  onChange={(key) => {
                    const next = key as 'active' | 'deleted';
                    setCatalogListTab(next);
                    clearCatalogSelection();
                    setCatalog([]);
                    void loadCatalog({ listTab: next });
                  }}
                  items={[
                    { key: 'active', label: 'Catalog' },
                    { key: 'deleted', label: `Deleted (${catalogDeletedCount})` },
                  ]}
                />
                <div className="consumables-list-table-panel">
                  {catalogBulkBar}
                  <Table
                    rowKey="id"
                    loading={catalogLoading}
                    columns={catalogColumns}
                    dataSource={filteredCatalog}
                    rowSelection={catalogRowSelection}
                    pagination={{ pageSize: 20 }}
                    locale={{
                      emptyText: isCatalogDeletedTab
                        ? 'No deleted catalog items.'
                        : catalogCategoryFilter !== 'All categories'
                          ? `No items in ${catalogCategoryFilter}`
                          : 'No catalog items yet',
                    }}
                  />
                </div>
              </div>
          ) : null}

          {tab === 'supplies' ? (
              <div className="consumables-list-chrome">
                <div className="consumables-list-chrome-top">
                  <div>
                    <h2 className="consumables-list-chrome-title">Suppliers</h2>
                    <p className="consumables-list-chrome-sub">
                      Supply companies for consumables orders
                    </p>
                  </div>
                  <Space wrap>
                    <Input.Search
                      allowClear
                      placeholder="Search suppliers"
                      style={{ width: 220 }}
                      value={supplierKeyword}
                      onChange={(e) => setSupplierKeyword(e.target.value)}
                      onSearch={(value) => {
                        setSupplierKeyword(value);
                        void loadSuppliers({ keyword: value });
                      }}
                    />
                  </Space>
                </div>
                <div className="consumables-list-table-panel">
                  <Table
                    rowKey="id"
                    loading={loading}
                    columns={supplierColumns}
                    dataSource={suppliers}
                    pagination={{ pageSize: 20 }}
                    locale={{ emptyText: 'No suppliers yet' }}
                  />
                </div>
              </div>
          ) : null}

          {tab === 'email' ? (
              <EmailTemplateEditor
                emailForm={emailForm}
                emailSaving={emailSaving}
                logoUploading={logoUploading}
                onSave={saveEmailSettings}
                onRemoveLogo={() => void removeEmailLogo()}
                logoUploadRequest={logoUploadRequest}
              />
          ) : null}
      </section>

      <Modal
        title="Add category"
        open={categoryAddOpen}
        onCancel={() => {
          setCategoryAddOpen(false);
          setNewCategoryName('');
        }}
        onOk={submitNewCategory}
        okText="Add"
        destroyOnClose
      >
        <p style={{ marginBottom: 12, color: '#65756d' }}>
          Categories group catalog items (e.g. Cleaning Products, Plumbing Products).
        </p>
        <Input
          autoFocus
          placeholder="e.g. Plumbing Products"
          value={newCategoryName}
          maxLength={64}
          onChange={(e) => setNewCategoryName(e.target.value)}
          onPressEnter={(e) => {
            e.preventDefault();
            submitNewCategory();
          }}
        />
      </Modal>

      <Modal
        title="Confirm send"
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        okText={sendError ? 'Send again' : 'Send email'}
        okButtonProps={{ danger: !!sendError, loading: sending, icon: <SendOutlined /> }}
        onOk={sendToSupplier}
        cancelText="Back"
      >
        {confirmPreview ? (
          <div className="consumables-confirm">
            <p>Double-check before sending:</p>
            <dl>
              <dt>Supplier</dt>
              <dd>{confirmPreview.supplierLabel}</dd>
              <dt>Site</dt>
              <dd>{confirmPreview.siteName}</dd>
              <dt>To</dt>
              <dd>{confirmPreview.emailTo || '-'}</dd>
              {confirmPreview.emailCc ? (
                <>
                  <dt>CC</dt>
                  <dd>{confirmPreview.emailCc}</dd>
                </>
              ) : null}
              <dt>Subject</dt>
              <dd>{confirmPreview.subject}</dd>
              <dt>Items</dt>
              <dd>
                <div>
                  {confirmPreview.itemCount} item{confirmPreview.itemCount === 1 ? '' : 's'}
                </div>
                <ul className="consumables-confirm-items">
                  {confirmPreview.items.map((item, index) => (
                    <li key={`${item.name}-${index}`}>
                      {item.quantity} {item.unit} — {item.name}
                    </li>
                  ))}
                </ul>
              </dd>
            </dl>
          </div>
        ) : null}
      </Modal>

      <Modal
        title={editing ? 'Edit consumable' : 'Add consumable'}
        open={catalogOpen}
        onCancel={() => {
          setCatalogOpen(false);
        }}
        onOk={saveCatalog}
        okText="Save"
        destroyOnClose
      >
        <Form form={catalogForm} layout="vertical">
          <Form.Item name="name" label="Name" rules={[{ required: true, message: 'Name is required' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="category"
            label="Category"
            rules={[{ required: true, message: 'Category is required' }]}
          >
            <ConsumableCategoryPicker
              options={catalogCategoryOptions}
              onAdd={addCatalogCategoryLabel}
              onRemove={removeCatalogCategory}
              removing={categorySaving}
              placeholder="Select or add category"
            />
          </Form.Item>
          <Form.Item name="stockCode" label="Stock code">
            <Input placeholder="e.g. BL-001" />
          </Form.Item>
          <Form.Item name="unit" label="Unit" rules={[{ required: true }]}>
            <Input placeholder="each / pack / carton / litre" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editingSupplier ? 'Edit supplier' : 'Add supplier'}
        open={supplierOpen}
        onCancel={() => {
          setSupplierOpen(false);
        }}
        onOk={saveSupplier}
        okText="Save"
        width={560}
        destroyOnClose
      >
        <Form form={supplierForm} layout="vertical">
          <Form.Item name="companyId" hidden>
            <InputNumber />
          </Form.Item>
          <Form.Item
            name="name"
            label="Company name"
            rules={[{ required: true, message: 'Company name is required' }]}
            extra="Pick an existing client company, or type a new supplier name (stays in Suppliers only)"
          >
            <AutoComplete
              options={companyOptions.map((o) => ({ value: o.label, companyId: o.value }))}
              filterOption={(input, option) =>
                String(option?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onSelect={(value, option: any) => {
                supplierForm.setFieldsValue({
                  name: value,
                  companyId: option?.companyId ? +option.companyId : undefined,
                });
              }}
              onChange={(value) => {
                const match = companies.find(
                  (c) => companyLabel(c).toLowerCase() === String(value || '').trim().toLowerCase(),
                );
                supplierForm.setFieldsValue({
                  name: value,
                  companyId: match ? +match.id : undefined,
                });
              }}
              placeholder="Supplier company name"
            />
          </Form.Item>
          <Form.Item name="contactName" label="Contact name">
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email">
            <Input type="email" />
          </Form.Item>
          <Form.Item name="phone" label="Phone">
            <Input />
          </Form.Item>
          <Form.Item name="address" label="Address">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="website" label="Website">
            <Input placeholder="www.example.com" />
          </Form.Item>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="category" label="Category">
            <ConsumableCategoryPicker
              options={catalogCategoryOptions}
              onAdd={addCatalogCategoryLabel}
              onRemove={removeCatalogCategory}
              removing={categorySaving}
              placeholder="Select or add category (optional)"
            />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Add contact person"
        open={contactOpen}
        onCancel={() => {
          setContactOpen(false);
          setSelectedCompanyCustomerIds([]);
        }}
        onOk={() => void saveNewContact()}
        okText={
          selectedCompanyCustomerIds.length > 1
            ? `Add ${selectedCompanyCustomerIds.length} contacts`
            : 'Add contact'
        }
        confirmLoading={contactSaving}
        destroyOnClose
        width={560}
      >
        <p style={{ marginTop: 0, color: '#6b7280' }}>
          Company: <strong>{partyLabelFromKey(selectedPartyKey)}</strong>
        </p>
        <div style={{ marginBottom: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 6,
            }}
          >
            <label style={{ fontWeight: 600 }}>Customers at this company</label>
            <Button
              type="link"
              size="small"
              disabled={!companyCustomerOptions.length}
              onClick={() =>
                setSelectedCompanyCustomerIds(companyCustomerOptions.map((c) => c.id))
              }
            >
              Select all
            </Button>
          </div>
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={
              companyCustomerOptions.length
                ? 'Select one or more customers'
                : 'No customers found for this company'
            }
            style={{ width: '100%' }}
            value={selectedCompanyCustomerIds}
            options={companyCustomerOptions.map((c) => ({
              value: c.id,
              label: `${c.label} <${c.email}>${c.linked ? '' : ' (not linked)'}`,
            }))}
            onChange={(ids: number[]) => {
              setSelectedCompanyCustomerIds(ids || []);
              if (ids?.length === 1) {
                const person = companyCustomerOptions.find((c) => c.id === ids[0]);
                if (person) {
                  contactForm.setFieldsValue({
                    fullName: person.label,
                    email: person.email,
                    phone: person.phone || '',
                    position: person.position || '',
                    landLine: person.landLine || '',
                  });
                }
              }
            }}
          />
          <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>
            Pick existing customers, or leave empty and enter a new contact below.
          </div>
        </div>
        <Form form={contactForm} layout="vertical">
          <Form.Item
            name="fullName"
            label="Name"
            rules={
              selectedCompanyCustomerIds.length
                ? []
                : [{ required: true, message: 'Name is required' }]
            }
          >
            <Input
              placeholder="Contact name"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={
              selectedCompanyCustomerIds.length
                ? []
                : [
                    { required: true, message: 'Email is required' },
                    { type: 'email', message: 'Enter a valid email' },
                  ]
            }
          >
            <Input
              type="email"
              placeholder="name@company.com"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
          <Form.Item
            name="phone"
            label="Phone"
            rules={
              selectedCompanyCustomerIds.length
                ? []
                : [{ required: true, message: 'Phone is required' }]
            }
          >
            <Input
              placeholder="Mobile phone"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
          <Form.Item name="landLine" label="Landline">
            <Input
              placeholder="Office / landline (optional)"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
          <Form.Item
            name="position"
            label="Position"
            rules={
              selectedCompanyCustomerIds.length
                ? []
                : [{ required: true, message: 'Position is required' }]
            }
          >
            <Input
              placeholder="e.g. Facilities Manager"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
          <Form.Item name="comments" label="Comments">
            <Input.TextArea
              rows={3}
              placeholder="Notes about this contact (optional)"
              disabled={selectedCompanyCustomerIds.length > 0}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Contacts — ${partyLabelFromKey(selectedPartyKey)}`}
        open={manageContactsOpen}
        onCancel={() => setManageContactsOpen(false)}
        footer={[
          <Button key="add" icon={<PlusOutlined />} onClick={openAddContact}>
            Add contact
          </Button>,
          <Button key="done" type="primary" onClick={() => setManageContactsOpen(false)}>
            Done
          </Button>,
        ]}
        width={520}
        destroyOnClose
      >
        {partyContacts.length ? (
          <ul className="consumables-manage-contacts">
            {partyContacts.map((c) => (
              <li key={`${c.userId || 'x'}-${c.email}`}>
                <div className="consumables-manage-contacts__meta">
                  <strong>{c.label}</strong>
                  <span>{c.email}</span>
                  {!c.canDelete ? (
                    <em>Company email — cannot delete</em>
                  ) : null}
                </div>
                {c.canDelete && c.userId ? (
                  <Popconfirm
                    title={
                      <span>
                        Remove {c.label} from this company&apos;s contacts?
                        <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                          Their portal login stays active. Only this contact list is updated.
                        </div>
                      </span>
                    }
                    okText="Remove from list"
                    okButtonProps={{ danger: true }}
                    cancelText="Cancel"
                    onConfirm={() =>
                      void deleteContactPerson(c.userId!, c.email, c.label)
                    }
                  >
                    <Button type="text" danger size="small" icon={<DeleteOutlined />}>
                      Remove
                    </Button>
                  </Popconfirm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: 0, color: '#6b7280' }}>
            No contacts for this company yet. Use Add contact to create one.
          </p>
        )}
      </Modal>

      <Modal
        title={viewDelivery?.subject || 'Delivery'}
        open={!!viewDelivery}
        width={720}
        onCancel={() => {
          setViewDelivery(null);
          if (fromMessages) goBackToMessages();
        }}
        footer={[
          fromMessages ? (
            <Button
              key="back-messages"
              icon={<ArrowLeftOutlined />}
              onClick={goBackToMessages}
            >
              Back to messages
            </Button>
          ) : (
            <Button key="close" onClick={() => setViewDelivery(null)}>
              Close
            </Button>
          ),
          viewDelivery?.deletedAt ? (
            <Button
              key="restore"
              type="primary"
              icon={<UndoOutlined />}
              onClick={() => restoreDelivery(viewDelivery.id)}
            >
              Restore
            </Button>
          ) : viewDelivery?.emailStatus === 'failed' ? (
            <Button
              key="retry"
              type="primary"
              danger
              icon={<SendOutlined />}
              onClick={() => startEditOrder(viewDelivery, { failedRetry: true })}
            >
              Fix and retry
            </Button>
          ) : viewDelivery && !fromMessages ? (
            <Space key="actions">
              {viewDelivery.emailStatus === 'sent' ? (
                <Button
                  icon={<SendOutlined />}
                  onClick={() => void resendDeliveryOnly(viewDelivery)}
                >
                  Resend email
                </Button>
              ) : null}
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => startEditOrder(viewDelivery)}
              >
                Edit{viewDelivery.emailStatus === 'pending' ? '' : ' and Resend'}
              </Button>
            </Space>
          ) : null,
        ]}
      >
        {viewDelivery ? (
          <div>
            {viewDelivery.emailStatus === 'failed' && viewDelivery.emailError ? (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 12 }}
                message="Email send failed"
                description={viewDelivery.emailError}
              />
            ) : null}
            <p>
              <strong>Supplier:</strong> {viewDelivery.companyName || viewDelivery.customerName}
            </p>
            {viewDelivery.siteName ? (
              <p>
                <strong>Site:</strong> {viewDelivery.siteName}
              </p>
            ) : null}
            <p>
              <strong>Email:</strong> {viewDelivery.emailedTo || '-'} ({viewDelivery.emailStatus})
            </p>
            {viewDelivery.emailedCc ? (
              <p>
                <strong>CC:</strong> {viewDelivery.emailedCc}
              </p>
            ) : null}
            {viewDelivery.notes ? (
              <p>
                <strong>Notes:</strong> {viewDelivery.notes}
              </p>
            ) : null}
            <Table
              size="small"
              pagination={false}
              rowKey={(_, index) => `view-${index}`}
              dataSource={deliveryItems(viewDelivery)}
              columns={[
                { title: 'Item', dataIndex: 'name' },
                {
                  title: 'Category',
                  dataIndex: 'category',
                  width: 140,
                  render: (value) => value || '-',
                },
                { title: 'Qty', dataIndex: 'quantity', width: 80 },
                { title: 'Unit', dataIndex: 'unit', width: 90 },
                {
                  title: 'Stock code',
                  dataIndex: 'stockCode',
                  width: 110,
                  render: (value) => value || '-',
                },
              ]}
            />
            <h4 style={{ marginTop: 16, marginBottom: 8 }}>Activity</h4>
            <Table
              size="small"
              pagination={false}
              locale={{ emptyText: 'No activity yet' }}
              rowKey="id"
              dataSource={viewDelivery.events || []}
              columns={[
                {
                  title: 'When',
                  dataIndex: 'createdAt',
                  width: 160,
                  render: (value) => (value ? moment(value).format(dateTimeFormat) : '-'),
                },
                {
                  title: 'Action',
                  dataIndex: 'action',
                  width: 110,
                  render: (value) => (
                    <Tag color={value === 'send_failed' ? 'red' : value === 'send_ok' ? 'green' : 'default'}>
                      {eventActionLabel(value)}
                    </Tag>
                  ),
                },
                {
                  title: 'By',
                  dataIndex: 'actorName',
                  width: 120,
                  ellipsis: true,
                },
                {
                  title: 'Detail',
                  key: 'detail',
                  ellipsis: true,
                  render: (_, event) => {
                    const bits = [event.detail, event.emailedTo ? `To ${event.emailedTo}` : '']
                      .filter(Boolean)
                      .join(' - ');
                    return bits || '-';
                  },
                },
              ]}
            />
          </div>
        ) : null}
      </Modal>
      </div>
    </Layout>
  );
}
