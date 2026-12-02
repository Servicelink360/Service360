import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Button, Popconfirm, Progress, Space, Table, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { callAPIAsync } from '../../library/helpers/api';
import { TrainingAdminShell } from './trainingAdminShell';

type StaffRow = {
  id: number;
  label: string;
  count: number;
  started: number;
  finished: number;
  progressPercent: number;
};

const TrainingAdminStaffListPage: React.FC = () => {
  const history = useHistory();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [staffRes, assignRes] = await Promise.all([
        callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', { type: 2, limit: 500, page: 1 }),
        callAPIAsync(serviceType.COMMON, `${endPoint.TRAINING}/admin/assignments`, 'GET', null),
      ]);
      const staffRows = staffRes?.data?.rows || staffRes?.data || [];
      const assignments = assignRes?.code === 1 ? assignRes.data || [] : [];
      const nameById = new Map(
        (Array.isArray(staffRows) ? staffRows : []).map((u: any) => [
          +u.id,
          u.fullName || u.full_name || u.email || `Staff #${u.id}`,
        ]),
      );
      const byStaff = new Map<number, StaffRow & { progressSum: number }>();
      for (const assignment of assignments) {
        if (!assignment.staffId) continue;
        const id = +assignment.staffId;
        const started = assignment.startedAt ? 1 : 0;
        const finished = assignment.finishedAt ? 1 : 0;
        const percent = assignment.progressPercent || 0;
        const existing = byStaff.get(id);
        if (existing) {
          existing.count += 1;
          existing.started += started;
          existing.finished += finished;
          existing.progressSum += percent;
        } else {
          byStaff.set(id, {
            id,
            label: nameById.get(id) || assignment.staffName || `Staff #${id}`,
            count: 1,
            started,
            finished,
            progressSum: percent,
            progressPercent: 0,
          });
        }
      }
      setStaff(
        [...byStaff.values()].map((row) => ({
          id: row.id,
          label: row.label,
          count: row.count,
          started: row.started,
          finished: row.finished,
          progressPercent: row.count ? Math.round(row.progressSum / row.count) : 0,
        })),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((s) => s.label.toLowerCase().includes(q));
  }, [staff, query]);

  const removeAllModules = async (row: StaffRow) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/assignments`,
      'GET',
      null,
    );
    const mine = (res?.code === 1 ? res.data || [] : []).filter((a: any) => +a.staffId === row.id);
    if (!mine.length) {
      message.info('No modules assigned');
      return;
    }
    for (const assignment of mine) {
      const deleted = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TRAINING}/admin/assignments/${assignment.id}`,
        'DELETE',
        null,
      );
      if (deleted?.code !== 1) {
        message.error(deleted?.message || 'Could not remove modules');
        return;
      }
    }
    message.success('Modules removed');
    load();
  };

  const columns: ColumnsType<StaffRow> = [
    {
      title: 'Staff',
      dataIndex: 'label',
      render: (label, row) => (
        <button
          type="button"
          className="ast-icon"
          style={{ padding: 0, border: 0, background: 'transparent', color: '#166534', fontWeight: 600 }}
          onClick={() => history.push(`/training-admin/staff/${row.id}`)}
        >
          {label}
        </button>
      ),
    },
    {
      title: 'Modules',
      dataIndex: 'count',
      width: 110,
    },
    {
      title: 'Started',
      dataIndex: 'started',
      width: 110,
    },
    {
      title: 'Finished',
      dataIndex: 'finished',
      width: 110,
    },
    {
      title: 'Progress',
      dataIndex: 'progressPercent',
      width: 220,
      render: (percent) => <Progress percent={percent || 0} size="small" strokeColor="#188038" />,
    },
    {
      title: 'Action',
      width: 140,
      align: 'right' as const,
      render: (_, row) => (
        <Space
          size={4}
          className="new-reports-row-actions"
          style={{ width: '100%', justifyContent: 'flex-end' }}
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="link"
            size="small"
            className="ast-icon"
            icon={<EditOutlined />}
            aria-label="Edit"
            title="Edit"
            onClick={() => history.push(`/training-admin/staff/${row.id}?edit=1`)}
          />
          <Button
            type="link"
            size="small"
            className="ast-icon"
            icon={<EyeOutlined />}
            aria-label="View"
            title="View"
            onClick={() => history.push(`/training-admin/staff/${row.id}`)}
          />
          <Popconfirm
            title={`Remove all training modules from ${row.label}?`}
            okText="Delete"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
            onConfirm={() => removeAllModules(row)}
          >
            <Button
              type="link"
              danger
              size="small"
              className="ast-icon"
              icon={<DeleteOutlined />}
              aria-label="Delete"
              title="Delete"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <TrainingAdminShell
      active="staff"
      primaryLabel="New Assignment"
      onPrimary={() => history.push('/training-admin/staff/new')}
    >
      <section className="ast-panel">
        <div className="ast-toolbar">
          <h2>Staff</h2>
          <div className="ast-tools">
            <label className="ast-search">
              <SearchOutlined />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search staff..."
              />
            </label>
            <button type="button" onClick={() => void load()} disabled={loading}>
              <ReloadOutlined /> Refresh
            </button>
          </div>
        </div>
        <div className="ast-scroll ast-register-table-panel">
          <Table
            className="ast-register-table"
            rowKey="id"
            loading={loading}
            columns={columns}
            dataSource={visible}
            pagination={{ pageSize: 20 }}
            locale={{ emptyText: 'No staff have training yet. Use New to assign someone.' }}
            onRow={(row) => ({
              onClick: () => history.push(`/training-admin/staff/${row.id}`),
              style: { cursor: 'pointer' },
            })}
          />
        </div>
      </section>
    </TrainingAdminShell>
  );
};

export default TrainingAdminStaffListPage;
