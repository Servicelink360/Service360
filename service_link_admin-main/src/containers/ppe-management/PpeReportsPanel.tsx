import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  exportReportCsv,
  exportReportExcel,
  printReportPdf,
} from '@app/containers/shared/module-reports/report-export';
import { reportError } from '@app/containers/shared/module-reports/report-toast';
import '@app/containers/shared/module-reports/module-reports.css';
import { message } from 'antd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const GROUPS: { id: string; label: string; reports: { type: string; label: string }[] }[] = [
  {
    id: 'overview',
    label: 'Overview',
    reports: [{ type: 'inventory', label: 'PPE Inventory Report' }],
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    reports: [
      { type: 'inventory', label: 'PPE Inventory Report' },
      { type: 'low-stock', label: 'Low Stock Report' },
      { type: 'out-of-stock', label: 'Out of Stock Report' },
    ],
  },
  {
    id: 'allocations',
    label: 'Employee Allocations',
    reports: [
      { type: 'allocation', label: 'PPE Allocation Report' },
      { type: 'employee', label: 'Employee PPE Report' },
      { type: 'acknowledgement', label: 'PPE Acknowledgement Report' },
    ],
  },
  {
    id: 'inspections',
    label: 'Inspections & Compliance',
    reports: [
      { type: 'inspection', label: 'PPE Inspection Report' },
      { type: 'compliance', label: 'PPE Compliance Report' },
    ],
  },
  {
    id: 'expiry',
    label: 'Expiry & Replacement',
    reports: [
      { type: 'expiry', label: 'Expiry Report' },
      { type: 'damaged', label: 'Damaged PPE Report' },
      { type: 'replacement', label: 'PPE Replacement Report' },
    ],
  },
  {
    id: 'movements',
    label: 'Stock Movements',
    reports: [{ type: 'movement', label: 'Stock Movement Report' }],
  },
  {
    id: 'financial',
    label: 'Financial & Expenditure',
    reports: [{ type: 'expenditure', label: 'PPE Expenditure Report' }],
  },
];

function labelize(key: string) {
  return String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

const PIE_COLORS = ['#146438', '#176a9c', '#a4610b', '#a12626'];

const PpeReportsPanel: React.FC = () => {
  const [groupId, setGroupId] = useState('overview');
  const [reportType, setReportType] = useState('inventory');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('');
  const [employee, setEmployee] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [overview, setOverview] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const filters = useMemo(
    () => ({
      category: category || undefined,
      condition: condition || undefined,
      employee: employee || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
    }),
    [category, condition, employee, fromDate, toDate],
  );

  const loadOverview = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.PPE}/analytics/overview`,
      'GET',
      filters,
    );
    if (res?.code === 1) setOverview(res.data);
    else if (res?.code === 23) message.warning('PPE reports are available to administrators');
  }, [filters]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.PPE}/analytics/report`,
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
    const group = GROUPS.find((g) => g.id === groupId) || GROUPS[0];
    if (group?.reports?.[0]) setReportType(group.reports[0].type);
  }, [groupId]);

  const profile = (() => {
    try {
      return JSON.parse(localStorage.getItem('profile') || 'null');
    } catch {
      return null;
    }
  })();

  const exportPayload = {
    title: report?.title || 'PPE Report',
    reportId: report?.reportId,
    generatedAt: report?.generatedAt,
    columns: report?.columns || [],
    rows: report?.rows || [],
    summary: overview?.summary || {},
    filters: {
      category: category || 'All',
      condition: condition || 'All',
      employee: employee || 'All',
      fromDate: fromDate || '',
      toDate: toDate || '',
    },
    generatedBy: profile?.id ? `USR-${profile.id}` : '—',
  };

  const summary = overview?.summary || {};
  const currentGroup = GROUPS.find((g) => g.id === groupId) || GROUPS[0];
  const pieData = [
    { name: 'Allocated', value: summary.allocated || 0 },
    { name: 'Available', value: summary.availableStock || 0 },
  ];

  return (
    <div className="mr-panel">
      <div>
        <h2 style={{ margin: 0, color: '#073e29' }}>PPE Reports</h2>
        <p style={{ margin: '4px 0 0', color: '#65756d' }}>
          Stock, workforce safety and compliance analytics from live PPE records
        </p>
      </div>

      <div className="mr-groups">
        {GROUPS.map((g) => (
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
            {['Excellent', 'Good', 'Fair', 'Poor', 'Damaged', 'Unserviceable'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Employee
          <input
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
            placeholder="All employees"
          />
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
              setCategory('');
              setCondition('');
              setEmployee('');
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
              <strong>{summary.totalActiveUnits ?? 0}</strong>
              <span>Total Active PPE Units</span>
            </article>
            <article className="mr-metric">
              <strong>{summary.allocated ?? 0}</strong>
              <span>Allocated PPE</span>
            </article>
            <article className="mr-metric blue">
              <strong>{summary.availableStock ?? 0}</strong>
              <span>Available Stock</span>
            </article>
            <article className="mr-metric amber">
              <strong>{summary.lowStockItems ?? 0}</strong>
              <span>Low Stock Items</span>
            </article>
            <article className="mr-metric red">
              <strong>{summary.expiredUnits ?? 0}</strong>
              <span>Expired PPE Units</span>
            </article>
            <article className="mr-metric amber">
              <strong>{summary.inspectionsOverdue ?? 0}</strong>
              <span>Inspections Overdue</span>
            </article>
          </div>

          <div className="mr-charts">
            <div className="mr-chart-card">
              <h3>PPE Stock Distribution</h3>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={80} label>
                    {pieData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ textAlign: 'center', color: '#176438', fontWeight: 600 }}>
                Allocation rate {summary.allocationRate != null ? `${summary.allocationRate}%` : '—'}
              </div>
            </div>
            <div className="mr-chart-card">
              <h3>PPE Stock by Category</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={overview?.stockByCategory || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" hide />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#146438" />
                </BarChart>
              </ResponsiveContainer>
            </div>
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
                  reportError((err as Error)?.message || 'Could not create the PDF', 'ppe-report-pdf-err');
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
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row: any, idx: number) => (
                <tr key={idx}>
                  {(report.columns || []).map((col: string) => (
                    <td key={col}>
                      {row[col] == null || row[col] === ''
                        ? '—'
                        : typeof row[col] === 'boolean'
                          ? row[col]
                            ? 'Yes'
                            : 'No'
                          : String(row[col])}
                    </td>
                  ))}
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

export default PpeReportsPanel;
