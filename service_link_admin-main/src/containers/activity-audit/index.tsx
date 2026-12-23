import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import AuditChrome from './AuditChrome';
import {
  CalendarOutlined,
  FileTextOutlined,
  LoginOutlined,
  RiseOutlined,
  TeamOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { DatePicker, Select, message } from 'antd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ActivityTimeline from './ActivityTimeline';
import { RANGE_OPTIONS } from './format';

const { RangePicker } = DatePicker;

const TYPE_COLORS: Record<string, string> = {
  Staff: '#146438',
  Administrators: '#7dba8a',
  Customers: '#c5ddb8',
};

function rangeLabel(range: string) {
  return RANGE_OPTIONS.find((item) => item.value === range)?.label || 'Last 7 days';
}

function chartScale(maxValue: number) {
  const peak = Math.max(4, maxValue);
  const step = peak <= 10 ? 2 : peak <= 20 ? 5 : peak <= 40 ? 10 : Math.ceil(peak / 40) * 10;
  const niceMax = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let tick = 0; tick <= niceMax; tick += step) ticks.push(tick);
  return { niceMax, ticks };
}

function ActivityChart({ rows }: { rows: Array<{ label: string; count: number }> }) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(720);
  const height = 160;
  const pad = { top: 10, right: 10, bottom: 22, left: 28 };
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const update = () => setWidth(Math.max(280, Math.round(node.clientWidth || 720)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { niceMax, ticks } = chartScale(Math.max(0, ...rows.map((row) => row.count)));
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const points = rows.map((row, index) => {
    const x = pad.left + (rows.length === 1 ? innerW / 2 : (index / (rows.length - 1)) * innerW);
    const y = pad.top + innerH - (row.count / niceMax) * innerH;
    return { ...row, x, y };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = points.length
    ? `${pad.left},${pad.top + innerH} ${line} ${points[points.length - 1].x},${pad.top + innerH}`
    : '';

  return (
    <svg ref={ref} className="s360-audit-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="User activity chart">
      {ticks.map((tick) => {
        const y = pad.top + innerH - (tick / niceMax) * innerH;
        return (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#e5f3ea" />
            <text x={pad.left - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#4d6b5c">{tick}</text>
          </g>
        );
      })}
      {area ? <polygon points={area} fill="#e5f3ea" /> : null}
      {line ? <polyline points={line} fill="none" stroke="#146438" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {points.map((point) => (
        <g key={point.label + point.x}>
          <circle cx={point.x} cy={point.y} r="3.5" fill="#146438" />
          <text x={point.x} y={height - 6} textAnchor="middle" fontSize="11" fill="#4d6b5c">{point.label}</text>
        </g>
      ))}
    </svg>
  );
}

function Donut({ rows }: { rows: Array<{ type: string; count: number }> }) {
  const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
  let cursor = 0;
  const stops = rows.map((row) => {
    const start = cursor;
    const portion = total ? (Number(row.count || 0) / total) * 100 : 0;
    cursor += portion;
    return `${TYPE_COLORS[row.type] || '#146438'} ${start}% ${cursor}%`;
  });
  const background = total ? `conic-gradient(${stops.join(', ')})` : '#e5f3ea';
  return (
    <div className="s360-audit-donut-wrap">
      <div className="s360-audit-donut" style={{ background }}>
        <div className="s360-audit-donut-hole">
          <strong>{total}</strong>
        </div>
      </div>
      <ul className="s360-audit-legend">
        {rows.map((row) => (
          <li key={row.type}><i style={{ background: TYPE_COLORS[row.type] }} />{row.type}</li>
        ))}
      </ul>
    </div>
  );
}

const CARDS = [
  { key: 'totalUsers', label: 'Total users', icon: <TeamOutlined />, tone: 'green' },
  { key: 'activeUsersToday', label: 'Active users today', icon: <RiseOutlined />, tone: 'green' },
  { key: 'activeUsersWeek', label: 'Active users this week', icon: <RiseOutlined />, tone: 'green' },
  { key: 'successfulLogins', label: 'Successful logins', icon: <LoginOutlined />, tone: 'blue' },
  { key: 'failedLogins', label: 'Failed logins', icon: <WarningOutlined />, tone: 'red' },
  { key: 'activityEvents', label: 'Activity events', icon: <FileTextOutlined />, tone: 'green' },
];

export default function ActivityAuditOverview() {
  const [range, setRange] = useState('7d');
  const [custom, setCustom] = useState<any>(null);
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    const payload: any = { range };
    if (range === 'custom' && custom?.[0] && custom?.[1]) {
      payload.from = custom[0].toISOString();
      payload.to = custom[1].toISOString();
    }
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/overview', 'GET', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load activity overview');
      return;
    }
    setData(res.data);
  }, [range, custom]);

  useEffect(() => { load(); }, [load]);

  const chartRows = useMemo(() => data?.activityTrends || [], [data]);
  const typeRows = data?.activityByUserType || [
    { type: 'Staff', count: 0 },
    { type: 'Administrators', count: 0 },
    { type: 'Customers', count: 0 },
  ];

  return (
    <AuditChrome
      title="Activity & Audit"
      subtitle="Monitor user activity, application usage and security"
      icon={<FileTextOutlined />}
      action={(
        <div className="s360-audit-filters">
          <Select
            value={range}
            onChange={setRange}
            options={RANGE_OPTIONS}
            style={{ width: 168 }}
            suffixIcon={<CalendarOutlined />}
          />
          {range === 'custom' ? <RangePicker onChange={setCustom} /> : null}
        </div>
      )}
    >
        <section className="nr-s360-metrics" aria-label="Activity summary">
          {CARDS.map((card) => {
            const value = data?.[card.key];
            const shown = value == null ? '—' : Number(value).toLocaleString();
            return (
              <article className={`nr-s360-metric nr-s360-metric--${card.tone}`} key={card.key}>
                <span className="nr-s360-metric-icon">{card.icon}</span>
                <div>
                  <span className="nr-s360-metric-label">{card.label}</span>
                  <span className="nr-s360-metric-value">{shown}</span>
                </div>
              </article>
            );
          })}
        </section>

        <div className="nr-s360-panel s360-audit-chart-panel">
          <strong>User activity — {rangeLabel(range).toLowerCase()}</strong>
          {chartRows.length ? <ActivityChart rows={chartRows} /> : <p>No activity in this range.</p>}
        </div>

        <div className="s360-audit-split">
          <div className="nr-s360-panel">
            <strong>Activity by user type</strong>
            <Donut rows={typeRows} />
          </div>
          <div className="nr-s360-panel">
            <strong>Most used modules</strong>
            {(data?.mostUsedModules || []).map((row: any) => (
              <div className="s360-audit-module" key={row.module}>
                <div className="s360-audit-module-top">
                  <span>{row.module}</span>
                  <em>{row.percent || 0}%</em>
                </div>
                <div className="s360-audit-meter"><span style={{ width: `${row.percent || 0}%` }} /></div>
              </div>
            ))}
            {!data?.mostUsedModules?.length ? <p>No module activity in this range.</p> : null}
          </div>
        </div>

        <ActivityTimeline />
    </AuditChrome>
  );
}
