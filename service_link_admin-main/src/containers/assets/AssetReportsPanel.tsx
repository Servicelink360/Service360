import { EditOutlined, EyeOutlined, FilePdfOutlined } from '@ant-design/icons';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  exportReportCsv,
  exportReportExcel,
  printReportPdf,
} from '@app/containers/shared/module-reports/report-export';
import { reportError, reportSuccess } from '@app/containers/shared/module-reports/report-toast';
import '@app/containers/shared/module-reports/module-reports.css';
import { Button, Space, Tooltip as AntTooltip, message } from 'antd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type Props = {
  isAdmin: boolean;
  isCustomer: boolean;
};

const GROUPS: { id: string; label: string; reports: { type: string; label: string }[] }[] = [
  {
    id: 'overview',
    label: 'Overview',
    reports: [{ type: 'inventory', label: 'Asset Inventory Report' }],
  },
  {
    id: 'inventory',
    label: 'Inventory & Condition',
    reports: [
      { type: 'inventory', label: 'Asset Inventory Report' },
      { type: 'condition', label: 'Asset Condition Report' },
      { type: 'warranty', label: 'Warranty Report' },
    ],
  },
  {
    id: 'maintenance',
    label: 'Maintenance & Faults',
    reports: [
      { type: 'maintenance', label: 'Maintenance Report' },
      { type: 'fault', label: 'Asset Fault Report' },
    ],
  },
  {
    id: 'inspections',
    label: 'Inspections & Compliance',
    reports: [
      { type: 'inspection', label: 'Inspection Report' },
      { type: 'compliance', label: 'Compliance Report' },
    ],
  },
  {
    id: 'allocations',
    label: 'Allocations & Movements',
    reports: [
      { type: 'allocation', label: 'Asset Allocation Report' },
      { type: 'movement', label: 'Asset Movement Report' },
    ],
  },
  {
    id: 'financial',
    label: 'Financial & Valuation',
    reports: [{ type: 'valuation', label: 'Asset Valuation Report' }],
  },
  {
    id: 'lifecycle',
    label: 'Lifecycle & Capital Planning',
    reports: [
      { type: 'lifecycle', label: 'Lifecycle Report' },
      { type: 'capital', label: 'Capital Planning Report' },
    ],
  },
  {
    id: 'disposal',
    label: 'Disposal',
    reports: [{ type: 'disposal', label: 'Disposal Report' }],
  },
];

const LIFECYCLE_EDIT_KEYS = [
  'usefulLife',
  'remainingLife',
  'priority',
  'plannedYear',
  'replacementCost',
  'capitalBudget',
  'purchaseCost',
  'bookValue',
  'disposalDate',
  'disposalMethod',
  'residualValue',
] as const;

const ASSET_EDIT_KEYS = ['name', 'condition', 'status', 'site', 'notes', 'warrantyExpiry'] as const;

const iconButtonStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 24,
  height: 24,
  padding: 0,
  lineHeight: 1,
};

