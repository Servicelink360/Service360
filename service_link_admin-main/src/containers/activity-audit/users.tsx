import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { EyeOutlined, MoreOutlined, TeamOutlined } from '@ant-design/icons';
import { Dropdown, Input, Menu, Modal, Pagination, Select, Table, message } from 'antd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import AuditChrome from './AuditChrome';
import { relativeWhen } from './format';
import { ActivityTimelineList } from './ActivityTimeline';

function currentProfileId() {
  try {
    const raw = localStorage.getItem('profile');
    const profile = raw ? JSON.parse(raw) : null;
    return profile?.id ? Number(profile.id) : 0;
  } catch {
    return 0;
  }
}

export default function ActivityAuditUsers() {
  const history = useHistory();
  const profileId = useMemo(() => currentProfileId(), []);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('lastActive');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [data, setData] = useState<any>({ rows: [], total: 0 });
  const [historyRow, setHistoryRow] = useState<any>(null);
  const [historyPage, setHistoryPage] = useState(1);

  const load = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/users', 'GET', {
      search, type: type || undefined, page, limit: 20, sort, dir,
    });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load user activity');
      return;
    }
    setData(res.data);
  }, [search, type, page, sort, dir]);

  useEffect(() => { load(); }, [load]);

  const exportCsv = async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/users/export', 'GET', { search, type: type || undefined, sort, dir });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not export user activity');
      return;
    }
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = res.data.filename || 'user-activity.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const openHistory = async (id: number, nextPage = 1) => {
    const res: any = await callAPIAsync(serviceType.COMMON, `v1/activity-audit/users/${id}`, 'GET', { page: nextPage, limit: 20 });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load activity history');
      return;
    }
    setHistoryPage(nextPage);
    setHistoryRow(res.data);
  };

  const forceSignOut = (row: any) => {
    Modal.confirm({
      title: 'Force sign out',
      content: `Sign ${row.name || `user #${row.id}`} out of Service360? Their current session will stop working.`,
      okText: 'Force sign out',
      okButtonProps: { danger: true },
      onOk: async () => {
        const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/sessions/revoke-user', 'POST', { userId: row.id });
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not sign this user out');
          return;
        }
        message.success('User signed out');
        load();
      },
    });
  };

  return (
    <AuditChrome
      title="User Activity"
      subtitle="Last active, login count and what each user did"
      icon={<TeamOutlined />}
      action={<button type="button" className="nr-s360-primary" onClick={exportCsv}>Export</button>}
    >
        <div className="nr-toolbar-card s360-audit-filters">
          <Input.Search placeholder="Search users..." allowClear onSearch={(value) => { setPage(1); setSearch(value); }} style={{ maxWidth: 280 }} />
          <Select
            value={type}
            onChange={(value) => { setPage(1); setType(value); }}
            style={{ width: 180 }}
            options={[
              { value: '', label: 'All user types' },
              { value: '3', label: 'Admin' },
              { value: '2', label: 'Staff' },
              { value: '1', label: 'Customer' },
            ]}
          />
        </div>
        <div className="nr-list-table-panel">
        <Table
          rowKey="id"
          dataSource={data.rows}
          pagination={{ current: page, total: data.total, pageSize: 20 }}
          onChange={(pagination, _filters, sorter) => {
            const current = Array.isArray(sorter) ? sorter[0] : sorter;
            const field = String(current?.columnKey || current?.field || '');
            const order = current?.order;
            if (order && field) {
              const nextDir = order === 'ascend' ? 'asc' : 'desc';
              if (field !== sort || nextDir !== dir) setPage(1);
              else setPage(pagination.current || 1);
              setSort(field);
              setDir(nextDir);
              return;
            }
            if (field) {
              setSort('lastActive');
              setDir('desc');
              setPage(1);
              return;
            }
            setPage(pagination.current || 1);
          }}
          columns={[
            { title: 'User ID', dataIndex: 'id', key: 'id', sorter: true, sortOrder: sort === 'id' ? (dir === 'asc' ? 'ascend' : 'descend') : null, render: (value) => `#${value}` },
            { title: 'User', dataIndex: 'name', key: 'name', sorter: true, sortOrder: sort === 'name' ? (dir === 'asc' ? 'ascend' : 'descend') : null },
            { title: 'Type', dataIndex: 'type', key: 'type', sorter: true, sortOrder: sort === 'type' ? (dir === 'asc' ? 'ascend' : 'descend') : null },
            { title: 'Last active', dataIndex: 'lastActive', key: 'lastActive', sorter: true, sortOrder: sort === 'lastActive' ? (dir === 'asc' ? 'ascend' : 'descend') : null, render: (value) => relativeWhen(value) },
            {
              title: 'Last activity',
              dataIndex: 'lastActivity',
              key: 'lastActivity',
              sorter: true,
              sortOrder: sort === 'lastActivity' ? (dir === 'asc' ? 'ascend' : 'descend') : null,
              render: (value, row) => (
                <button type="button" className="s360-audit-last-activity" onClick={() => openHistory(row.id)}>
                  {value || 'No recorded actions yet'}
                </button>
              ),
            },
            { title: 'Logins', dataIndex: 'loginCount', key: 'logins', sorter: true, sortOrder: sort === 'logins' ? (dir === 'asc' ? 'ascend' : 'descend') : null },
            {
              title: 'Status',
              dataIndex: 'status',
              key: 'status',
              sorter: true,
              sortOrder: sort === 'status' ? (dir === 'asc' ? 'ascend' : 'descend') : null,
              render: (value) => (
                <span className={`s360-audit-status ${value === 'Recently active' ? 'recently-active' : ''}`}>
                  <i />
                  {value}
                </span>
              ),
            },
            {
              title: 'Action',
              align: 'right' as const,
              render: (_: any, row: any) => (
                <div className="s360-audit-actions">
                  <button
                    type="button"
                    className="s360-audit-action"
                    aria-label={`View activity for ${row.name || row.id}`}
                    title="View activity"
                    onClick={() => openHistory(row.id)}
                  >
                    <EyeOutlined />
                  </button>
                  <Dropdown
                    trigger={['click']}
                    overlay={(
                      <Menu>
                        <Menu.Item key="logins" onClick={() => history.push(`/activity-audit-logins?userId=${row.id}`)}>View Login History</Menu.Item>
                        <Menu.Item
                          key="signout"
                          danger
                          disabled={Number(row.id) === profileId}
                          onClick={() => forceSignOut(row)}
                        >
                          Force Sign Out
                        </Menu.Item>
                      </Menu>
                    )}
                  >
                    <button type="button" className="s360-audit-action" aria-label={`Actions for ${row.name || row.id}`}>
                      <MoreOutlined />
                    </button>
                  </Dropdown>
                </div>
              ),
            },
          ]}
        />
        </div>
        {historyRow ? (
          <div className="nr-s360-panel" style={{ marginTop: 14 }}>
            <strong>{historyRow.user?.name} activity history</strong>
            <p className="s360-audit-history-note">Reports uploaded, messages sent, photos, tasks and other actions.</p>
            <ActivityTimelineList
              rows={historyRow.activity || []}
              timezone={historyRow.timezone || data.timezone || 'Australia/Sydney'}
              windowMinutes={5}
            />
            {historyRow.total > 20 ? (
              <Pagination
                current={historyPage}
                total={historyRow.total}
                pageSize={20}
                onChange={(next) => openHistory(historyRow.user.id, next)}
                style={{ marginTop: 12 }}
              />
            ) : null}
          </div>
        ) : null}
    </AuditChrome>
  );
}
