import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { FileSearchOutlined } from '@ant-design/icons';
import { DatePicker, Input, Select, Table, message } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import AuditChrome from './AuditChrome';
import { RANGE_OPTIONS, formatWhen } from './format';

const { RangePicker } = DatePicker;

function valueText(value: unknown) {
  if (value == null) return '—';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return '—';
  }
}

export default function ActivityAuditRecords() {
  const [range, setRange] = useState('7d');
  const [custom, setCustom] = useState<any>(null);
  const [moduleName, setModuleName] = useState('');
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ rows: [], total: 0, timezone: 'Australia/Sydney' });

  const load = useCallback(async () => {
    const payload: any = { range, module: moduleName || undefined, action: action || undefined, search: search || undefined, page, limit: 20 };
    if (range === 'custom' && custom?.[0] && custom?.[1]) {
      payload.from = custom[0].toISOString();
      payload.to = custom[1].toISOString();
    }
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/audit', 'GET', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load the audit log');
      return;
    }
    setData(res.data);
  }, [range, custom, moduleName, action, search, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <AuditChrome
      title="Audit Log"
      subtitle="Business records created, edited, deleted, restored or approved"
      icon={<FileSearchOutlined />}
    >
        <div className="nr-toolbar-card s360-audit-filters">
          <Input.Search placeholder="Search audit log..." allowClear onSearch={(value) => { setPage(1); setSearch(value); }} style={{ maxWidth: 260 }} />
          <Select value={range} onChange={(value) => { setPage(1); setRange(value); }} options={RANGE_OPTIONS} style={{ width: 160 }} />
          {range === 'custom' ? <RangePicker onChange={setCustom} /> : null}
          <Select value={moduleName} onChange={(value) => { setPage(1); setModuleName(value); }} style={{ width: 180 }} options={[
            { value: '', label: 'All modules' },
            { value: 'Library', label: 'Library' },
            { value: 'Reports', label: 'Reports' },
            { value: 'Tasks', label: 'Tasks' },
            { value: 'Finance', label: 'Finance' },
            { value: 'Settings', label: 'Settings' },
            { value: 'Users & Roles', label: 'Users & Roles' },
          ]} />
          <Select value={action} onChange={(value) => { setPage(1); setAction(value); }} style={{ width: 160 }} options={[
            { value: '', label: 'All actions' },
            { value: 'create', label: 'Create' },
            { value: 'update', label: 'Update' },
            { value: 'delete', label: 'Delete' },
            { value: 'restore', label: 'Restore' },
            { value: 'export', label: 'Export' },
            { value: 'upload', label: 'Upload' },
          ]} />
        </div>
        <div className="nr-list-table-panel">
        <Table
          rowKey="id"
          dataSource={data.rows}
          pagination={{ current: page, total: data.total, pageSize: 20, onChange: setPage }}
          expandable={{
            rowExpandable: (row) => Boolean(row.previous_values || row.new_values),
            expandedRowRender: (row) => (
              <div className="s360-audit-values">
                <div><strong>Previous</strong><pre>{valueText(row.previous_values)}</pre></div>
                <div><strong>New</strong><pre>{valueText(row.new_values)}</pre></div>
              </div>
            ),
          }}
          columns={[
            { title: 'Event ID', dataIndex: 'id' },
            { title: 'When', dataIndex: 'created_at', render: (value) => formatWhen(value, data.timezone) },
            { title: 'User', dataIndex: 'full_name', render: (value, row) => value ? `${value}${row.user_id ? ` · ${row.user_id}` : ''}` : '—' },
            { title: 'Module', dataIndex: 'module' },
            { title: 'Action', dataIndex: 'action' },
            { title: 'Record', render: (_value, row) => row.record_name || row.record_id || '—' },
            { title: 'Result', dataIndex: 'result' },
          ]}
        />
        </div>
    </AuditChrome>
  );
}
