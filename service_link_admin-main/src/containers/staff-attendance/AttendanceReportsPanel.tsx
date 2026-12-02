import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import { dateServerFormat } from '@app/config/data.config';
import {
  exportReportCsv,
  exportReportExcel,
  printReportPdf,
} from '@app/containers/shared/module-reports/report-export';
import { reportError } from '@app/containers/shared/module-reports/report-toast';
import '@app/containers/shared/module-reports/module-reports.css';
import { formatAuDate, formatAuTime, momentAu } from '@app/library/helpers/australianDatetime';
import { formatHoursBetween, formatTotalSeconds } from '@app/library/helpers/duration';
import { message } from 'antd';
import moment from 'moment';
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

type SiteOpt = { id: number; name: string };
type StaffOpt = { id: number; fullName: string };

type Punch = {
  id: number;
  siteName: string;
  siteId: number;
  staffName: string;
  staffId: number;
  checkIn?: string;
  checkOut?: string;
  seconds: number;
};

const GROUPS: { id: string; label: string; reports: { type: string; label: string }[] }[] = [
  {
    id: 'overview',
    label: 'Overview',
    reports: [{ type: 'summary', label: 'Attendance Summary Report' }],
  },
  {
    id: 'hours',
    label: 'Hours & Presence',
    reports: [
      { type: 'by-staff', label: 'Hours by Staff' },
      { type: 'by-site', label: 'Hours by Site' },
      { type: 'daily', label: 'Daily Attendance Report' },
    ],
  },
  {
    id: 'exceptions',
    label: 'Exceptions',
    reports: [
      { type: 'open', label: 'Missing Check-out Report' },
      { type: 'detail', label: 'Sign-in / Sign-out Detail' },
    ],
  },
];

