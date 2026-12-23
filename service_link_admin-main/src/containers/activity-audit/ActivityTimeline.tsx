import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { DatePicker, Input, Pagination, Select, message } from 'antd';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityIconFor, moduleLabel } from './activity-icons';
import { RANGE_OPTIONS, formatDateHeading, formatEventTime } from './format';
import { eventTitle, groupTimeline, groupTitle, recordNameOf } from './timeline-group';

const { RangePicker } = DatePicker;

const MODULES = [
  { value: '', label: 'All modules' },
  { value: 'Tasks', label: 'Tasks & Scheduling' },
  { value: 'Reports', label: 'Reports' },
  { value: 'Library', label: 'Library' },
  { value: 'Messages', label: 'Messages' },
  { value: 'Authentication', label: 'Sign-in' },
  { value: 'Camera', label: 'Camera' },
  { value: 'Finance', label: 'Finance' },
  { value: 'Settings', label: 'Settings' },
];

const ACTIONS = [
  { value: '', label: 'All actions' },
  { value: 'login', label: 'Login' },
  { value: 'logout', label: 'Logout' },
  { value: 'create', label: 'Create' },
  { value: 'update', label: 'Update' },
  { value: 'upload', label: 'Upload' },
  { value: 'file_upload', label: 'File upload' },
  { value: 'folder_create', label: 'Folder created' },
  { value: 'delete', label: 'Delete' },
  { value: 'restore', label: 'Restore' },
  { value: 'settings_change', label: 'Settings change' },
];

function valueText(value: unknown) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

function TimelineRow({
  row,
  timezone,
  nested,
}: {
  row: any;
  timezone: string;
  nested?: boolean;
}) {
  const icon = activityIconFor(row);
  const recordName = recordNameOf(row);
  const previous = valueText(row.previousValues);
  const next = valueText(row.newValues);
  return (
    <div className={`s360-timeline-row${nested ? ' nested' : ''}`}>
      <span className={`s360-timeline-icon ${icon.tone}`}>{icon.icon}</span>
      <div className="s360-timeline-copy">
        <b>
          {row.recordHref && !recordName ? <Link to={row.recordHref}>{eventTitle(row)}</Link> : eventTitle(row)}
          {row.recordHref && !recordName ? <ExternalLink size={13} aria-hidden /> : null}
        </b>
        {recordName && recordName !== eventTitle(row) ? (
          <small className="s360-timeline-record">
            {row.recordHref ? <Link to={row.recordHref}>{recordName}</Link> : recordName}
            {row.recordHref ? <ExternalLink size={13} aria-hidden /> : null}
          </small>
        ) : null}
        <small>
          {moduleLabel(row.module)}
          {' · '}
          User ID: {row.userId ? row.userId : '—'}
          {row.userType ? ` · ${row.userType}` : ''}
        </small>
        {previous || next ? (
          <small className="s360-timeline-values">
            {previous ? `Previous: ${previous}` : ''}
            {previous && next ? ' · ' : ''}
            {next ? `New: ${next}` : ''}
          </small>
        ) : null}
      </div>
      <time>{formatEventTime(row.createdAt || row.created_at, timezone)}</time>
      <span className="s360-timeline-chevron" aria-hidden />
    </div>
  );
}