function money(v: any) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function labelize(key: string) {
  return String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function displayCell(value: any) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function isEditableKey(key: string, reportType: string) {
  if ((ASSET_EDIT_KEYS as readonly string[]).includes(key)) return true;
  if (
    ['lifecycle', 'capital', 'disposal', 'valuation', 'warranty'].includes(reportType) &&
    (LIFECYCLE_EDIT_KEYS as readonly string[]).includes(key)
  ) {
    return true;
  }
  return false;
}

const AssetReportsPanel: React.FC<Props> = ({ isAdmin, isCustomer }) => {
  const groups = useMemo(
    () =>
      GROUPS.filter((g) => {
        if (isCustomer && (g.id === 'allocations' || g.id === 'financial')) return false;
        return true;
      }),
    [isCustomer],
  );
  const [groupId, setGroupId] = useState('overview');
  const [reportType, setReportType] = useState('inventory');
  const [ownershipScope, setOwnershipScope] = useState('all');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [overview, setOverview] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeRow, setActiveRow] = useState<any | null>(null);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);

  const filters = useMemo(
    () => ({
      ownershipScope: isAdmin ? ownershipScope : undefined,
      category: category || undefined,
      condition: condition || undefined,
      status: status || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
    }),
    [isAdmin, ownershipScope, category, condition, status, fromDate, toDate],
  );

  const loadOverview = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.ASSETS}/analytics/overview`,
      'GET',
      filters,
    );
    if (res?.code === 1) setOverview(res.data);
  }, [filters]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.ASSETS}/analytics/report`,
        'GET',
        { ...filters, reportType },
      );
      if (res?.code === 23) {
        message.warning('You do not have access to this report');
        setReport(null);
        return;
      }
      if (res?.code === 1) setReport(res.data);
      else message.error(res?.message || 'Could not generate report');
    } finally {
      setLoading(false);
    }
  }, [filters, reportType]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    const group = groups.find((g) => g.id === groupId) || groups[0];
    if (group?.reports?.[0]) setReportType(group.reports[0].type);
  }, [groupId, groups]);

  const profile = (() => {
    try {
      return JSON.parse(localStorage.getItem('profile') || 'null');
    } catch {
      return null;
    }
  })();

  const exportPayload = {
    title: report?.title || 'Asset Report',
    reportId: report?.reportId,
    generatedAt: report?.generatedAt,
    columns: report?.columns || [],
    rows: report?.rows || [],
    summary: overview?.summary || {},
    filters: {
      ownershipScope: isAdmin ? ownershipScope : '',
      category: category || 'All',
      condition: condition || 'All',
      status: status || 'All',
      fromDate: fromDate || '',
      toDate: toDate || '',
    },
    generatedBy: profile?.id ? `USR-${profile.id}` : '—',
  };

  const summary = overview?.summary || {};
  const currentGroup = groups.find((g) => g.id === groupId) || groups[0];
  const detailFields = (report?.columns || []) as string[];

  const openRow = (row: any, startEditing: boolean) => {
    if (!row?.id) {
      message.warning('This row cannot be opened');
      return;
    }
    setActiveRow(row);
    setDraft({ ...row });
    setEditing(Boolean(startEditing) && isAdmin);
  };

  const closeDetail = () => {
    setActiveRow(null);
    setDraft({});
    setEditing(false);
  };

  const setDraftField = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const saveDetail = async () => {
    if (!activeRow?.id || !isAdmin) return;
    setSaving(true);
    try {
      const assetPatch: Record<string, any> = {};
      if (draft.name != null) assetPatch.name = draft.name;
      if (draft.condition != null) assetPatch.condition = String(draft.condition).toLowerCase();
      if (draft.status != null) assetPatch.status = draft.status;
      if (draft.site != null) assetPatch.siteName = draft.site;
      if (draft.notes != null) assetPatch.notes = draft.notes;
      if (draft.warrantyExpiry != null) assetPatch.warrantyExpiry = draft.warrantyExpiry || null;

      if (Object.keys(assetPatch).length) {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ASSETS}/${activeRow.id}`,
          'PATCH',
          assetPatch,
        );
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not update asset');
          return;
        }
      }

      const needsLifecycle = LIFECYCLE_EDIT_KEYS.some(
        (key) => draft[key] != null && String(draft[key]) !== String(activeRow[key] ?? ''),
      );
      if (
        needsLifecycle ||
        ['lifecycle', 'capital', 'disposal', 'valuation', 'warranty'].includes(reportType)
      ) {
        const lifeRes = await callAPIAsync(serviceType.COMMON, `${endPoint.ASSETS}/lifecycle`, 'POST', {
          assetDbId: activeRow.id,
          assetId: activeRow.id,
          assetCode: draft.assetId || activeRow.assetId,
          assetName: draft.name || activeRow.name,
          usefulLife: draft.usefulLife ?? '',
          remainingLife: draft.remainingLife ?? '',
          priority: draft.priority ?? '',
          plannedYear: draft.plannedYear ?? '',
          replacementCost: draft.replacementCost ?? '',
          capitalBudget: draft.capitalBudget ?? '',
          purchaseCost: draft.purchaseCost ?? '',
          bookValue: draft.bookValue ?? '',
          disposalDate: draft.disposalDate ?? '',
          disposalMethod: draft.disposalMethod ?? '',
          residualValue: draft.residualValue ?? '',
          condition: draft.condition || activeRow.condition,
        });
        if (lifeRes?.code !== 1) {
          message.error(lifeRes?.message || 'Could not update lifecycle');
          return;
        }
      }

      reportSuccess('Report updated successfully', 'asset-report-save-ok');
      setEditing(false);
      setActiveRow({ ...activeRow, ...draft });
      await loadReport();
      await loadOverview();
    } finally {
      setSaving(false);
    }
  };

  const rowPdfKey = (row: any) => String(row?.id ?? row?.assetId ?? row?.name ?? '');

  const generateRowPdf = async (row: any) => {
    const key = rowPdfKey(row);
    setPdfBusyKey(key);
    const hide = message.loading('Generating PDF…', 0);
    try {
      const titleBase = report?.title || 'Asset Report';
      const assetLabel = row.name || row.assetName || row.assetId || 'Asset';
      await printReportPdf({
        title: titleBase,
        subtitle: assetLabel,
        reportId: `AST-RPT-${row.id || key}-${Date.now()}`,
        generatedAt: new Date().toISOString(),
        columns: report?.columns || Object.keys(row).filter((k) => k !== 'id' && k !== 'recordId'),
        rows: [row],
        summary: {},
        filters: exportPayload.filters,
        generatedBy: exportPayload.generatedBy,
        pdfEndpoint: `${endPoint.ASSETS}/analytics/pdf`,
      });
    } catch (err) {
      reportError((err as Error)?.message || 'Could not create the PDF', 'asset-report-pdf-err');
    } finally {
      hide();
      setPdfBusyKey(null);
    }
  };

  const renderPdfCell = (row: any) => {
    const busy = pdfBusyKey === rowPdfKey(row);
    return (
      <AntTooltip title={busy ? 'Generating PDF…' : 'Open or download PDF'}>
        <Button
          type="link"
          size="small"
          icon={<FilePdfOutlined />}
          aria-label={busy ? 'Preparing PDF' : 'Open report PDF'}
          loading={busy}
          disabled={busy}
          style={iconButtonStyle}
            onClick={() => void generateRowPdf(row)}
        />
      </AntTooltip>
    );
  };

  const renderRowActions = (row: any) => (
    <Space
      size={4}
      wrap={false}
      className="new-reports-row-actions"
      style={{ width: '100%', justifyContent: 'space-evenly' }}
    >
      {isAdmin ? (
        <Button
          type="link"
          size="small"
          icon={<EditOutlined />}
          aria-label="Edit report"
          title="Edit"
          style={iconButtonStyle}
          onClick={() => openRow(row, true)}
        />
      ) : null}
      <Button
        type="link"
        size="small"
        icon={<EyeOutlined />}
        aria-label="View report"
        title="View report"
        style={iconButtonStyle}
        onClick={() => openRow(row, false)}
      />
    </Space>
  );

  if (activeRow) {
    return (
      <div className="mr-panel">
        <div className="mr-detail-bar">
          <Button onClick={closeDetail} style={{ marginRight: 'auto' }}>
            Back to reports
          </Button>
          <Button
            type="link"
            icon={<FilePdfOutlined />}
            loading={pdfBusyKey === rowPdfKey(draft)}
            disabled={pdfBusyKey === rowPdfKey(draft)}
            onClick={() => void generateRowPdf(draft)}
            style={{ fontSize: 13 }}
          >
            Download PDF
          </Button>
          {isAdmin && !editing ? (
            <Button type="primary" onClick={() => setEditing(true)}>
              Edit report
            </Button>
          ) : null}
          {isAdmin && editing ? (
            <>
              <Button
                onClick={() => {
                  setDraft({ ...activeRow });
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
              <Button type="primary" loading={saving} onClick={() => void saveDetail()}>
                Save
              </Button>
            </>
          ) : null}
        </div>

        <div className="mr-detail-doc">
          <div className="mr-detail-doc-head">
            <p className="mr-detail-eyebrow">{report?.title || 'Asset Report'}</p>
            <h2>{draft.name || draft.assetName || draft.assetId || 'Asset'}</h2>
            <p>
              {draft.assetId ? `Asset Id ${draft.assetId}` : null}
              {draft.assetId && draft.condition ? ' · ' : null}
              {draft.condition ? `Condition ${draft.condition}` : null}
            </p>
          </div>

          <div className="mr-detail-grid">
            {detailFields.map((key) => (
              <label key={key} className="mr-detail-field">
                <span>{labelize(key)}</span>
                {editing && isEditableKey(key, reportType) ? (
                  key === 'condition' ? (
                    <select
                      value={String(draft[key] ?? '')}
                      onChange={(e) => setDraftField(key, e.target.value)}
                    >
                      {['Excellent', 'Good', 'Fair', 'Poor', 'Unserviceable'].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : key === 'priority' ? (
                    <select
                      value={String(draft[key] ?? '')}
                      onChange={(e) => setDraftField(key, e.target.value)}
                    >
                      {['Low', 'Medium', 'High', 'Urgent'].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={draft[key] == null ? '' : String(draft[key])}
                      onChange={(e) => setDraftField(key, e.target.value)}
                    />
                  )
                ) : (
                  <strong>{displayCell(draft[key])}</strong>
                )}
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mr-panel">
      <div>
        <h2 style={{ margin: 0, color: '#073e29' }}>Asset Reports</h2>
        <p style={{ margin: '4px 0 0', color: '#65756d' }}>
          Asset performance, condition and lifecycle analytics from live records
        </p>
      </div>

      <div className="mr-groups">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            className={groupId === g.id ? 'active' : ''}
            onClick={() => setGroupId(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="mr-filters">
        {isAdmin ? (
          <label>
            Ownership
            <select value={ownershipScope} onChange={(e) => setOwnershipScope(e.target.value)}>
              <option value="all">All ownership types</option>
              <option value="internal">Internal Assets</option>
              <option value="client">Client Assets</option>
            </select>
          </label>
        ) : null}
        <label>
          Category
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="All categories"
          />
        </label>
        <label>
          Condition
          <select value={condition} onChange={(e) => setCondition(e.target.value)}>
            <option value="">All conditions</option>
            {['Excellent', 'Good', 'Fair', 'Poor', 'Unserviceable'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Operational</option>
            <option value="maintenance">Under Maintenance</option>
            <option value="retired">Out of Service</option>
            <option value="disposed">Disposed</option>
          </select>
        </label>
        <label>
          From date
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label>
          To date
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <div className="mr-filter-actions">
          <button
            type="button"
            onClick={() => {
              setOwnershipScope('all');
              setCategory('');
              setCondition('');
              setStatus('');
              setFromDate('');
              setToDate('');
            }}
          >
            Reset
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              void loadOverview();
              void loadReport();
            }}
          >
            Generate Report
          </button>
        </div>
      </div>

      {groupId === 'overview' ? (
        <>
          <div className="mr-metrics">
            <article className="mr-metric">
              <strong>{summary.totalAssets ?? 0}</strong>
              <span>Total Assets</span>
            </article>
            {overview?.financialsVisible ? (
              <article className="mr-metric">
                <strong>{money(summary.totalAssetValue)}</strong>
                <span>Total Asset Value</span>
              </article>
            ) : null}
            <article className="mr-metric amber">
              <strong>{summary.maintenanceOverdue ?? 0}</strong>
              <span>Maintenance Overdue</span>
            </article>
            <article className="mr-metric amber">
              <strong>{summary.inspectionsOverdue ?? 0}</strong>
              <span>Inspections Overdue</span>
            </article>
            <article className="mr-metric red">
              <strong>{summary.outOfService ?? 0}</strong>
              <span>Out of Service</span>
            </article>
            {overview?.financialsVisible ? (
              <article className="mr-metric blue">
                <strong>{money(summary.replacementBudget)}</strong>
                <span>Replacement Budget</span>
              </article>
            ) : null}
          </div>

          <div className="mr-charts">
            <div className="mr-chart-card">
              <h3>Asset Condition Overview</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={overview?.conditionOverview || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#146438" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {overview?.financialsVisible ? (
              <div className="mr-chart-card">
                <h3>Monthly Maintenance Expenditure</h3>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={overview?.monthlyMaintenanceExpenditure || []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip formatter={(v: any) => money(v)} />
                    <Bar dataKey="total" fill="#176a9c" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="mr-toolbar">
        <div>
          <h2>{report?.title || currentGroup?.label}</h2>
          <div className="mr-groups" style={{ marginTop: 8 }}>
            {(currentGroup?.reports || []).map((r) => (
              <button
                key={r.type}
                type="button"
                className={reportType === r.type ? 'active' : ''}
                onClick={() => setReportType(r.type)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mr-export">
          <button type="button" onClick={() => exportReportCsv(exportPayload)} disabled={!report}>
            CSV
          </button>
          <button type="button" onClick={() => exportReportExcel(exportPayload)} disabled={!report}>
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                const hide = message.loading('Generating PDF…', 0);
                try {
                  await printReportPdf({
                    ...exportPayload,
                    pdfEndpoint: `${endPoint.ASSETS}/analytics/pdf`,
                  });
                } catch (err) {
                  reportError((err as Error)?.message || 'Could not create the PDF', 'asset-report-pdf-err');
                } finally {
                  hide();
                }
              })();
            }}
            disabled={!report}
          >
            PDF
          </button>
        </div>
      </div>

      <div className="mr-table-wrap">
        {loading ? (
          <div className="mr-empty">Generating report…</div>
        ) : report?.rows?.length ? (
          <table>
            <thead>
              <tr>
                {(report.columns || []).map((col: string) => (
                  <th key={col}>{labelize(col)}</th>
                ))}
                <th style={{ textAlign: 'center', width: 56 }}>PDF</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row: any, idx: number) => (
                <tr key={row.id || idx}>
                  {(report.columns || []).map((col: string) => (
                    <td key={col}>{displayCell(row[col])}</td>
                  ))}
                  <td style={{ textAlign: 'center' }}>{renderPdfCell(row)}</td>
                  <td style={{ textAlign: 'right' }}>{renderRowActions(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mr-empty">No records for the selected filters.</div>
        )}
      </div>
    </div>
  );
};

export default AssetReportsPanel;
