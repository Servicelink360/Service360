import Layout from '@app/components/layout/Layout';
import { dateFormat } from '@app/config/data.config';
import urlConfig from '@app/config/site.config';
import useMobilePortrait from '@app/lib/hooks/useMobilePortrait';
import {
  BankOutlined,
  CalendarOutlined,
  CloseOutlined,
  DeleteOutlined,
  DollarOutlined,
  EditOutlined,
  EnvironmentOutlined,
  EyeOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FlagOutlined,
  FormOutlined,
  LinkOutlined,
  PaperClipOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined,
  SendOutlined,
  TagOutlined,
  TeamOutlined,
  UndoOutlined,
  AppstoreOutlined,
  InboxOutlined,
} from '@ant-design/icons';
import {
  Button,
  Checkbox,
  Col,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Popconfirm,
  Row,
  Select,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { SortOrder } from 'antd/es/table/interface';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import dashboardActions from '@app/redux/dashboard/actions';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { userType } from '../../constants/statusUser';
import { callAPIAsync } from '../../library/helpers/api';
import '../assets/asset-register.css';
import '../shared/directory-s360.css';
import './invoice-form-modal.css';

const { RangePicker } = DatePicker;
const { Dragger } = Upload;

const InvoiceFormSection = ({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="s360-invoice-section">
    <header className="s360-invoice-section-head">
      <span className="s360-invoice-section-icon" aria-hidden>
        {icon}
      </span>
      <h3>{title}</h3>
    </header>
    {children}
  </section>
);

type InvoiceListTab = 'all' | 'drafts' | 'outstanding' | 'paid' | 'overdue';

type InvoiceFilters = {
  keyword: string;
  startDate: string;
  endDate: string;
  companyName: string;
};

type InvoiceListSort = {
  orderBy: string;
  orderValue: string;
};

type InvoiceRow = {
  id: number;
  customerId: number;
  customerName: string;
  companyName: string;
  title: string;
  notes?: string | null;
  attachFiles: string;
  createdAt: string;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  poNumber?: string | null;
  contractReference?: string | null;
  siteId?: number | null;
  siteName?: string | null;
  serviceId?: number | null;
  serviceName?: string | null;
  servicePeriodFrom?: string | null;
  servicePeriodTo?: string | null;
  amountExclGst?: number;
  gstAmount?: number;
  totalInclGst?: number;
  amountPaid?: number;
  balance?: number;
  status?: string;
  displayStatus?: string;
  isOverdue?: boolean;
  clientVisible?: boolean;
  createdUser?: {
    fullName?: string;
    username?: string;
  };
};

type CompanyOption = {
  id: number;
  name?: string;
  companyName?: string;
};

type InvoiceSummary = {
  totalInvoiced: number;
  paid: number;
  outstanding: number;
  overdue: number;
  draftCount: number;
  dueThisMonth: number;
};

const EMPTY_SUMMARY: InvoiceSummary = {
  totalInvoiced: 0,
  paid: 0,
  outstanding: 0,
  overdue: 0,
  draftCount: 0,
  dueThisMonth: 0,
};

const STATUS_TABS: { key: InvoiceListTab; label: string }[] = [
  { key: 'all', label: 'All Invoices' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'outstanding', label: 'Outstanding' },
  { key: 'paid', label: 'Paid' },
  { key: 'overdue', label: 'Overdue' },
];

const INVOICE_SORT_FIELDS = new Set([
  'createdAt',
  'sender',
  'companyName',
  'title',
  'files',
  'invoiceNumber',
  'dueDate',
  'invoiceDate',
  'totalInclGst',
  'amountPaid',
  'status',
]);

function money(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function moneyLabel(n: unknown): string {
  return money(n).toLocaleString('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: 2,
  });
}

function invoiceColumnSortOrder(listSort: InvoiceListSort, field: string): SortOrder | undefined {
  if (listSort.orderBy !== field) return undefined;
  return listSort.orderValue === 'ASC' ? 'ascend' : 'descend';
}

function invoiceSenderLabel(r: InvoiceRow): string {
  return (
    String(r.createdUser?.fullName || '').trim() ||
    String(r.createdUser?.username || '').trim() ||
    '—'
  );
}

function companyLabel(c: CompanyOption): string {
  return String(c.name || c.companyName || '').trim() || `Company #${c.id}`;
}

function normalizeCompanyKey(name: string | undefined | null): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildCompanyCustomerMap(
  companies: CompanyOption[],
  users: Array<{
    id: number;
    customerInfo?: {
      companyId?: number | null;
      companyName?: string;
      company?: { id?: number; name?: string };
    };
  }>,
): Record<number, number> {
  const map: Record<number, number> = {};
  const nameToCompanyId = new Map<string, number>();
  for (const c of companies) {
    const key = normalizeCompanyKey(c.name || c.companyName);
    if (key) nameToCompanyId.set(key, +c.id);
  }
  for (const u of users) {
    let companyId = +(u.customerInfo?.companyId ?? u.customerInfo?.company?.id ?? 0);
    if (!companyId) {
      const key = normalizeCompanyKey(
        u.customerInfo?.companyName || u.customerInfo?.company?.name,
      );
      if (key) companyId = nameToCompanyId.get(key) || 0;
    }
    if (companyId && !map[companyId]) map[companyId] = +u.id;
  }
  return map;
}

function parseFileUrls(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function findCompanyIdForInvoice(
  row: InvoiceRow,
  companies: CompanyOption[],
  companyToCustomerId: Record<number, number>,
): number | undefined {
  const byCustomer = Object.entries(companyToCustomerId).find(
    ([, userId]) => +userId === +row.customerId,
  );
  if (byCustomer) return +byCustomer[0];
  const key = normalizeCompanyKey(row.companyName || row.customerName);
  if (!key) return undefined;
  return companies.find((c) => normalizeCompanyKey(c.name || c.companyName) === key)?.id;
}

function fileLabel(url: string): string {
  const parts = String(url).split('/');
  return decodeURIComponent(parts[parts.length - 1] || 'file');
}

function uploadListFromUrls(urls: string[]) {
  return urls.map((url, index) => ({
    uid: `file-${index}-${url}`,
    name: fileLabel(url),
    status: 'done' as const,
    url,
  }));
}

function statusTag(status?: string) {
  const key = String(status || 'unpaid').toLowerCase();
  const map: Record<string, { color: string; label: string }> = {
    draft: { color: 'default', label: 'Draft' },
    issued: { color: 'blue', label: 'Issued' },
    unpaid: { color: 'orange', label: 'Unpaid' },
    partially_paid: { color: 'gold', label: 'Part Paid' },
    paid: { color: 'green', label: 'Paid' },
    overdue: { color: 'red', label: 'Overdue' },
    disputed: { color: 'purple', label: 'Disputed' },
    credited: { color: 'cyan', label: 'Credited' },
    cancelled: { color: 'default', label: 'Cancelled' },
  };
  const meta = map[key] || { color: 'blue', label: key };
  return <Tag color={meta.color}>{meta.label}</Tag>;
}

async function openGeneratedInvoicePdf(row: InvoiceRow) {
  const invoiceId = +row.id;
  if (!invoiceId) return;
  const hide = message.loading('Generating PDF…', 0);
  try {
    const token = localStorage.getItem('id_token') || '';
    const apiBase = String(urlConfig.orderApiURL || '').replace(/\/+$/, '');
    const response = await fetch(`${apiBase}/v1/invoices/${invoiceId}/pdf`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      let msg = 'Could not generate PDF';
      try {
        const body = await response.json();
        if (body?.message) msg = body.message;
      } catch {
        /* ignore */
      }
      message.error(msg);
      return;
    }
    const blob = await response.blob();
    if (!blob || blob.size === 0) {
      message.error('Could not generate PDF');
      return;
    }
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    message.error((e as Error)?.message || 'Could not generate PDF');
  } finally {
    hide();
  }
}

const InvoicesPage: React.FC = () => {
  const dispatch = useDispatch();
  const isMobilePortrait = useMobilePortrait();
  const profileRaw = localStorage.getItem('profile');
  const profile = profileRaw ? JSON.parse(profileRaw) : null;
  const profileType = profile ? +profile.type : 0;
  const isAdmin = profileType === userType.ADMIN;
  const isCustomer = profileType === userType.CUSTOMER;
  const showInvoiceDeletedTabs = isAdmin || isCustomer;

  const [listTab, setListTab] = useState<InvoiceListTab>('all');
  const [registerListTab, setRegisterListTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);
  const isDeletedTab = showInvoiceDeletedTabs && registerListTab === 'deleted';
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [summary, setSummary] = useState<InvoiceSummary>(EMPTY_SUMMARY);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingRow, setEditingRow] = useState<InvoiceRow | null>(null);
  const [viewRow, setViewRow] = useState<InvoiceRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [companyToCustomerId, setCompanyToCustomerId] = useState<Record<number, number>>({});
  const [sites, setSites] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [fileUrls, setFileUrls] = useState<string[]>([]);
  const [uploadList, setUploadList] = useState<any[]>([]);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [filters, setFilters] = useState<InvoiceFilters>({
    keyword: '',
    startDate: '',
    endDate: '',
    companyName: '',
  });
  const [listSort, setListSort] = useState<InvoiceListSort>({
    orderBy: 'createdAt',
    orderValue: 'DESC',
  });
  const [pdfBusyId, setPdfBusyId] = useState<number | null>(null);
  const [uploadForm] = Form.useForm();
  const [filterForm] = Form.useForm();

  const handleOpenPdf = async (row: InvoiceRow) => {
    if (!row?.id || pdfBusyId === +row.id) return;
    setPdfBusyId(+row.id);
    try {
      await openGeneratedInvoicePdf(row);
    } finally {
      setPdfBusyId(null);
    }
  };

  const apiStatus = isDeletedTab
    ? 'deleted'
    : listTab === 'all'
      ? 'active'
      : listTab;

  const loadDeletedCount = useCallback(async () => {
    if (!showInvoiceDeletedTabs) return;
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.INVOICES}/deleted/count`,
        'GET',
        {
          keyword: filters.keyword,
          startDate: filters.startDate,
          endDate: filters.endDate,
          companyName: filters.companyName || undefined,
        },
      );
      setDeletedCount(+res?.data || 0);
    } catch {
      setDeletedCount(0);
    }
  }, [showInvoiceDeletedTabs, filters]);

  const loadSummary = useCallback(async () => {
    try {
      const res = await callAPIAsync(serviceType.COMMON, `${endPoint.INVOICES}/summary`, 'GET', {
        keyword: filters.keyword,
        startDate: filters.startDate,
        endDate: filters.endDate,
        companyName: filters.companyName || undefined,
        status: 'active',
      });
      if (res?.code === 1 && res.data) {
        setSummary({
          totalInvoiced: money(res.data.totalInvoiced),
          paid: money(res.data.paid),
          outstanding: money(res.data.outstanding),
          overdue: money(res.data.overdue),
          draftCount: +res.data.draftCount || 0,
          dueThisMonth: money(res.data.dueThisMonth),
        });
      }
    } catch {
      setSummary(EMPTY_SUMMARY);
    }
  }, [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(serviceType.COMMON, endPoint.INVOICES, 'GET', {
        page,
        limit,
        orderBy: listSort.orderBy,
        orderValue: listSort.orderValue,
        keyword: filters.keyword,
        startDate: filters.startDate,
        endDate: filters.endDate,
        companyName: filters.companyName || undefined,
        status: apiStatus,
      });
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not load invoices');
        setRows([]);
        setCount(0);
        return;
      }
      setRows(Array.isArray(res?.data?.rows) ? res.data.rows : []);
      setCount(+res?.data?.count || 0);
    } catch {
      message.error('Could not load invoices');
      setRows([]);
      setCount(0);
    } finally {
      setLoading(false);
    }
  }, [page, limit, filters, listSort, apiStatus]);

  useEffect(() => {
    if (showInvoiceDeletedTabs) void loadDeletedCount();
  }, [showInvoiceDeletedTabs, loadDeletedCount]);

  useEffect(() => {
    if (!loading && showInvoiceDeletedTabs) void loadDeletedCount();
  }, [loading, showInvoiceDeletedTabs, loadDeletedCount]);

  useEffect(() => {
    setPage(1);
  }, [listTab, registerListTab]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, loading]);

  const handleSearch = () => {
    const values = filterForm.getFieldsValue();
    const range = values.dateRange;
    const start = isMobilePortrait ? values.startDate : range?.[0];
    const end = isMobilePortrait ? values.endDate : range?.[1];
    const keyword = String(keywordDraft || '').trim();
    setKeywordDraft(keyword);
    setFilters({
      keyword,
      startDate: start ? moment(start).format('YYYY-MM-DD') : '',
      endDate: end ? moment(end).format('YYYY-MM-DD') : '',
      companyName: String(values.companyFilter || filters.companyName || '').trim(),
    });
    setPage(1);
  };

  const onTableChange = (pagination: any, _tableFilters: any, sorter: any, extra?: any) => {
    if (extra?.action === 'paginate') {
      setPage(pagination.current || 1);
      setLimit(pagination.pageSize || limit);
      return;
    }
    if (extra?.action !== 'sort') return;
    const colSorter = Array.isArray(sorter)
      ? [...sorter].reverse().find((s) => s?.order) ?? sorter[sorter.length - 1]
      : sorter;
    const field = String(colSorter?.key ?? '');
    if (!INVOICE_SORT_FIELDS.has(field)) return;
    setListSort({
      orderBy: field,
      orderValue: colSorter?.order === 'ascend' ? 'ASC' : 'DESC',
    });
    setPage(1);
  };

  const loadCompanies = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [companiesRes, usersRes, sitesRes] = await Promise.all([
        callAPIAsync(serviceType.COMMON, `${endPoint.COMPANIES}/options`, 'GET', null),
        callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', {
          type: userType.CUSTOMER,
          limit: 500,
          page: 1,
          keyword: '',
          orderBy: 'fullName',
          orderValue: 'ASC',
        }),
        callAPIAsync(serviceType.COMMON, `${endPoint.JOB_SITES}/getSites`, 'GET'),
      ]);
      if (companiesRes?.code !== 1) {
        setCompanies([]);
        setCompanyToCustomerId({});
        return;
      }
      const companyList = Array.isArray(companiesRes?.data) ? companiesRes.data : [];
      const users =
        usersRes?.code === 1 && Array.isArray(usersRes?.data?.rows) ? usersRes.data.rows : [];
      setCompanies(companyList);
      setCompanyToCustomerId(buildCompanyCustomerMap(companyList, users));
      setSites(Array.isArray(sitesRes?.data) ? sitesRes.data : []);
    } catch {
      setCompanies([]);
      setCompanyToCustomerId({});
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    if (!isCustomer) return;
    void (async () => {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.INVOICES}/markAllInvoicesOpened`,
        'PATCH',
        {},
      );
      if (res?.code === 1) {
        dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
      }
    })();
  }, [dispatch, isCustomer]);

  const companyOptions = useMemo(
    () =>
      companies
        .filter((c) => companyToCustomerId[+c.id])
        .sort((a, b) => companyLabel(a).localeCompare(companyLabel(b)))
        .map((c) => ({ value: c.id, label: companyLabel(c) })),
    [companies, companyToCustomerId],
  );

  const loadServicesForSite = async (siteId?: number) => {
    if (!siteId) {
      setServices([]);
      return;
    }
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.JOB_SITES}/getServicesBySite`,
      'GET',
      { siteId },
    );
    setServices(Array.isArray(res?.data) ? res.data : []);
  };

  const openCreate = () => {
    void loadCompanies();
    setModalMode('create');
    setEditingRow(null);
    uploadForm.resetFields();
    uploadForm.setFieldsValue({
      invoiceDate: moment(),
      dueDate: moment().add(14, 'days'),
      status: 'draft',
      clientVisible: true,
      amountExclGst: 0,
      gstAmount: 0,
      totalInclGst: 0,
      amountPaid: 0,
    });
    setFileUrls([]);
    setUploadList([]);
    setServices([]);
    setModalOpen(true);
  };

  const openEdit = (row: InvoiceRow) => {
    void loadCompanies();
    const urls = parseFileUrls(row.attachFiles);
    setModalMode('edit');
    setEditingRow(row);
    setFileUrls(urls);
    setUploadList(uploadListFromUrls(urls));
    if (row.siteId) void loadServicesForSite(+row.siteId);
    uploadForm.setFieldsValue({
      companyId: findCompanyIdForInvoice(row, companies, companyToCustomerId),
      title: row.title,
      notes: row.notes || '',
      invoiceNumber: row.invoiceNumber || `INV-${row.id}`,
      invoiceDate: row.invoiceDate ? moment(row.invoiceDate) : null,
      dueDate: row.dueDate ? moment(row.dueDate) : null,
      poNumber: row.poNumber || '',
      contractReference: row.contractReference || '',
      siteId: row.siteId || undefined,
      serviceId: row.serviceId ? String(row.serviceId) : undefined,
      servicePeriodFrom: row.servicePeriodFrom ? moment(row.servicePeriodFrom) : null,
      servicePeriodTo: row.servicePeriodTo ? moment(row.servicePeriodTo) : null,
      amountExclGst: money(row.amountExclGst),
      gstAmount: money(row.gstAmount),
      totalInclGst: money(row.totalInclGst),
      amountPaid: money(row.amountPaid),
      status: row.status || 'issued',
      clientVisible: row.clientVisible !== false,
    });
    setModalOpen(true);
  };

  const closeInvoiceModal = () => {
    setModalOpen(false);
    setEditingRow(null);
    setModalMode('create');
    uploadForm.resetFields();
    setFileUrls([]);
    setUploadList([]);
  };

  const uploadFile = async (options: any) => {
    const { onSuccess, onError, onProgress, file } = options;
    const raw = file as File;
    try {
      const response: any = await callAPIAsync(
        serviceType.COMMON,
        endPoint.UPLOAD_FILE,
        'POST',
        { file: raw },
        { onUploadProgress: (pct: number) => onProgress?.({ percent: pct }) },
        true,
      );
      if (response?.code === 1 && response?.data) {
        setFileUrls((prev) => [...prev, response.data]);
        onSuccess?.(response, raw);
        message.success(`${raw.name} uploaded`);
      } else {
        onError?.(new Error(response?.message || 'Upload failed'));
        message.error(response?.message || 'Upload failed');
      }
    } catch (e) {
      onError?.(e as Error);
      message.error('Upload failed');
    }
  };

  const recalcTotals = () => {
    const excl = money(uploadForm.getFieldValue('amountExclGst'));
    const gst = money(uploadForm.getFieldValue('gstAmount'));
    uploadForm.setFieldsValue({ totalInclGst: money(excl + gst) });
  };

  const onSave = async (issue: boolean) => {
    const values = await uploadForm.validateFields();
    const status = issue ? values.status === 'draft' ? 'issued' : values.status || 'issued' : values.status || 'draft';
    if (status !== 'draft' && !fileUrls.length && money(values.totalInclGst) <= 0) {
      message.warning('Upload an invoice file or enter an amount');
      return;
    }
    setSaving(true);
    try {
      const site = sites.find((s: any) => +s.id === +values.siteId);
      const service = services.find((s: any) => String(s.id) === String(values.serviceId));
      const payloadBase = {
        title: values.title,
        notes: values.notes || '',
        attachFiles: JSON.stringify(fileUrls),
        invoiceNumber: values.invoiceNumber || undefined,
        invoiceDate: values.invoiceDate ? moment(values.invoiceDate).format('YYYY-MM-DD') : undefined,
        dueDate: values.dueDate ? moment(values.dueDate).format('YYYY-MM-DD') : undefined,
        poNumber: values.poNumber || '',
        contractReference: values.contractReference || '',
        siteId: values.siteId || null,
        siteName: site?.name || site?.siteName || '',
        serviceId: values.serviceId ? +values.serviceId : null,
        serviceName: service?.name || service?.serviceName || '',
        servicePeriodFrom: values.servicePeriodFrom
          ? moment(values.servicePeriodFrom).format('YYYY-MM-DD')
          : null,
        servicePeriodTo: values.servicePeriodTo
          ? moment(values.servicePeriodTo).format('YYYY-MM-DD')
          : null,
        amountExclGst: money(values.amountExclGst),
        gstAmount: money(values.gstAmount),
        totalInclGst: money(values.totalInclGst),
        amountPaid: money(values.amountPaid),
        status,
        clientVisible: values.clientVisible !== false,
      };

      if (modalMode === 'edit' && editingRow) {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.INVOICES}/${editingRow.id}`,
          'PATCH',
          payloadBase,
        );
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not update invoice');
          return;
        }
        message.success(issue ? 'Invoice saved and issued' : 'Invoice updated');
        closeInvoiceModal();
        void load();
        void loadSummary();
        dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
        return;
      }

      const companyId = +values.companyId;
      const company = companies.find((c) => +c.id === companyId);
      const customerId = companyToCustomerId[companyId];
      if (!customerId) {
        message.error('No client account is linked to this company');
        return;
      }
      const companyName = company ? companyLabel(company) : '';
      const res = await callAPIAsync(serviceType.COMMON, endPoint.INVOICES, 'POST', {
        ...payloadBase,
        customerId,
        customerName: companyName,
        companyName,
      });
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save invoice');
        return;
      }
      message.success(issue ? 'Invoice issued to client' : 'Draft invoice saved');
      closeInvoiceModal();
      dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
      if (page !== 1) setPage(1);
      else {
        void load();
        void loadSummary();
      }
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: number) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.INVOICES}/${id}`,
      'DELETE',
      null,
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete');
      return;
    }
    message.success(
      isDeletedTab && isAdmin
        ? 'Invoice permanently deleted'
        : isDeletedTab && isCustomer
          ? 'Invoice removed from Deleted'
          : 'Invoice moved to Deleted',
    );
    void load();
    void loadDeletedCount();
    void loadSummary();
    dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
  };

  const onRestore = async (id: number) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.INVOICES}/${id}/restore`,
      'PATCH',
      {},
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not restore');
      return;
    }
    message.success('Invoice restored');
    void load();
    void loadDeletedCount();
    void loadSummary();
    dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
  };

  const columns: ColumnsType<InvoiceRow> = [
    {
      title: 'Invoice No.',
      key: 'invoiceNumber',
      dataIndex: 'invoiceNumber',
      width: 120,
      sorter: true,
      sortOrder: invoiceColumnSortOrder(listSort, 'invoiceNumber'),
      render: (_: unknown, r: InvoiceRow) => r.invoiceNumber || `INV-${r.id}`,
    },
    {
      title: 'Customer',
      key: 'companyName',
      dataIndex: 'companyName',
      width: 180,
      ellipsis: true,
      sorter: true,
      sortOrder: invoiceColumnSortOrder(listSort, 'companyName'),
      render: (_: unknown, r: InvoiceRow) => r.companyName || r.customerName || '—',
    },
    {
      title: 'Due Date',
      key: 'dueDate',
      dataIndex: 'dueDate',
      width: 110,
      sorter: true,
      sortOrder: invoiceColumnSortOrder(listSort, 'dueDate'),
      render: (v: string) => (v ? moment(v).format(dateFormat) : '—'),
    },
    {
      title: 'Amount',
      key: 'totalInclGst',
      dataIndex: 'totalInclGst',
      width: 120,
      align: 'right',
      sorter: true,
      sortOrder: invoiceColumnSortOrder(listSort, 'totalInclGst'),
      render: (v: number) => moneyLabel(v),
    },
    {
      title: 'Balance',
      key: 'balance',
      width: 120,
      align: 'right',
      render: (_: unknown, r: InvoiceRow) =>
        moneyLabel(r.balance != null ? r.balance : money(r.totalInclGst) - money(r.amountPaid)),
    },
    {
      title: 'Status',
      key: 'status',
      width: 110,
      sorter: true,
      sortOrder: invoiceColumnSortOrder(listSort, 'status'),
      render: (_: unknown, r: InvoiceRow) => statusTag(r.displayStatus || r.status),
    },
    {
      title: 'Files',
      key: 'files',
      width: 160,
      render: (_: unknown, r: InvoiceRow) => {
        const urls = parseFileUrls(r.attachFiles);
        if (!urls.length) return '—';
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {urls.slice(0, 2).map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                <FileOutlined /> {fileLabel(url)}
              </a>
            ))}
            {urls.length > 2 ? <span>+{urls.length - 2} more</span> : null}
          </div>
        );
      },
    },
    ...(isAdmin || isCustomer
      ? [
          {
            title: 'Action',
            key: 'action',
            width: isDeletedTab ? 180 : isAdmin ? 200 : 160,
            fixed: 'right' as const,
            render: (_: unknown, r: InvoiceRow) => {
              return (
              <div style={{ display: 'flex', gap: 2, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
                <Tooltip title="View">
                  <Button type="link" icon={<EyeOutlined />} onClick={() => setViewRow(r)} />
                </Tooltip>
                {isAdmin && !isDeletedTab ? (
                  <Tooltip title="Edit">
                    <Button type="link" icon={<EditOutlined />} onClick={() => openEdit(r)} />
                  </Tooltip>
                ) : null}
                <Tooltip title="Generate PDF">
                  <Button
                    type="link"
                    icon={<FilePdfOutlined />}
                    loading={pdfBusyId === +r.id}
                    onClick={() => void handleOpenPdf(r)}
                    aria-label="Generate PDF"
                  >
                    PDF
                  </Button>
                </Tooltip>
                {isDeletedTab ? (
                  <Popconfirm title="Restore this invoice?" okText="Restore" onConfirm={() => onRestore(r.id)}>
                    <Button type="link" icon={<UndoOutlined />} />
                  </Popconfirm>
                ) : null}
                <Popconfirm
                  title={
                    isDeletedTab && isAdmin
                      ? 'Permanently delete this invoice?'
                      : 'Move this invoice to Deleted?'
                  }
                  okText={isDeletedTab && isAdmin ? 'Delete permanently' : 'Move to Deleted'}
                  onConfirm={() => onDelete(r.id)}
                >
                  <Button type="link" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </div>
              );
            },
          },
        ]
      : []),
  ];

  const tableScrollX = columns.reduce(
    (sum, col) => sum + (typeof col.width === 'number' ? col.width : 120),
    0,
  );

  const metrics: [string, string | number, string][] = [
    ['Total Invoiced', moneyLabel(summary.totalInvoiced), ''],
    ['Paid', moneyLabel(summary.paid), ''],
    ['Outstanding', moneyLabel(summary.outstanding), 'amber'],
    ['Overdue', moneyLabel(summary.overdue), 'red'],
    ['Draft Invoices', summary.draftCount, 'blue'],
    ['Due This Month', moneyLabel(summary.dueThisMonth), ''],
  ];

  const exclWatch = Form.useWatch('amountExclGst', uploadForm);
  const gstWatch = Form.useWatch('gstAmount', uploadForm);

  useEffect(() => {
    if (!modalOpen) return;
    const excl = money(exclWatch);
    const gst = money(gstWatch);
    const next = money(excl + gst);
    if (money(uploadForm.getFieldValue('totalInclGst')) !== next) {
      uploadForm.setFieldsValue({ totalInclGst: next });
    }
  }, [exclWatch, gstWatch, modalOpen, uploadForm]);

  return (
    <Layout title="Invoices">
      <div className="ast-page">
        <header className="ast-heading">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
            <span className="ast-emblem" aria-hidden>
              <FileTextOutlined />
            </span>
            <div>
              <h1>Invoices</h1>
              <p>Manage invoices, payments and customer billing records</p>
            </div>
          </div>
          {isAdmin && !isDeletedTab ? (
            <button type="button" className="ast-primary" onClick={openCreate}>
              <PlusOutlined /> Add Invoice
            </button>
          ) : null}
        </header>

        <section className="ast-metrics" aria-label="Invoice summary">
          {metrics.map(([label, value, tone]) => (
            <article key={label} className={`ast-metric ${tone}`.trim()}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </section>

        <nav className="ast-tabs" aria-label="Invoice sections">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={!isDeletedTab && listTab === tab.key ? 'active' : ''}
              onClick={() => {
                setRegisterListTab('active');
                setListTab(tab.key);
              }}
            >
              <FileTextOutlined /> {tab.label}
            </button>
          ))}
        </nav>

        <section className="ast-panel">
          <div className="ast-toolbar">
            <h2>{isDeletedTab ? 'Deleted' : STATUS_TABS.find((t) => t.key === listTab)?.label || 'Invoices'}</h2>
            <div className="ast-tools">
              <label className="ast-search">
                <SearchOutlined />
                <input
                  value={keywordDraft}
                  onChange={(e) => setKeywordDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearch();
                    }
                  }}
                  placeholder="Search invoice..."
                />
              </label>
              {isAdmin ? (
                <Select
                  allowClear
                  placeholder="All Companies"
                  style={{ minWidth: 180 }}
                  options={companyOptions}
                  value={
                    filters.companyName
                      ? companyOptions.find((o) => o.label === filters.companyName)?.value
                      : undefined
                  }
                  onChange={(value) => {
                    const label = companyOptions.find((o) => o.value === value)?.label || '';
                    setFilters((prev) => ({ ...prev, companyName: label }));
                    setPage(1);
                  }}
                  showSearch
                  optionFilterProp="label"
                />
              ) : null}
              <button type="button" onClick={handleSearch} disabled={loading}>
                <SearchOutlined /> Search
              </button>
            </div>
          </div>

          {showInvoiceDeletedTabs ? (
            <Tabs
              className="sv-s360-tabs"
              activeKey={registerListTab}
              onChange={(key) => setRegisterListTab(key as 'active' | 'deleted')}
              items={[
                { key: 'active', label: 'Invoices' },
                { key: 'deleted', label: `Deleted (${deletedCount})` },
              ]}
            />
          ) : null}

          <Form form={filterForm} layout="vertical" style={{ marginBottom: 12 }}>
            <Row gutter={[12, 8]}>
              {isMobilePortrait ? (
                <>
                  <Col xs={12}>
                    <Form.Item name="startDate" label="Start date" style={{ marginBottom: 0 }}>
                      <DatePicker style={{ width: '100%' }} format={dateFormat} />
                    </Form.Item>
                  </Col>
                  <Col xs={12}>
                    <Form.Item name="endDate" label="End date" style={{ marginBottom: 0 }}>
                      <DatePicker style={{ width: '100%' }} format={dateFormat} />
                    </Form.Item>
                  </Col>
                </>
              ) : (
                <Col xs={24} sm={12} md={10} lg={8}>
                  <Form.Item name="dateRange" label="Date range" style={{ marginBottom: 0 }}>
                    <RangePicker style={{ width: '100%' }} format={dateFormat} />
                  </Form.Item>
                </Col>
              )}
            </Row>
          </Form>

          {isMobilePortrait ? (
            <div>
              {loading ? (
                <div style={{ padding: 24, textAlign: 'center' }}>Loading…</div>
              ) : !rows.length ? (
                <Empty
                  description={isDeletedTab ? 'No deleted invoices.' : 'No invoices found'}
                  style={{ margin: '32px 0' }}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {rows.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        border: '1px solid #e8e8e8',
                        borderRadius: 10,
                        padding: '12px 14px',
                        background: '#fff',
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>
                        {r.invoiceNumber || `INV-${r.id}`} · {r.title || '—'}
                      </div>
                      <div style={{ fontSize: 13, color: '#595959', lineHeight: 1.5 }}>
                        <div>{r.companyName || r.customerName || '—'}</div>
                        <div>Due: {r.dueDate ? moment(r.dueDate).format(dateFormat) : '—'}</div>
                        <div>{moneyLabel(r.totalInclGst)} · Balance {moneyLabel(r.balance)}</div>
                        <div style={{ marginTop: 4 }}>{statusTag(r.displayStatus || r.status)}</div>
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <Button type="link" icon={<EyeOutlined />} onClick={() => setViewRow(r)}>
                          View
                        </Button>
                        {isAdmin && !isDeletedTab ? (
                          <Button type="link" icon={<EditOutlined />} onClick={() => openEdit(r)}>
                            Edit
                          </Button>
                        ) : null}
                        <Button
                          type="link"
                          icon={<FilePdfOutlined />}
                          loading={pdfBusyId === +r.id}
                          onClick={() => void handleOpenPdf(r)}
                        >
                          PDF
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 16, textAlign: 'center' }}>
                <Pagination
                  size="small"
                  current={page}
                  pageSize={limit}
                  total={count}
                  showSizeChanger
                  onChange={(p, ps) => {
                    setPage(p);
                    setLimit(ps);
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="ast-scroll ast-register-table-panel">
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                columns={columns}
                dataSource={rows}
                onChange={onTableChange}
                scroll={{ x: tableScrollX }}
                locale={{
                  emptyText: loading
                    ? 'Loading invoices…'
                    : isDeletedTab
                      ? 'No deleted invoices.'
                      : 'No invoices match your filters.',
                }}
                pagination={{
                  current: page,
                  pageSize: limit,
                  total: count,
                  showSizeChanger: true,
                  showTotal: (t) => `${t} invoice${t === 1 ? '' : 's'}`,
                }}
              />
            </div>
          )}
        </section>
      </div>

      <Modal
        className="s360-invoice-view-modal"
        title={
          <span className="s360-invoice-view-title">
            <FileTextOutlined />
            Invoice Details
          </span>
        }
        open={!!viewRow}
        onCancel={() => setViewRow(null)}
        width={720}
        centered
        destroyOnClose
        footer={null}
      >
        {viewRow ? (
          <>
            <div className="s360-invoice-view-body">
              <section className="s360-invoice-view-section">
                <header className="s360-invoice-view-section-head">
                  <FileTextOutlined />
                  Invoice Information
                </header>
                <div className="s360-invoice-view-section-body">
                  <div className="s360-invoice-view-grid">
                    <div className="s360-invoice-view-field">
                      <span className="label">Invoice No.</span>
                      <span className="value">
                        {viewRow.invoiceNumber || `INV-${viewRow.id}`}
                      </span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">
                        <CalendarOutlined /> Invoice date
                      </span>
                      <span className="value">
                        {viewRow.invoiceDate
                          ? moment(viewRow.invoiceDate).format(dateFormat)
                          : '—'}
                      </span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">Customer</span>
                      <span className="value">
                        {viewRow.companyName || viewRow.customerName || '—'}
                      </span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">
                        <CalendarOutlined /> Due date
                      </span>
                      <span className="value">
                        {viewRow.dueDate ? moment(viewRow.dueDate).format(dateFormat) : '—'}
                      </span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">Title</span>
                      <span className="value">{viewRow.title || '—'}</span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">
                        <FlagOutlined /> Status
                      </span>
                      <span className="value">
                        {statusTag(viewRow.displayStatus || viewRow.status)}
                      </span>
                    </div>
                    <div className="s360-invoice-view-field">
                      <span className="label">Sender</span>
                      <span className="value">{invoiceSenderLabel(viewRow)}</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="s360-invoice-view-section">
                <header className="s360-invoice-view-section-head">
                  <DollarOutlined />
                  Amounts
                </header>
                <div className="s360-invoice-view-section-body">
                  <div className="s360-invoice-view-amounts">
                    <div className="s360-invoice-view-amount-card">
                      <span className="label">Amount excl. GST</span>
                      <span className="value">{moneyLabel(viewRow.amountExclGst)}</span>
                    </div>
                    <div className="s360-invoice-view-amount-card">
                      <span className="label">GST</span>
                      <span className="value">{moneyLabel(viewRow.gstAmount)}</span>
                    </div>
                    <div className="s360-invoice-view-amount-card is-total">
                      <span className="label">Total</span>
                      <span className="value">{moneyLabel(viewRow.totalInclGst)}</span>
                    </div>
                    <div className="s360-invoice-view-amount-card">
                      <span className="label">Paid</span>
                      <span className="value">{moneyLabel(viewRow.amountPaid)}</span>
                    </div>
                  </div>
                  <div className="s360-invoice-view-balance">
                    <span>Balance</span>
                    <strong>
                      {moneyLabel(
                        viewRow.balance != null
                          ? viewRow.balance
                          : money(viewRow.totalInclGst) - money(viewRow.amountPaid),
                      )}
                    </strong>
                  </div>
                </div>
              </section>

              <section className="s360-invoice-view-section">
                <header className="s360-invoice-view-section-head">
                  <FormOutlined />
                  Notes
                </header>
                <div className="s360-invoice-view-section-body">
                  <p className="s360-invoice-view-notes">
                    {viewRow.notes?.trim() ? viewRow.notes : 'No notes.'}
                  </p>
                </div>
              </section>

              <section className="s360-invoice-view-section">
                <header className="s360-invoice-view-section-head">
                  <PaperClipOutlined />
                  Files
                </header>
                <div className="s360-invoice-view-section-body">
                  <div className="s360-invoice-view-files">
                    {parseFileUrls(viewRow.attachFiles).length ? (
                      parseFileUrls(viewRow.attachFiles).map((url) => (
                        <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                          <FileOutlined /> {fileLabel(url)}
                        </a>
                      ))
                    ) : (
                      <span className="empty">No files attached.</span>
                    )}
                  </div>
                </div>
              </section>
            </div>

            <div className="s360-invoice-view-footer">
              <Button
                className="s360-invoice-btn-ghost"
                icon={<FilePdfOutlined />}
                loading={pdfBusyId === +viewRow.id}
                onClick={() => void handleOpenPdf(viewRow)}
              >
                PDF
              </Button>
              <Button
                type="primary"
                className="s360-invoice-btn-primary"
                onClick={() => setViewRow(null)}
              >
                Close
              </Button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal
        className="s360-invoice-modal"
        title={modalMode === 'edit' ? 'Edit invoice' : 'Add Invoice'}
        open={modalOpen}
        onCancel={closeInvoiceModal}
        width={860}
        destroyOnClose
        maskClosable={false}
        closable
        centered
        footer={null}
      >
        <div className="s360-invoice-modal-body">
          <Form form={uploadForm} layout="vertical" requiredMark size="middle">
            {/* Preserve fields not shown in the compact chrome */}
            <Form.Item name="amountPaid" hidden>
              <InputNumber />
            </Form.Item>
            <Form.Item name="clientVisible" hidden valuePropName="checked">
              <Checkbox />
            </Form.Item>
            <Form.Item name="servicePeriodFrom" hidden>
              <DatePicker />
            </Form.Item>
            <Form.Item name="servicePeriodTo" hidden>
              <DatePicker />
            </Form.Item>

            <InvoiceFormSection title="Customer & Work" icon={<TeamOutlined />}>
              <Row gutter={[12, 0]}>
                <Col xs={24} md={8}>
                  {modalMode === 'edit' ? (
                    <Form.Item label="Customer company">
                      <Input
                        disabled
                        prefix={<BankOutlined />}
                        value={editingRow?.companyName || editingRow?.customerName || '—'}
                      />
                    </Form.Item>
                  ) : (
                    <Form.Item
                      name="companyId"
                      label="Customer company"
                      rules={[{ required: true, message: 'Select a company' }]}
                    >
                      <Select
                        showSearch
                        placeholder="Select company"
                        options={companyOptions}
                        suffixIcon={<BankOutlined />}
                        filterOption={(input, option) =>
                          String(option?.label ?? '')
                            .toLowerCase()
                            .includes(input.toLowerCase())
                        }
                      />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item name="siteId" label="Job site">
                    <Select
                      allowClear
                      showSearch
                      placeholder="Select job site"
                      optionFilterProp="label"
                      suffixIcon={<EnvironmentOutlined />}
                      options={sites.map((s: any) => ({
                        value: +s.id,
                        label: s.name || s.siteName || String(s.id),
                      }))}
                      onChange={(value) => {
                        uploadForm.setFieldsValue({ serviceId: undefined });
                        void loadServicesForSite(value);
                      }}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item name="serviceId" label="Service">
                    <Select
                      allowClear
                      showSearch
                      placeholder="Select service"
                      optionFilterProp="label"
                      suffixIcon={<AppstoreOutlined />}
                      options={services.map((s: any) => ({
                        value: String(s.id),
                        label: s.name || s.serviceName || String(s.id),
                      }))}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item name="invoiceNumber" label="Invoice number">
                    <Input prefix={<TagOutlined />} placeholder="INV-2026-001" maxLength={64} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={14}>
                  <Form.Item
                    name="title"
                    label="Description / title"
                    rules={[{ required: true, message: 'Enter a title' }]}
                  >
                    <Input
                      prefix={<FileTextOutlined />}
                      placeholder="e.g. Invoice June 2026"
                      maxLength={500}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </InvoiceFormSection>

            <InvoiceFormSection title="Dates & References" icon={<CalendarOutlined />}>
              <Row gutter={[12, 0]}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="invoiceDate" label="Invoice date" rules={[{ required: true }]}>
                    <DatePicker style={{ width: '100%' }} format={dateFormat} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="dueDate" label="Due date" rules={[{ required: true }]}>
                    <DatePicker style={{ width: '100%' }} format={dateFormat} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="poNumber" label="Purchase order number">
                    <Input prefix={<FileTextOutlined />} placeholder="Enter PO number" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="contractReference" label="Contract reference">
                    <Input prefix={<LinkOutlined />} placeholder="Enter contract reference" />
                  </Form.Item>
                </Col>
              </Row>
            </InvoiceFormSection>

            <InvoiceFormSection title="Amounts" icon={<DollarOutlined />}>
              <Row gutter={[12, 0]}>
                <Col xs={12} md={6}>
                  <Form.Item name="amountExclGst" label="Amount excluding GST">
                    <InputNumber
                      style={{ width: '100%' }}
                      min={0}
                      step={0.01}
                      precision={2}
                      onChange={recalcTotals}
                    />
                  </Form.Item>
                </Col>
                <Col xs={12} md={6}>
                  <Form.Item name="gstAmount" label="GST amount">
                    <InputNumber
                      style={{ width: '100%' }}
                      min={0}
                      step={0.01}
                      precision={2}
                      onChange={recalcTotals}
                    />
                  </Form.Item>
                </Col>
                <Col xs={12} md={6}>
                  <Form.Item name="totalInclGst" label="Total including GST" className="s360-invoice-total">
                    <InputNumber
                      style={{ width: '100%' }}
                      min={0}
                      step={0.01}
                      precision={2}
                      readOnly
                    />
                  </Form.Item>
                </Col>
                <Col xs={12} md={6}>
                  <Form.Item name="status" label="Status">
                    <Select
                      suffixIcon={<FlagOutlined />}
                      options={[
                        { value: 'draft', label: 'Draft' },
                        { value: 'issued', label: 'Issued / Unpaid' },
                        { value: 'partially_paid', label: 'Partially Paid' },
                        { value: 'paid', label: 'Paid' },
                        { value: 'disputed', label: 'Disputed' },
                        { value: 'credited', label: 'Credited' },
                        { value: 'cancelled', label: 'Cancelled' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </InvoiceFormSection>

            <InvoiceFormSection title="Notes & Documents" icon={<PaperClipOutlined />}>
              <Row gutter={[12, 0]} align="top">
                <Col xs={24} md={12}>
                  <Form.Item name="notes" label="Notes">
                    <Input.TextArea
                      rows={4}
                      maxLength={2000}
                      placeholder="Add notes, terms or other information..."
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="Attachments" className="s360-invoice-drop">
                    <Dragger
                      multiple
                      customRequest={uploadFile}
                      fileList={uploadList}
                      onChange={({ fileList }) => {
                        setUploadList(fileList);
                        const urls = fileList
                          .filter((f) => f.status === 'done')
                          .map((f) => String(f.url || f.response?.data || ''))
                          .filter(Boolean);
                        setFileUrls(urls);
                      }}
                      onRemove={(file) => {
                        const url = String(file.url || file.response?.data || '');
                        if (url) setFileUrls((prev) => prev.filter((item) => item !== url));
                        return true;
                      }}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                    >
                      <p className="ant-upload-drag-icon">
                        <InboxOutlined />
                      </p>
                      <p className="ant-upload-text">Drag & drop files here or click to browse</p>
                      <p className="ant-upload-hint">PDF, JPG, PNG, XLSX (max 10 MB)</p>
                    </Dragger>
                  </Form.Item>
                </Col>
              </Row>
            </InvoiceFormSection>
          </Form>
        </div>
        <div className="s360-invoice-modal-footer">
          <div className="s360-invoice-modal-actions">
            <Button className="s360-invoice-btn-ghost" icon={<CloseOutlined />} onClick={closeInvoiceModal}>
              Cancel
            </Button>
            <Button
              className="s360-invoice-btn-ghost"
              icon={<SaveOutlined />}
              loading={saving}
              onClick={() => void onSave(false)}
            >
              Save Draft
            </Button>
            <Button
              type="primary"
              className="s360-invoice-btn-primary"
              icon={<SendOutlined />}
              loading={saving}
              onClick={() => void onSave(true)}
            >
              Save & Issue
            </Button>
          </div>
        </div>
      </Modal>
    </Layout>
  );
};

export default InvoicesPage;
