import Layout from '@app/components/layout/Layout';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { useColorModeOptional } from '@app/context/ColorModeContext';
import { callAPIAsync } from '@app/library/helpers/api';
import useMobilePortrait from '@app/library/hooks/useMobilePortrait';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FilterOutlined,
  HistoryOutlined,
  SearchOutlined,
  TeamOutlined,
  UndoOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { Button, Checkbox, DatePicker, Empty, Modal, Popconfirm, Space, Spin, Table, Tabs, message } from 'antd';
import moment, { Moment } from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import styled from 'styled-components';
import '../assets/asset-register.css';

const { RangePicker } = DatePicker;

type Attendee = {
  userId: number;
  name: string;
  role: string;
  joinedAt: string;
  leftAt: string | null;
};

type MeetingRow = {
  id: number;
  hostName: string;
  startedAt: string;
  endedAt: string | null;
  attended: Attendee[];
};

const CardList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 4px 0 8px;
` as any;

const Card = styled.article`
  background: ${(p: any) => (p.$dark ? '#1e1e1e' : '#ffffff')};
  border: 1px solid ${(p: any) => (p.$dark ? '#525252' : '#dce5df')};
  border-radius: 12px;
  overflow: hidden;
` as any;

const CardHead = styled.div`
  padding: 14px 14px 12px;
  border-bottom: 1px solid ${(p: any) => (p.$dark ? '#404040' : '#dce5df')};
  background: ${(p: any) => (p.$dark ? '#1e1e1e' : '#f6faf7')};
` as any;

const CardTitle = styled.div`
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  color: ${(p: any) => (p.$dark ? '#ffffff' : '#073e29')};
` as any;

const CardSite = styled.div`
  margin-top: 6px;
  font-size: 14px;
  color: ${(p: any) => (p.$dark ? '#b0b0b0' : '#65756d')};
` as any;

const CardDetails = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  background: ${(p: any) => (p.$dark ? '#141414' : '#edf7ef')};
` as any;

const DetailRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  font-size: 14px;
  line-height: 1.4;
`;

const DetailLabel = styled.span`
  flex-shrink: 0;
  color: ${(p: any) => (p.$dark ? '#d0d6de' : '#34463e')};
  font-weight: 600;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
` as any;

const DetailValue = styled.span`
  text-align: right;
  color: ${(p: any) => (p.$dark ? '#ffffff' : '#172b25')};
  font-weight: 600;
  word-break: break-word;
