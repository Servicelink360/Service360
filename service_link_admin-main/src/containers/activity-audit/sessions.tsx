import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { DesktopOutlined } from '@ant-design/icons';
import { Button, Input, Table, message } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import AuditChrome from './AuditChrome';
import { formatWhen, relativeWhen } from './format';

export default function ActivityAuditSessions() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ rows: [], total: 0 });

  const load = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/sessions', 'GET', { search: search || undefined, page, limit: 20 });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load active sessions');
      return;
    }
    setData(res.data);
  }, [search, page]);

  useEffect(() => { load(); }, [load]);

  const revoke = async (id: string) => {
    const res: any = await callAPIAsync(serviceType.COMMON, `v1/activity-audit/sessions/${id}/revoke`, 'POST', {});
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not revoke the session');
      return;
    }
    message.success('Session revoked');
    load();
  };

  const revokeUser = async (userId: number) => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/sessions/revoke-user', 'POST', { userId });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not revoke user sessions');
      return;
    }
    message.success('User sessions revoked');
    load();
  };

  return (
    <AuditChrome
      title="Active Sessions"
      subtitle={`Current authenticated sessions. Online means activity within ${Math.round((data.thresholdSeconds || 300) / 60)} minutes.`}
      icon={<DesktopOutlined />}
    >
        <div className="nr-toolbar-card s360-audit-filters">
          <Input.Search placeholder="Search user or IP" allowClear onSearch={(value) => { setPage(1); setSearch(value); }} style={{ maxWidth: 280 }} />
        </div>
        <div className="nr-list-table-panel">
        <Table
          rowKey="id"
          dataSource={data.rows}
          pagination={{ current: page, total: data.total, pageSize: 20, onChange: setPage }}
          columns={[
            { title: 'User', dataIndex: 'full_name' },
            { title: 'Device', render: (_: any, row: any) => `${row.browser || 'Unknown'} · ${row.operating_system || 'Unknown'}` },
            { title: 'Platform', dataIndex: 'platform' },
            { title: 'Created', dataIndex: 'created_at', render: (value) => formatWhen(value) },
            { title: 'Last active', dataIndex: 'last_active_at', render: (value) => relativeWhen(value) },
            { title: 'Expires', dataIndex: 'expires_at', render: (value) => formatWhen(value) },
            { title: 'Status', dataIndex: 'presence', render: (value) => <span className={`s360-audit-status ${value === 'online' ? 'online' : ''}`}><i />{value === 'online' ? 'Online' : 'Idle'}</span> },
            {
              title: 'Action',
              render: (_: any, row: any) => (
                <>
                  <Button type="link" onClick={() => revoke(row.id)}>Revoke</Button>
                  <Button type="link" onClick={() => revokeUser(row.user_id)}>Revoke all</Button>
                </>
              ),
            },
          ]}
        />
        </div>
    </AuditChrome>
  );
}
