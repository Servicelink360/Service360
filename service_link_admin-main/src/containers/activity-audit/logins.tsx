import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { LoginOutlined } from '@ant-design/icons';
import { DatePicker, Input, Select, Table, message } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AuditChrome from './AuditChrome';
import { RANGE_OPTIONS, formatWhen } from './format';

const { RangePicker } = DatePicker;

export default function ActivityAuditLogins() {
  const location = useLocation();
  const userId = new URLSearchParams(location.search).get('userId') || '';
  const [range, setRange] = useState(userId ? '30d' : '7d');
  const [custom, setCustom] = useState<any>(null);
  const [result, setResult] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ rows: [], total: 0 });

  const load = useCallback(async () => {
    const payload: any = { range, result: result || undefined, search: search || undefined, userId: userId || undefined, page, limit: 20 };
    if (range === 'custom' && custom?.[0] && custom?.[1]) {
      payload.from = custom[0].toISOString();
      payload.to = custom[1].toISOString();
    }
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/logins', 'GET', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load login history');
      return;
    }
    setData(res.data);
  }, [range, custom, result, search, page, userId]);

  useEffect(() => { load(); }, [load]);

  return (
    <AuditChrome
      title="Login History"
      subtitle={userId ? `Successful and failed sign-in attempts for user #${userId}` : 'Successful and failed sign-in attempts'}
      icon={<LoginOutlined />}
    >
        <div className="nr-toolbar-card s360-audit-filters">
          <Select value={range} onChange={setRange} options={RANGE_OPTIONS} style={{ width: 160 }} />
          {range === 'custom' ? <RangePicker onChange={setCustom} /> : null}
          <Select value={result} onChange={setResult} style={{ width: 160 }} options={[{ value: '', label: 'All results' }, { value: 'success', label: 'Successful' }, { value: 'failed', label: 'Failed' }]} />
          <Input.Search placeholder="Search user or IP" allowClear onSearch={(value) => { setPage(1); setSearch(value); }} style={{ maxWidth: 240 }} />
        </div>
        <div className="nr-list-table-panel">
        <Table
          rowKey="id"
          dataSource={data.rows}
          pagination={{ current: page, total: data.total, pageSize: 20, onChange: setPage }}
          columns={[
            { title: 'When', dataIndex: 'created_at', render: (value) => formatWhen(value) },
            { title: 'User', render: (_: any, row: any) => row.full_name || row.username || 'Unknown' },
            { title: 'Result', dataIndex: 'success', render: (value) => (value ? 'Successful' : 'Failed') },
            { title: 'Reason', dataIndex: 'failure_reason', render: (value) => value || '—' },
            { title: 'IP address', dataIndex: 'ip_address' },
            { title: 'Browser', dataIndex: 'browser' },
            { title: 'System', dataIndex: 'operating_system' },
            { title: 'Device', dataIndex: 'device_type' },
            { title: 'Platform', dataIndex: 'platform' },
          ]}
        />
        </div>
    </AuditChrome>
  );
}