export function ActivityTimelineList({
  rows,
  timezone,
  windowMinutes,
}: {
  rows: any[];
  timezone: string;
  windowMinutes?: number;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const sections = useMemo(() => {
    const grouped = groupTimeline(rows, windowMinutes);
    const out: Array<{ key: string; heading: string; groups: typeof grouped }> = [];
    for (const group of grouped) {
      const heading = formatDateHeading(group.items[0]?.createdAt || group.items[0]?.created_at, timezone);
      const last = out[out.length - 1];
      if (last && last.heading === heading) last.groups.push(group);
      else out.push({ key: heading, heading, groups: [group] });
    }
    return out;
  }, [rows, timezone, windowMinutes]);

  if (!rows.length) return <p>No activity in this range.</p>;

  return (
    <div className="s360-timeline">
      {sections.map((section) => (
        <section key={section.key} className="s360-timeline-day">
          <header>
            <strong>{section.heading}</strong>
            <span>Activity timeline</span>
          </header>
          {section.groups.map((group) => {
            const latest = group.items[0];
            const icon = activityIconFor(latest);
            const expandable = group.items.length > 1;
            const expanded = Boolean(open[group.key]);
            if (!expandable) {
              return <TimelineRow key={group.key} row={latest} timezone={timezone} />;
            }
            return (
              <div className="s360-timeline-group" key={group.key}>
                <button
                  type="button"
                  className="s360-timeline-row"
                  aria-expanded={expanded}
                  onClick={() => setOpen((current) => ({ ...current, [group.key]: !current[group.key] }))}
                >
                  <span className={`s360-timeline-icon ${icon.tone}`}>{icon.icon}</span>
                  <div className="s360-timeline-copy">
                    <b>
                      {groupTitle(group.items)}
                      <em>{group.items.length}</em>
                    </b>
                    <small>
                      {moduleLabel(latest.module)}
                      {' · '}
                      User ID: {latest.userId ? latest.userId : '—'}
                      {latest.userType ? ` · ${latest.userType}` : ''}
                    </small>
                  </div>
                  <time>{formatEventTime(latest.createdAt || latest.created_at, timezone)}</time>
                  <span className="s360-timeline-chevron" aria-hidden>
                    {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </span>
                </button>
                {expanded ? group.items.map((row) => (
                  <TimelineRow key={row.id} row={row} timezone={timezone} nested />
                )) : null}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export default function ActivityTimeline() {
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [action, setAction] = useState('');
  const [range, setRange] = useState('today');
  const [custom, setCustom] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<any[]>([]);
  const [data, setData] = useState<any>({ rows: [], total: 0, timezone: 'Australia/Sydney', groupWindowMinutes: 5 });

  const loadUsers = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/users', 'GET', { page: 1, limit: 100, sort: 'name', dir: 'asc' });
    if (res?.code === 1) setUsers(res.data?.rows || []);
  }, []);

  const load = useCallback(async () => {
    if (range === 'custom' && !(custom?.[0] && custom?.[1])) return;
    const payload: any = {
      search: search || undefined,
      userId: userId || undefined,
      module: moduleName || undefined,
      action: action || undefined,
      range,
      page,
      limit: 20,
      groupWindowMinutes: 5,
    };
    if (range === 'custom' && custom?.[0] && custom?.[1]) {
      payload.from = custom[0].toISOString();
      payload.to = custom[1].toISOString();
    }
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/timeline', 'GET', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load recent activity');
      return;
    }
    setData(res.data);
  }, [search, userId, moduleName, action, range, custom, page]);

  useEffect(() => { loadUsers(); }, [loadUsers]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="nr-s360-panel s360-timeline-panel">
      <div className="s360-timeline-heading">
        <div>
          <strong>Recent Activity</strong>
          <p>Monitor activity across your organisation</p>
        </div>
      </div>
      <div className="s360-timeline-filters">
        <Input.Search
          placeholder="Search activity..."
          allowClear
          onSearch={(value) => { setPage(1); setSearch(value); }}
        />
        <Select
          value={userId}
          onChange={(value) => { setPage(1); setUserId(value); }}
          options={[{ value: '', label: 'All users' }, ...users.map((row) => ({ value: String(row.id), label: `${row.name || 'User'} · ${row.id}` }))]}
        />
        <Select value={moduleName} onChange={(value) => { setPage(1); setModuleName(value); }} options={MODULES} />
        <Select value={action} onChange={(value) => { setPage(1); setAction(value); }} options={ACTIONS} />
        <Select value={range} onChange={(value) => { setPage(1); setRange(value); }} options={RANGE_OPTIONS} />
        {range === 'custom' ? <RangePicker onChange={(value) => { setPage(1); setCustom(value); }} /> : null}
      </div>
      <ActivityTimelineList rows={data.rows || []} timezone={data.timezone || 'Australia/Sydney'} windowMinutes={data.groupWindowMinutes || 5} />
      {data.total > 20 ? (
        <Pagination
          current={page}
          total={data.total}
          pageSize={20}
          onChange={setPage}
          style={{ marginTop: 12 }}
        />
      ) : null}
    </div>
  );
}