` as any;

function sydney(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-AU', {
    timeZone: 'Australia/Sydney',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function personWhen(person: Attendee) {
  const who = `${person.name}${person.role ? ` (${person.role})` : ''}`;
  const span = person.leftAt
    ? `${sydney(person.joinedAt)} to ${sydney(person.leftAt)}`
    : `${sydney(person.joinedAt)} · still in the meeting`;
  return `${who} — ${span}`;
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 768px)').matches;
  });
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const update = () => setNarrow(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);
  return narrow;
}

const MeetingHistory: React.FC = () => {
  const history = useHistory();
  const narrow = useNarrow();
  const isMobilePortrait = useMobilePortrait();
  const { isDark } = useColorModeOptional();
  const dark = isDark && (isMobilePortrait || narrow);
  const [rows, setRows] = useState<MeetingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(!narrow);
  const [range, setRange] = useState<any>(null);
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [listTab, setListTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);
  const [editRow, setEditRow] = useState<MeetingRow | null>(null);
  const [editStarted, setEditStarted] = useState<Moment | null>(null);
  const [editEnded, setEditEnded] = useState<Moment | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const isDeletedTab = listTab === 'deleted';

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);
  const clearSelection = useCallback(() => setSelectedKeys([]), []);

  const selectedIds = useMemo(
    () =>
      selectedKeys
        .map((key) => Number(key))
        .filter((id) => Number.isFinite(id) && id > 0),
    [selectedKeys],
  );

  const loadDeletedCount = useCallback(async () => {
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.MEETINGS}/deleted/count`,
        'GET',
        null,
      );
      setDeletedCount(+res?.data?.count || 0);
    } catch {
      setDeletedCount(0);
    }
  }, []);

  const clearMeetings = () => {
    if (isDeletedTab) {
      Modal.confirm({
        title: 'Permanently delete all meetings in Deleted?',
        content: 'This permanently removes every meeting in Deleted and cannot be undone.',
        okText: 'Delete permanently',
        okType: 'danger',
        cancelText: 'Cancel',
        centered: true,
        onOk: async () => {
          const res = await callAPIAsync(
            serviceType.COMMON,
            `${endPoint.MEETINGS}/clear-deleted`,
            'PATCH',
            {},
          );
          if (!res || res.code !== 1) {
            message.error((res && res.message) || 'Could not clear deleted meetings');
            return Promise.reject();
          }
          message.success(
            res?.data?.clearedCount
              ? `Permanently deleted ${res.data.clearedCount} meeting${res.data.clearedCount === 1 ? '' : 's'}`
              : 'Deleted folder is already empty',
          );
          clearSelection();
          reload();
          void loadDeletedCount();
        },
      });
      return;
    }
    Modal.confirm({
      title: 'Move all meetings to Deleted?',
      content: 'You can restore them later from the Deleted tab.',
      okText: 'Move to Deleted',
      okType: 'danger',
      cancelText: 'Cancel',
      centered: true,
      onOk: async () => {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.MEETINGS_CLEAR, 'POST', {});
        if (!res || res.code !== 1) {
          message.error((res && res.message) || 'Could not move meetings to Deleted');
          return Promise.reject();
        }
        setRows([]);
        setNotice('');
        message.success('Meetings moved to Deleted');
        clearSelection();
        reload();
        void loadDeletedCount();
      },
    });
  };

  const openEdit = (meeting: MeetingRow) => {
    setEditRow(meeting);
    setEditStarted(meeting.startedAt ? moment(meeting.startedAt) : null);
    setEditEnded(meeting.endedAt ? moment(meeting.endedAt) : null);
  };

  const saveEdit = async () => {
    if (!editRow) return;
    if (!editStarted || !editStarted.isValid()) {
      message.error('Start time is required');
      return;
    }
    if (editEnded && editEnded.isValid() && editEnded.isBefore(editStarted)) {
      message.error('End time must be after start time');
      return;
    }
    setSaving(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.MEETINGS}/${editRow.id}`,
        'PATCH',
        {
          startedAt: editStarted.toISOString(),
          endedAt: editEnded && editEnded.isValid() ? editEnded.toISOString() : null,
        },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not update meeting');
        return;
      }
      message.success('Meeting updated');
      setEditRow(null);
      reload();
    } finally {
      setSaving(false);
    }
  };

  const softDeleteOne = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.MEETINGS}/${id}`,
      'DELETE',
      null,
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not move meeting to Deleted');
      return false;
    }
    return true;
  };

  const purgeOne = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.MEETINGS}/${id}/purge`,
      'DELETE',
      null,
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not permanently delete meeting');
      return false;
    }
    return true;
  };

  const restoreOne = async (id: number, opts?: { silent?: boolean }) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.MEETINGS}/${id}/restore`,
      'PATCH',
      {},
    );
    if (res?.code !== 1) {
      if (!opts?.silent) message.error(res?.message || 'Could not restore meeting');
      return false;
    }
    return true;
  };

  const deleteMeeting = async (meeting: MeetingRow) => {
    setBusyId(meeting.id);
    try {
      const ok = isDeletedTab
        ? await purgeOne(meeting.id)
        : await softDeleteOne(meeting.id);
      if (!ok) return;
      message.success(isDeletedTab ? 'Meeting permanently deleted' : 'Meeting moved to Deleted');
      clearSelection();
      reload();
      void loadDeletedCount();
    } finally {
      setBusyId(null);
    }
  };

  const restoreMeeting = async (meeting: MeetingRow) => {
    setBusyId(meeting.id);
    try {
      if (!(await restoreOne(meeting.id))) return;
      message.success('Meeting restored');
      clearSelection();
      reload();
      void loadDeletedCount();
    } finally {
      setBusyId(null);
    }
  };

  const bulkMoveToDeleted = async () => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedIds) {
        if (await softDeleteOne(id, { silent: true })) okCount += 1;
      }
      clearSelection();
      reload();
      void loadDeletedCount();
      message.success(
        okCount === 1 ? 'Meeting moved to Deleted' : `${okCount} meetings moved to Deleted`,
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkRestore = async () => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedIds) {
        if (await restoreOne(id, { silent: true })) okCount += 1;
      }
      clearSelection();
      reload();
      void loadDeletedCount();
      message.success(
        okCount === 1 ? 'Meeting restored' : `${okCount} meetings restored`,
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkPurge = async () => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of selectedIds) {
        if (await purgeOne(id, { silent: true })) okCount += 1;
      }
      clearSelection();
      reload();
      void loadDeletedCount();
      message.success(
        okCount === 1
          ? 'Meeting permanently deleted'
          : `${okCount} meetings permanently deleted`,
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const renderActions = (meeting: MeetingRow) => (
    <Space size={4}>
      {isDeletedTab ? (
        <button
          type="button"
          className="ast-icon"
          title="Restore"
          disabled={busyId === meeting.id}
          onClick={() => void restoreMeeting(meeting)}
        >
          <UndoOutlined />
        </button>
      ) : (
        <button
          type="button"
          className="ast-icon"
          title="Edit"
          disabled={busyId === meeting.id}
          onClick={() => openEdit(meeting)}
        >
          <EditOutlined />
        </button>
      )}
      <Popconfirm
        title={
          isDeletedTab
            ? `Permanently delete Team Meeting ${meeting.id}?`
            : `Move Team Meeting ${meeting.id} to Deleted?`
        }
        okText={isDeletedTab ? 'Delete permanently' : 'Move to Deleted'}
        okButtonProps={{ danger: true }}
        cancelText="Cancel"
        onConfirm={() => void deleteMeeting(meeting)}
      >
        <button
          type="button"
          className="ast-icon"
          title={isDeletedTab ? 'Delete permanently' : 'Move to Deleted'}
          disabled={busyId === meeting.id}
          style={{ color: '#b52c36' }}
        >
          <DeleteOutlined />
        </button>
      </Popconfirm>
    </Space>
  );

  useEffect(() => {
    clearSelection();
  }, [listTab, clearSelection]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const res = await callAPIAsync(serviceType.COMMON, endPoint.MEETINGS_HISTORY, 'GET', {
        deleted: isDeletedTab ? '1' : '0',
      });
      if (cancelled) return;
      if (!res || res.code !== 1 || !Array.isArray(res.data)) {
        setNotice((res && res.message) || 'Could not load meeting history');
        setRows([]);
        setLoading(false);
        return;
      }
      setRows(res.data);
      setNotice('');
      setLoading(false);
      void loadDeletedCount();
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, isDeletedTab, loadDeletedCount]);

  const rowSelection = {
    selectedRowKeys: selectedKeys,
    onChange: (keys: React.Key[]) => setSelectedKeys(keys),
    preserveSelectedRowKeys: false,
    selections: [Table.SELECTION_ALL, Table.SELECTION_INVERT, Table.SELECTION_NONE],
    getCheckboxProps: (record: MeetingRow) => ({
      disabled: !record?.id,
    }),
  };

  const toggleCardSelect = (id: number, checked: boolean) => {
    setSelectedKeys((prev) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((key) => Number(key) !== id);
    });
  };

  const filtered = useMemo(() => {
    const q = appliedKeyword.trim().toLowerCase();
    return rows.filter((meeting) => {
      if (range && range[0] && range[1]) {
        const started = moment(meeting.startedAt);
        if (
          started.isBefore(range[0].clone().startOf('day')) ||
          started.isAfter(range[1].clone().endOf('day'))
        ) {
          return false;
        }
      }
      if (!q) return true;
      const blob = [
        meeting.hostName,
        ...meeting.attended.flatMap((person) => [person.name, person.role]),
      ]
        .join(' ')
        .toLowerCase();
      return blob.includes(q);
    });
  }, [rows, range, appliedKeyword]);

  const bulkBar = (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 10,
      }}
    >
      <span style={{ color: '#65756d', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 10 }}>
        <Checkbox
          checked={filtered.length > 0 && selectedIds.length === filtered.length}
          indeterminate={selectedIds.length > 0 && selectedIds.length < filtered.length}
          disabled={!filtered.length || bulkBusy}
          onChange={(event) => {
            if (event.target.checked) {
              setSelectedKeys(filtered.map((row) => row.id));
            } else {
              clearSelection();
            }
          }}
        >
          {selectedIds.length
            ? `${selectedIds.length} selected`
            : '0 selected · choose rows for bulk actions'}
        </Checkbox>
      </span>
      <Space wrap>
        {isDeletedTab ? (
          <>
            <Popconfirm
              title={`Restore ${selectedIds.length} selected meeting${selectedIds.length === 1 ? '' : 's'}?`}
              okText="Restore"
              cancelText="Cancel"
              disabled={!selectedIds.length || bulkBusy}
              onConfirm={() => void bulkRestore()}
            >
              <Button
                icon={<UndoOutlined />}
                disabled={!selectedIds.length || bulkBusy}
                loading={bulkBusy}
              >
                Restore selected
                {selectedIds.length ? ` (${selectedIds.length})` : ''}
              </Button>
            </Popconfirm>
            <Popconfirm
              title={
                <span>
                  Permanently delete {selectedIds.length} selected meeting
                  {selectedIds.length === 1 ? '' : 's'}?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    This cannot be undone.
                  </div>
                </span>
              }
              okText="Delete permanently"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              disabled={!selectedIds.length || bulkBusy}
              onConfirm={() => void bulkPurge()}
            >
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled={!selectedIds.length || bulkBusy}
                loading={bulkBusy}
              >
                Delete permanently
                {selectedIds.length ? ` (${selectedIds.length})` : ''}
              </Button>
            </Popconfirm>
          </>
        ) : (
          <Popconfirm
            title={
              <span>
                Move {selectedIds.length} selected meeting
                {selectedIds.length === 1 ? '' : 's'} to Deleted?
                <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                  You can restore them later from the Deleted tab.
                </div>
              </span>
            }
            okText="Move to Deleted"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
            disabled={!selectedIds.length || bulkBusy}
            onConfirm={() => void bulkMoveToDeleted()}
          >
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!selectedIds.length || bulkBusy}
              loading={bulkBusy}
            >
              Move selected to Deleted
              {selectedIds.length ? ` (${selectedIds.length})` : ''}
            </Button>
          </Popconfirm>
        )}
      </Space>
    </div>
  );

  const metrics = useMemo(() => {
    const open = filtered.filter((m) => !m.endedAt).length;
    const ended = filtered.filter((m) => !!m.endedAt).length;
    const attendees = filtered.reduce((sum, m) => sum + (m.attended?.length || 0), 0);
    const hosts = new Set(filtered.map((m) => m.hostName).filter(Boolean)).size;
    return [
      ['Meetings', filtered.length, ''] as [string, number, string],
      ['Still open', open, 'amber'],
      ['Ended', ended, ''],
      ['Attendees', attendees, 'blue'],
      ['Hosts', hosts, ''],
      ['Deleted', deletedCount, 'blue'],
    ];
  }, [filtered, deletedCount]);

  const columns = [
    {
      title: 'Meeting',
      dataIndex: 'id',
      width: 160,
      render: (value: number) => `Team Meeting ${value}`,
    },
    {
      title: 'Started',
      dataIndex: 'startedAt',
      width: 190,
      render: (value: string) => sydney(value) || '—',
    },
    {
      title: 'Ended',
      dataIndex: 'endedAt',
      width: 190,
      render: (value: string | null) => (value ? sydney(value) : 'Still open'),
    },
    {
      title: 'Started by',
      dataIndex: 'hostName',
      width: 180,
      render: (value: string) => value || '—',
    },
    {
      title: 'Attended',
      key: 'attended',
      render: (_: unknown, meeting: MeetingRow) =>
        meeting.attended.length === 0 ? (
          'No one joined'
        ) : (
          <div>
            {meeting.attended.map((person) => (
              <div key={`${person.userId}-${person.joinedAt}`} style={{ marginBottom: 4 }}>
                {personWhen(person)}
              </div>
            ))}
          </div>
        ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      fixed: 'right' as const,
      align: 'center' as const,
      render: (_: unknown, meeting: MeetingRow) => renderActions(meeting),
    },
  ];

  const emptyText =
    notice ||
    (appliedKeyword || range
      ? 'No meetings match your search'
      : isDeletedTab
        ? 'No deleted meetings.'
        : 'No meetings yet');

  const runSearch = () => setAppliedKeyword(keyword);

  const renderCards = () => {
    if (loading) return <Spin style={{ display: 'block', margin: '32px auto' }} />;
    if (filtered.length === 0) return <Empty description={emptyText} style={{ margin: '32px 0' }} />;
    return (
      <CardList>
        {filtered.map((meeting) => (
          <Card key={meeting.id} $dark={dark}>
            <CardHead $dark={dark}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <Checkbox
                  checked={selectedKeys.includes(meeting.id)}
                  onChange={(event) => toggleCardSelect(meeting.id, event.target.checked)}
                  style={{ marginTop: 4 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <CardTitle $dark={dark}>{`Team Meeting ${meeting.id}`}</CardTitle>
                  <CardSite $dark={dark}>
                    {sydney(meeting.startedAt)} · Started by {meeting.hostName}
                  </CardSite>
                </div>
              </div>
            </CardHead>
            <CardDetails $dark={dark}>
              <DetailRow>
                <DetailLabel $dark={dark}>Ended</DetailLabel>
                <DetailValue $dark={dark}>
                  {meeting.endedAt ? sydney(meeting.endedAt) : 'Still open'}
                </DetailValue>
              </DetailRow>
              <DetailRow>
                <DetailLabel $dark={dark}>Attended</DetailLabel>
                <DetailValue $dark={dark}>
                  {meeting.attended.length === 0
                    ? 'No one joined'
                    : meeting.attended.map((person) => (
                        <div key={`${person.userId}-${person.joinedAt}`}>{personWhen(person)}</div>
                      ))}
                </DetailValue>
              </DetailRow>
              <DetailRow>
                <DetailLabel $dark={dark}>Actions</DetailLabel>
                <DetailValue $dark={dark}>{renderActions(meeting)}</DetailValue>
              </DetailRow>
            </CardDetails>
          </Card>
        ))}
      </CardList>
    );
  };

  return (
    <Layout title="Meeting history">
      <div className="ast-page">
        <header className="ast-heading">
          <div>
            <h1>Meeting history</h1>
            <p>Who joined each team meeting, when it started and when it ended</p>
          </div>
          <button type="button" className="ast-primary" onClick={() => history.push('/team-meeting')}>
            <VideoCameraOutlined /> Start meeting
          </button>
        </header>

        <section className="ast-metrics">
          {metrics.map(([label, value, tone]) => (
            <article key={label} className={`ast-metric ${tone}`.trim()}>
              <strong>{value}</strong>
              <span>{label}</span>
            </article>
          ))}
        </section>

        <nav className="ast-tabs" aria-label="Team meeting sections">
          <button type="button" onClick={() => history.push('/team-meeting')}>
            <VideoCameraOutlined /> Team Meeting
          </button>
          <button type="button" className="active">
            <HistoryOutlined /> Meeting history
          </button>
        </nav>

        <section className="ast-panel">
          <div className="ast-toolbar">
            <h2>{isDeletedTab ? 'Deleted' : 'History'}</h2>
            <div className="ast-tools">
              <label className="ast-search">
                <SearchOutlined />
                <input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      runSearch();
                    }
                  }}
                  placeholder="Search host or attendee..."
                />
              </label>
              {narrow ? (
                <button type="button" onClick={() => setFiltersOpen((open) => !open)}>
                  <FilterOutlined /> Filters
                </button>
              ) : null}
              <button type="button" onClick={runSearch} disabled={loading}>
                <SearchOutlined /> Search
              </button>
              <button type="button" onClick={() => clearMeetings()} disabled={loading || !rows.length}>
                <DeleteOutlined />
                {isDeletedTab ? 'Delete all permanently' : 'Move all to Deleted'}
              </button>
            </div>
          </div>

          <Tabs
            activeKey={listTab}
            onChange={(key) => setListTab(key as 'active' | 'deleted')}
            style={{ marginBottom: 8 }}
            items={[
              { key: 'active', label: 'History' },
              { key: 'deleted', label: `Deleted (${deletedCount})` },
            ]}
          />

          {filtersOpen || !narrow ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <RangePicker
                format="DD/MM/YYYY"
                value={range as any}
                onChange={(value) =>
                  setRange(value && value[0] && value[1] ? [value[0], value[1]] : null)
                }
                style={{ maxWidth: 320 }}
              />
            </div>
          ) : null}

          {bulkBar}

          <div className="ast-scroll ast-register-table-panel">
            {narrow ? (
              renderCards()
            ) : (
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                dataSource={filtered}
                columns={columns}
                rowSelection={rowSelection}
                size="middle"
                scroll={{ x: true }}
                locale={{ emptyText }}
                pagination={{ pageSize: 10, showSizeChanger: true }}
              />
            )}
          </div>

          {!narrow && !loading ? (
            <p style={{ margin: '12px 0 0', color: '#65756d', fontSize: 13 }}>
              <TeamOutlined /> {filtered.length} meeting{filtered.length === 1 ? '' : 's'}
              {' · '}
              <ClockCircleOutlined /> {filtered.filter((m) => !m.endedAt).length} open
              {' · '}
              <CheckCircleOutlined /> {filtered.filter((m) => !!m.endedAt).length} ended
            </p>
          ) : null}
        </section>
      </div>

      <Modal
        title={editRow ? `Edit Team Meeting ${editRow.id}` : 'Edit meeting'}
        open={!!editRow}
        onCancel={() => !saving && setEditRow(null)}
        onOk={() => void saveEdit()}
        okText="Save"
        confirmLoading={saving}
        destroyOnClose
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontWeight: 600, color: '#34463e' }}>Started</span>
            <DatePicker
              showTime
              format="DD/MM/YYYY HH:mm"
              value={editStarted as any}
              onChange={(value) => setEditStarted(value)}
              style={{ width: '100%' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontWeight: 600, color: '#34463e' }}>Ended</span>
            <DatePicker
              showTime
              format="DD/MM/YYYY HH:mm"
              value={editEnded as any}
              onChange={(value) => setEditEnded(value)}
              style={{ width: '100%' }}
              allowClear
              placeholder="Still open"
            />
          </label>
          {editRow ? (
            <p style={{ margin: 0, color: '#65756d', fontSize: 13 }}>
              Host: {editRow.hostName || '—'} · {editRow.attended.length} attendee
              {editRow.attended.length === 1 ? '' : 's'}
            </p>
          ) : null}
        </div>
      </Modal>
    </Layout>
  );
};

export default MeetingHistory;