function labelize(key: string) {
  return String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function secondsBetween(checkIn?: string, checkOut?: string) {
  if (!checkIn || !checkOut) return 0;
  const a = moment(checkIn);
  const b = moment(checkOut);
  if (!a.isValid() || !b.isValid() || b.valueOf() <= a.valueOf()) return 0;
  return Math.floor((b.valueOf() - a.valueOf()) / 1000);
}

function mapPunch(raw: any): Punch {
  const job = raw.userDailyJob;
  const staff = job?.staff;
  return {
    id: raw.id,
    siteName: job?.site?.name ?? '—',
    siteId: +(job?.siteId ?? job?.site?.id ?? 0) || 0,
    staffName: staff?.fullName ?? '—',
    staffId: +(job?.staffId ?? staff?.id ?? 0) || 0,
    checkIn: raw.checkIn,
    checkOut: raw.checkOut,
    seconds: secondsBetween(raw.checkIn, raw.checkOut),
  };
}

type Props = {
  sites: SiteOpt[];
  staffs: StaffOpt[];
};

function normalizePeriod(from: string, to: string) {
  if (from && to && from > to) return { fromDate: to, toDate: from };
  return { fromDate: from, toDate: to };
}

function punchDay(checkIn?: string) {
  return momentAu(checkIn)?.format('YYYY-MM-DD') || '';
}

/** Format YYYY-MM-DD filter values without timezone day-shift. */
function formatFilterDay(ymd?: string) {
  if (!ymd) return '…';
  const m = moment(ymd, 'YYYY-MM-DD', true);
  return m.isValid() ? m.format('DD/MM/YYYY') : ymd;
}

const AttendanceReportsPanel: React.FC<Props> = ({ sites, staffs }) => {
  const [groupId, setGroupId] = useState('overview');
  const [reportType, setReportType] = useState('summary');
  const [siteId, setSiteId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [fromDate, setFromDate] = useState(moment().subtract(30, 'days').format('YYYY-MM-DD'));
  const [toDate, setToDate] = useState(moment().format('YYYY-MM-DD'));
  const [punches, setPunches] = useState<Punch[]>([]);
  const [loading, setLoading] = useState(false);

  const period = useMemo(() => normalizePeriod(fromDate, toDate), [fromDate, toDate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const start = period.fromDate ? moment(period.fromDate).format(dateServerFormat) : '';
      const end = period.toDate ? moment(period.toDate).format(dateServerFormat) : '';
      const res = await callAPIAsync(serviceType.COMMON, endPoint.USER_DAILY_JOBS, 'GET', {
        siteId: siteId ? +siteId : 0,
        staffId: staffId ? +staffId : 0,
        startDate: start,
        endDate: end,
        isTotalHours: 0,
        page: 1,
        limit: 5000,
        orderBy: 'items.checkIn',
        orderValue: 'DESC',
      });
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not load attendance');
        setPunches([]);
        return;
      }
      const rows = (res.data?.rows || []).map(mapPunch).filter((p: Punch) => {
        const day = punchDay(p.checkIn);
        if (!day) return false;
        if (period.fromDate && day < period.fromDate) return false;
        if (period.toDate && day > period.toDate) return false;
        return true;
      });
      setPunches(rows);
    } finally {
      setLoading(false);
    }
  }, [period.fromDate, period.toDate, siteId, staffId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const group = GROUPS.find((g) => g.id === groupId) || GROUPS[0];
    if (group?.reports?.[0]) setReportType(group.reports[0].type);
  }, [groupId]);

  const summary = useMemo(() => {
    const staffIds = new Set(punches.map((p) => p.staffId).filter(Boolean));
    const siteIds = new Set(punches.map((p) => p.siteId).filter(Boolean));
    const open = punches.filter((p) => p.checkIn && !p.checkOut).length;
    const closed = punches.filter((p) => p.checkIn && p.checkOut).length;
    const totalSeconds = punches.reduce((sum, p) => sum + p.seconds, 0);
    return {
      punches: punches.length,
      staff: staffIds.size,
      sites: siteIds.size,
      closed,
      open,
      totalSeconds,
      totalHoursLabel: formatTotalSeconds(totalSeconds),
    };
  }, [punches]);

  const hoursByStaff = useMemo(() => {
    const map = new Map<string, { label: string; seconds: number; punches: number }>();
    for (const p of punches) {
      const key = String(p.staffId || p.staffName);
      const prev = map.get(key) || { label: p.staffName, seconds: 0, punches: 0 };
      prev.seconds += p.seconds;
      prev.punches += 1;
      map.set(key, prev);
    }
    return [...map.values()]
      .sort((a, b) => b.seconds - a.seconds)
      .map((row) => ({
        label: row.label,
        count: Math.round((row.seconds / 3600) * 10) / 10,
        punches: row.punches,
        hours: formatTotalSeconds(row.seconds),
      }));
  }, [punches]);

  const hoursBySite = useMemo(() => {
    const map = new Map<string, { label: string; seconds: number; punches: number }>();
    for (const p of punches) {
      const key = String(p.siteId || p.siteName);
      const prev = map.get(key) || { label: p.siteName, seconds: 0, punches: 0 };
      prev.seconds += p.seconds;
      prev.punches += 1;
      map.set(key, prev);
    }
    return [...map.values()]
      .sort((a, b) => b.seconds - a.seconds)
      .map((row) => ({
        label: row.label,
        count: Math.round((row.seconds / 3600) * 10) / 10,
        punches: row.punches,
        hours: formatTotalSeconds(row.seconds),
      }));
  }, [punches]);

  const daily = useMemo(() => {
    const map = new Map<string, { label: string; seconds: number; punches: number; staff: Set<number> }>();
    for (const p of punches) {
      const day = punchDay(p.checkIn) || '—';
      const prev = map.get(day) || { label: day, seconds: 0, punches: 0, staff: new Set<number>() };
      prev.seconds += p.seconds;
      prev.punches += 1;
      if (p.staffId) prev.staff.add(p.staffId);
      map.set(day, prev);
    }
    return [...map.values()]
      .sort((a, b) => String(b.label).localeCompare(String(a.label)))
      .map((row) => ({
        label: row.label,
        count: Math.round((row.seconds / 3600) * 10) / 10,
        punches: row.punches,
        staff: row.staff.size,
        hours: formatTotalSeconds(row.seconds),
      }));
  }, [punches]);

  const report = useMemo(() => {
    const generatedAt = moment().format('DD MMM YYYY HH:mm');
    if (reportType === 'by-staff') {
      return {
        title: 'Hours by Staff',
        reportId: 'ATT-STAFF',
        generatedAt,
        columns: ['staff', 'punches', 'hours'],
        rows: hoursByStaff.map((row) => ({
          staff: row.label,
          punches: row.punches,
          hours: row.hours,
        })),
      };
    }
    if (reportType === 'by-site') {
      return {
        title: 'Hours by Site',
        reportId: 'ATT-SITE',
        generatedAt,
        columns: ['site', 'punches', 'hours'],
        rows: hoursBySite.map((row) => ({
          site: row.label,
          punches: row.punches,
          hours: row.hours,
        })),
      };
    }
    if (reportType === 'daily') {
      return {
        title: 'Daily Attendance Report',
        reportId: 'ATT-DAILY',
        generatedAt,
        columns: ['date', 'staff', 'punches', 'hours'],
        rows: daily.map((row) => ({
          date: row.label,
          staff: row.staff,
          punches: row.punches,
          hours: row.hours,
        })),
      };
    }
    if (reportType === 'open') {
      const rows = punches
        .filter((p) => p.checkIn && !p.checkOut)
        .map((p) => ({
          staff: p.staffName,
          site: p.siteName,
          dateIn: formatAuDate(p.checkIn),
          timeIn: formatAuTime(p.checkIn),
        }));
      return {
        title: 'Missing Check-out Report',
        reportId: 'ATT-OPEN',
        generatedAt,
        columns: ['staff', 'site', 'dateIn', 'timeIn'],
        rows,
      };
    }
    if (reportType === 'detail') {
      return {
        title: 'Sign-in / Sign-out Detail',
        reportId: 'ATT-DETAIL',
        generatedAt,
        columns: ['staff', 'site', 'dateIn', 'timeIn', 'dateOut', 'timeOut', 'hours'],
        rows: punches.map((p) => ({
          staff: p.staffName,
          site: p.siteName,
          dateIn: formatAuDate(p.checkIn),
          timeIn: formatAuTime(p.checkIn),
          dateOut: formatAuDate(p.checkOut),
          timeOut: formatAuTime(p.checkOut),
          hours: formatHoursBetween(p.checkIn, p.checkOut),
        })),
      };
    }
    return {
      title: 'Attendance Summary Report',
      reportId: 'ATT-SUMMARY',
      generatedAt,
      columns: ['metric', 'value'],
      rows: [
        { metric: 'Sign-in records', value: summary.punches },
        { metric: 'Staff with attendance', value: summary.staff },
        { metric: 'Sites covered', value: summary.sites },
        { metric: 'Completed shifts', value: summary.closed },
        { metric: 'Missing check-out', value: summary.open },
        { metric: 'Total hours', value: summary.totalHoursLabel },
      ],
    };
  }, [daily, hoursBySite, hoursByStaff, punches, reportType, summary]);

  const currentGroup = GROUPS.find((g) => g.id === groupId) || GROUPS[0];

  const profile = (() => {
    try {
      return JSON.parse(localStorage.getItem('profile') || 'null');
    } catch {
      return null;
    }
  })();

  const periodLabel = `${formatFilterDay(period.fromDate)} → ${formatFilterDay(period.toDate)}`;

  const exportPayload = {
    title: report.title,
    reportId: report.reportId,
    generatedAt: report.generatedAt,
    columns: report.columns,
    rows: report.rows,
    subtitle: `Period: ${periodLabel}`,
    summary: {
      punches: summary.punches,
      staff: summary.staff,
      sites: summary.sites,
      open: summary.open,
      totalHours: summary.totalHoursLabel,
    },
    filters: {
      site: siteId ? sites.find((s) => String(s.id) === siteId)?.name || siteId : 'All',
      staff: staffId ? staffs.find((s) => String(s.id) === staffId)?.fullName || staffId : 'All',
      fromDate: period.fromDate ? formatFilterDay(period.fromDate) : '',
      toDate: period.toDate ? formatFilterDay(period.toDate) : '',
    },
    generatedBy: profile?.id ? `USR-${profile.id}` : '—',
  };

  return (
    <div className="mr-panel">
      <div>
        <h2 style={{ margin: 0, color: '#073e29' }}>Attendance Reports</h2>
        <p style={{ margin: '4px 0 0', color: '#65756d' }}>
          Hours, site presence and exception analytics from live attendance records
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
          Job site
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">All sites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Staff
          <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">All staff</option>
            {staffs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          From date
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              const next = e.target.value;
              setFromDate(next);
              if (toDate && next && next > toDate) setToDate(next);
            }}
          />
        </label>
        <label>
          To date
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              const next = e.target.value;
              setToDate(next);
              if (fromDate && next && next < fromDate) setFromDate(next);
            }}
          />
        </label>
        <div className="mr-filter-actions">
          <button
            type="button"
            onClick={() => {
              setSiteId('');
              setStaffId('');
              setFromDate(moment().subtract(30, 'days').format('YYYY-MM-DD'));
              setToDate(moment().format('YYYY-MM-DD'));
            }}
          >
            Reset
          </button>
          <button type="button" className="primary" onClick={() => void load()}>
            Generate Report
          </button>
        </div>
      </div>
      <p style={{ margin: '0 0 8px', color: '#65756d', fontSize: 13 }}>
        Reporting period: <strong style={{ color: '#073e29' }}>{periodLabel}</strong>
      </p>

      {groupId === 'overview' ? (
        <>
          <div className="mr-metrics">
            <article className="mr-metric">
              <strong>{summary.punches}</strong>
              <span>Sign-in Records</span>
            </article>
            <article className="mr-metric">
              <strong>{summary.staff}</strong>
              <span>Staff Present</span>
            </article>
            <article className="mr-metric blue">
              <strong>{summary.sites}</strong>
              <span>Sites Covered</span>
            </article>
            <article className="mr-metric">
              <strong>{summary.closed}</strong>
              <span>Completed Shifts</span>
            </article>
            <article className="mr-metric amber">
              <strong>{summary.open}</strong>
              <span>Missing Check-out</span>
            </article>
            <article className="mr-metric">
              <strong>{summary.totalHoursLabel}</strong>
              <span>Total Hours</span>
            </article>
          </div>

          <div className="mr-charts">
            <div className="mr-chart-card">
              <h3>Hours by Staff</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={hoursByStaff.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" hide />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#146438" name="Hours" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mr-chart-card">
              <h3>Hours by Site</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={hoursBySite.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" hide />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#176a9c" name="Hours" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      ) : null}

      <div className="mr-toolbar">
        <div>
          <h2>{report.title || currentGroup?.label}</h2>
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
          <button type="button" onClick={() => exportReportCsv(exportPayload)} disabled={!report.rows.length}>
            CSV
          </button>
          <button type="button" onClick={() => exportReportExcel(exportPayload)} disabled={!report.rows.length}>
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
                  reportError((err as Error)?.message || 'Could not create the PDF', 'att-report-pdf-err');
                } finally {
                  hide();
                }
              })();
            }}
            disabled={!report.rows.length}
          >
            PDF
          </button>
        </div>
      </div>

      <div className="mr-table-wrap">
        {loading ? (
          <div className="mr-empty">Generating report…</div>
        ) : report.rows.length ? (
          <table>
            <thead>
              <tr>
                {report.columns.map((col) => (
                  <th key={col}>{labelize(col)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, idx) => (
                <tr key={idx}>
                  {report.columns.map((col) => (
                    <td key={col}>
                      {row[col] == null || row[col] === ''
                        ? '—'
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

export default AttendanceReportsPanel;
