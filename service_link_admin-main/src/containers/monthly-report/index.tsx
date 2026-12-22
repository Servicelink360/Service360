import Layout from '@app/components/layout/Layout';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  EyeOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  TeamOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { Button, DatePicker, Dropdown, Menu, Modal, Popconfirm, Switch, Table, Tabs, Tooltip, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import moment, { Moment } from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { userType } from '../../constants/statusUser';
import { callAPIAsync } from '../../library/helpers/api';
import { copyFileToLibrary, fetchAuthorizedBlob, librarySafeFileName } from '@app/library/helpers/copyToLibrary';
import '../marketing/monthlyReport.css';
import '../shared/directory-s360.css';
import { resolveReportPdfHref } from '../reports/new-reports-display-utils';
import MonthlyCustomerPack, { buildMonthlyDraft, MonthlyPack } from './MonthlyCustomerPack';
import { mergeMonthlyDraft } from './report-document';

type CustomerRow = {
  companyId: number;
  name: string;
  month: string;
  jobs: number;
  period: string;
  clientVisible: boolean;
};

type PublishedRow = {
  companyId: number;
  month: string;
  period: string;
};

const ReportEmblem: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

export default function MonthlyReportPage() {
  const profileRaw = localStorage.getItem('profile');
  const profile = profileRaw ? JSON.parse(profileRaw) : null;
  const isAdmin = +profile?.type === userType.ADMIN;
  const [month, setMonth] = useState<Moment | null>(null);
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [published, setPublished] = useState<PublishedRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [pack, setPack] = useState<MonthlyPack | null>(null);
  const [viewing, setViewing] = useState(false);
  const [startEditing, setStartEditing] = useState(false);
  const [unavailable, setUnavailable] = useState('');
  const [visibilityId, setVisibilityId] = useState<string | null>(null);
  const [copyTarget, setCopyTarget] = useState<CustomerRow | null>(null);
  const [copyMonth, setCopyMonth] = useState<Moment | null>(null);
  const [copying, setCopying] = useState(false);
  const [listTick, setListTick] = useState(0);
  const [listTab, setListTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);

  const monthKey = month ? month.format('YYYY-MM') : '';
  const pdfKeyOf = (companyId: number, reportMonth: string) => `${companyId}-${reportMonth}`;
  const isDeletedTab = listTab === 'deleted';

  const openCustomer = useCallback(
    async (companyId: number, reportMonth: string, edit = false) => {
      setLoading(true);
      const res = await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'GET', {
        companyId,
        month: reportMonth,
      });
      setLoading(false);
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not open the monthly report');
        if (!isAdmin) setUnavailable(res?.message || 'This monthly report is not available');
        setPack(null);
        setViewing(false);
        return;
      }
      setUnavailable('');
      setStartEditing(edit);
      setPack(res.data || null);
      setViewing(true);
    },
    [isAdmin],
  );

  const openPdf = useCallback(
    async (companyId: number, reportMonth: string) => {
      const busyKey = pdfKeyOf(companyId, reportMonth);
      setPdfBusyKey(busyKey);
      setLoading(true);
      const hide = message.loading('Generating PDF…', 0);
      try {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'GET', {
          companyId,
          month: reportMonth,
        });
        if (res?.code !== 1 || !res.data) {
          if (!isAdmin) setUnavailable(res?.message || 'This monthly report is not available');
          message.error(res?.message || 'Could not open the monthly report');
          return;
        }
        const draft = mergeMonthlyDraft(buildMonthlyDraft(res.data), res.data.edit);
        const pdf = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/pdf`, 'POST', {
          companyId,
          month: reportMonth,
          body: draft,
        });
        const href = resolveReportPdfHref(pdf?.data?.url);
        if (pdf?.code !== 1 || !href) {
          message.error(pdf?.message || 'Could not create the PDF');
          return;
        }
        setUnavailable('');
        window.open(href, '_blank', 'noopener,noreferrer');
      } catch (e) {
        message.error((e as Error)?.message || 'Could not create the PDF');
      } finally {
        hide();
        setLoading(false);
        setPdfBusyKey(null);
      }
    },
    [isAdmin],
  );

  const copyMonthlyToLibrary = useCallback(
    async (row: CustomerRow) => {
      const hide = message.loading('Copying to Library…', 0);
      try {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'GET', {
          companyId: row.companyId,
          month: row.month,
        });
        if (res?.code !== 1 || !res.data) {
          throw new Error(res?.message || 'Could not open the monthly report');
        }
        const draft = mergeMonthlyDraft(buildMonthlyDraft(res.data), res.data.edit);
        const pdf = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/pdf`, 'POST', {
          companyId: row.companyId,
          month: row.month,
          body: draft,
        });
        const href = resolveReportPdfHref(pdf?.data?.url);
        if (pdf?.code !== 1 || !href) {
          throw new Error(pdf?.message || 'Could not create the PDF');
        }
        const blob = await fetchAuthorizedBlob(href);
        const copied = await copyFileToLibrary({
          blob,
          fileName: librarySafeFileName(`Monthly report ${row.name} ${row.period || row.month}`, 'pdf'),
          folderName: 'Reports',
        });
        message.success(`Copied to Library / ${copied.folderName} / ${copied.fileName}`);
      } catch (e) {
        message.error((e as Error)?.message || 'Could not copy to Library');
      } finally {
        hide();
      }
    },
    [],
  );

  const loadCustomers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(true);
      const res = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/published`, 'GET');
      setLoading(false);
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not load monthly reports');
        setPublished([]);
        return;
      }
      setPublished(res.data || []);
      setUnavailable('');
      return;
    }
    setLoading(true);
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.MONTHLY_REPORTS}/customers`,
      'GET',
      {
        ...(monthKey ? { month: monthKey } : {}),
        ...(listTab === 'deleted' ? { deleted: 1 } : {}),
      },
    );
    setLoading(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load customers');
      setRows([]);
      return;
    }
    setRows(res.data || []);
    setDeletedCount(+res.deletedCount || 0);
  }, [isAdmin, monthKey, listTab]);

  useEffect(() => {
    if (viewing) return;
    void loadCustomers();
  }, [loadCustomers, viewing, listTick]);

  const setClientVisible = async (row: CustomerRow, clientVisible: boolean) => {
    const rowKey = `${row.companyId}-${row.month}`;
    setVisibilityId(rowKey);
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/visibility`, 'PUT', {
      companyId: row.companyId,
      month: row.month,
      clientVisible,
    });
    setVisibilityId(null);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not update client access');
      return;
    }
    setRows((current) => current.map((item) => (
      item.companyId === row.companyId && item.month === row.month ? { ...item, clientVisible } : item
    )));
    message.success(clientVisible ? 'Client can view this report' : 'Client cannot view this report');
  };

  const rowKeyOf = (row: CustomerRow) => `${row.companyId}-${row.month}`;

  const deleteReport = async (row: CustomerRow, permanent = false) => {
    setLoading(true);
    const res = await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'DELETE', {
      companyId: row.companyId,
      month: row.month,
      ...(permanent ? { permanent: 1 } : {}),
    });
    setLoading(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete the monthly report');
      return;
    }
    message.success(permanent ? 'Report permanently deleted' : 'Report moved to Deleted');
    setSelectedRowKeys((current) => current.filter((key) => key !== rowKeyOf(row)));
    setListTick((current) => current + 1);
  };

  const restoreReport = async (row: CustomerRow) => {
    setLoading(true);
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/restore`, 'PUT', {
      companyId: row.companyId,
      month: row.month,
    });
    setLoading(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not restore the monthly report');
      return;
    }
    message.success('Report restored');
    setSelectedRowKeys((current) => current.filter((key) => key !== rowKeyOf(row)));
    setListTick((current) => current + 1);
  };

  const applyToSelected = async (mode: 'delete' | 'purge' | 'restore') => {
    const chosen = rows.filter((row) => selectedRowKeys.includes(rowKeyOf(row)));
    if (!chosen.length) return;
    setLoading(true);
    for (const row of chosen) {
      const res = mode === 'restore'
        ? await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/restore`, 'PUT', {
          companyId: row.companyId,
          month: row.month,
        })
        : await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'DELETE', {
          companyId: row.companyId,
          month: row.month,
          ...(mode === 'purge' ? { permanent: 1 } : {}),
        });
      if (res?.code !== 1) {
        setLoading(false);
        message.error(res?.message || 'Could not update the selected reports');
        setListTick((current) => current + 1);
        return;
      }
    }
    setLoading(false);
    const count = chosen.length;
    message.success(
      mode === 'purge'
        ? `${count} report${count === 1 ? '' : 's'} permanently deleted`
        : mode === 'restore'
          ? `${count} report${count === 1 ? '' : 's'} restored`
          : `${count} report${count === 1 ? '' : 's'} moved to Deleted`,
    );
    setSelectedRowKeys([]);
    setListTick((current) => current + 1);
  };

  const confirmCopy = async () => {
    if (!copyTarget || !copyMonth) {
      message.error('Choose the month to copy to');
      return;
    }
    const sourceMonth = copyTarget.month;
    const targetMonth = copyMonth.format('YYYY-MM');
    if (targetMonth === sourceMonth) {
      message.error('Choose a different month');
      return;
    }
    setCopying(true);
    const res = await callAPIAsync(serviceType.COMMON, endPoint.MONTHLY_REPORTS, 'GET', {
      companyId: copyTarget.companyId,
      month: sourceMonth,
    });
    if (res?.code !== 1 || !res.data) {
      setCopying(false);
      message.error(res?.message || 'Could not copy the monthly report');
      return;
    }
    const draft = mergeMonthlyDraft(buildMonthlyDraft(res.data), res.data.edit);
    const targetStart = copyMonth.clone().startOf('month');
    draft.periodLabel = targetStart.format('MMMM YYYY');
    draft.periodRange = `${targetStart.format('DD/MM/YYYY')} to ${targetStart.clone().endOf('month').format('DD/MM/YYYY')}`;
    const copied = await callAPIAsync(serviceType.COMMON, `${endPoint.MONTHLY_REPORTS}/copy`, 'POST', {
      companyId: copyTarget.companyId,
      month: sourceMonth,
      targetMonth,
      body: draft,
    });
    setCopying(false);
    if (copied?.code !== 1) {
      message.error(copied?.message || 'Could not copy the monthly report');
      return;
    }
    message.success(`Copied to ${targetStart.format('MMMM YYYY')}. It is now in the list. Client view is off until you turn it on.`);
    setCopyTarget(null);
    setCopyMonth(null);
    setMonth(null);
    setListTick((current) => current + 1);
  };

  const adminMetrics = useMemo(() => {
    const jobsCompleted = rows.reduce((sum, row) => sum + (+row.jobs || 0), 0);
    const customers = new Set(rows.map((row) => row.companyId).filter((id) => +id > 0)).size;
    const visible = rows.filter((r) => r.clientVisible).length;

    if (isDeletedTab) {
      return [
        {
          label: 'Reports',
          value: rows.length,
          tone: 'green' as const,
          icon: <FileTextOutlined />,
        },
        {
          label: 'Customers',
          value: customers,
          tone: 'blue' as const,
          icon: <TeamOutlined />,
        },
        {
          label: 'Jobs completed',
          value: jobsCompleted,
          tone: 'neutral' as const,
          icon: <CheckCircleOutlined />,
        },
      ];
    }

    return [
      {
        label: month ? 'Reports this month' : 'Total reports',
        value: rows.length,
        tone: 'green' as const,
        icon: <FileTextOutlined />,
      },
      {
        label: 'Client visible',
        value: visible,
        tone: 'blue' as const,
        icon: <EyeOutlined />,
      },
      {
        label: 'Jobs completed',
        value: jobsCompleted,
        tone: 'green' as const,
        icon: <CheckCircleOutlined />,
      },
      {
        label: 'Customers',
        value: customers,
        tone: 'neutral' as const,
        icon: <TeamOutlined />,
      },
    ];
  }, [isDeletedTab, month, rows]);

  const clientMetrics = useMemo(
    () => [
      {
        label: 'Available reports',
        value: published.length,
        tone: 'green' as const,
        icon: <FileTextOutlined />,
      },
      {
        label: 'Months',
        value: new Set(published.map((row) => row.month).filter(Boolean)).size,
        tone: 'blue' as const,
        icon: <CalendarOutlined />,
      },
    ],
    [published],
  );

  const columns: ColumnsType<CustomerRow> = [
    {
      title: 'Customer',
      dataIndex: 'name',
      key: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name),
    },
    {
      title: 'Jobs completed',
      dataIndex: 'jobs',
      key: 'jobs',
      width: 160,
      sorter: (a, b) => a.jobs - b.jobs,
    },
    {
      title: 'Month',
      dataIndex: 'period',
      key: 'period',
      width: 160,
      sorter: (a, b) => a.month.localeCompare(b.month),
    },
    {
      title: 'Client view',
      key: 'clientVisible',
      width: 130,
      align: 'center',
      sorter: (a, b) => Number(a.clientVisible) - Number(b.clientVisible),
      render: (_, row) => (
        <Tooltip title={row.clientVisible ? 'Client can view this report' : 'Client cannot view this report'}>
          <Switch
            checked={row.clientVisible}
            loading={visibilityId === `${row.companyId}-${row.month}`}
            aria-label={row.clientVisible ? 'Client can view this report' : 'Client cannot view this report'}
            onChange={(checked) => void setClientVisible(row, checked)}
          />
        </Tooltip>
      ),
    },
    {
      title: 'Report file',
      key: 'reportPdf',
      width: 90,
      align: 'center',
      render: (_, row) => {
        const busy = pdfBusyKey === pdfKeyOf(row.companyId, row.month);
        return (
          <Tooltip
            title={busy ? 'Generating PDF…' : 'Open or download PDF'}
            overlayStyle={{ pointerEvents: 'none' }}
          >
            <button
              type="button"
              className="sv-s360-action-btn sv-s360-action-btn--view"
              aria-label="Open report PDF"
              disabled={busy}
              onClick={() => void openPdf(row.companyId, row.month)}
            >
              <FilePdfOutlined />
            </button>
          </Tooltip>
        );
      },
    },
    {
      title: 'Action',
      key: 'actions',
      width: 120,
      align: 'center',
      render: (_, row) => {
        const moreItems: React.ReactNode[] = [];
        if (!isDeletedTab) {
          moreItems.push(
            <Menu.Item
              key="edit"
              icon={<EditOutlined />}
              onClick={() => void openCustomer(row.companyId, row.month, true)}
            >
              Edit
            </Menu.Item>,
            ...(isAdmin
              ? [
                  <Menu.Item
                    key="copy-library"
                    icon={<CopyOutlined />}
                    onClick={() => void copyMonthlyToLibrary(row)}
                  >
                    Copy to Library
                  </Menu.Item>,
                ]
              : []),
            <Menu.Item
              key="copy"
              icon={<CopyOutlined />}
              onClick={() => {
                setCopyTarget(row);
                setCopyMonth(moment(row.month, 'YYYY-MM').add(1, 'month'));
              }}
            >
              Copy
            </Menu.Item>,
            <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
              <Popconfirm
                title={(
                  <span>
                    Move this report to Deleted?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      You can permanently delete it later from the Deleted tab.
                    </div>
                  </span>
                )}
                okText="Move to Deleted"
                okButtonProps={{ danger: true }}
                cancelText="Cancel"
                onConfirm={() => deleteReport(row)}
              >
                <span>Delete</span>
              </Popconfirm>
            </Menu.Item>,
          );
        } else {
          moreItems.push(
            ...(isAdmin
              ? [
                  <Menu.Item
                    key="copy-library"
                    icon={<CopyOutlined />}
                    onClick={() => void copyMonthlyToLibrary(row)}
                  >
                    Copy to Library
                  </Menu.Item>,
                ]
              : []),
            <Menu.Item key="restore" icon={<UndoOutlined />}>
              <Popconfirm
                title="Restore this report to the Reports list?"
                okText="Restore"
                cancelText="Cancel"
                onConfirm={() => restoreReport(row)}
              >
                <span>Restore</span>
              </Popconfirm>
            </Menu.Item>,
            <Menu.Item key="purge" icon={<DeleteOutlined />} danger>
              <Popconfirm
                title={(
                  <span>
                    Permanently delete this report?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      This cannot be undone.
                    </div>
                  </span>
                )}
                okText="Delete permanently"
                okButtonProps={{ danger: true }}
                cancelText="Cancel"
                onConfirm={() => deleteReport(row, true)}
              >
                <span>Delete permanently</span>
              </Popconfirm>
            </Menu.Item>,
          );
        }

        return (
          <div className="sv-s360-action-row">
            <Tooltip title="View report">
              <button
                type="button"
                className="sv-s360-action-btn sv-s360-action-btn--view"
                aria-label="View report"
                onClick={() => void openCustomer(row.companyId, row.month, false)}
              >
                <EyeOutlined />
              </button>
            </Tooltip>
            <Dropdown
              overlay={<Menu className="sv-s360-more-menu">{moreItems}</Menu>}
              trigger={['click']}
              placement="bottomRight"
            >
              <button
                type="button"
                className="sv-s360-action-btn sv-s360-action-btn--more"
                aria-label="More actions"
              >
                <EllipsisOutlined />
              </button>
            </Dropdown>
          </div>
        );
      },
    },
  ];

  const shownColumns = isDeletedTab
    ? columns.filter((column) => column.key !== 'clientVisible')
    : columns;

  if (viewing && pack) {
    return (
      <Layout title="Monthly report">
        <MonthlyCustomerPack
          pack={pack}
          startEditing={startEditing}
          onBack={
            isAdmin
              ? () => {
                  setViewing(false);
                  setPack(null);
                  setStartEditing(false);
                }
              : undefined
          }
        />
        <Modal
          title={copyTarget ? `Copy ${copyTarget.name} · ${copyTarget.period}` : 'Copy monthly report'}
          open={!!copyTarget}
          okText="Copy"
          confirmLoading={copying}
          onOk={() => void confirmCopy()}
          onCancel={() => {
            if (copying) return;
            setCopyTarget(null);
            setCopyMonth(null);
          }}
        >
          <p>Copy this monthly report to another month. The client cannot see the copy until you turn Client view on.</p>
          <DatePicker
            picker="month"
            value={copyMonth}
            format="MMMM YYYY"
            allowClear={false}
            onChange={(value) => setCopyMonth(value)}
            disabledDate={(value) => !!value && value.format('YYYY-MM') === copyTarget?.month}
          />
        </Modal>
      </Layout>
    );
  }

  return (
    <Layout title="Monthly report">
      <div className="sv-s360">
        <header className="sv-s360-header">
          <div className="sv-s360-heading">
            <span className="sv-s360-emblem" aria-hidden>
              <ReportEmblem />
            </span>
            <div>
              <h1>{isAdmin ? 'Monthly reports' : 'Monthly report'}</h1>
              <p>
                {isAdmin
                  ? 'Each row is one customer month. Delete moves a report to Deleted; turn Client view on to share the PDF.'
                  : 'Open the PDF to read a monthly report shared with your organisation.'}
              </p>
            </div>
          </div>
        </header>

        <section className="sv-s360-metrics" aria-label="Monthly reports summary">
          {(isAdmin ? adminMetrics : clientMetrics).map((metric) => (
            <article
              key={metric.label}
              className={`sv-s360-metric sv-s360-metric--${metric.tone}`}
            >
              <span className="sv-s360-metric-icon">{metric.icon}</span>
              <div>
                <span className="sv-s360-metric-label">{metric.label}</span>
                <span className="sv-s360-metric-value">{metric.value}</span>
              </div>
            </article>
          ))}
        </section>

        <div className="sv-s360-panel">
          {isAdmin ? (
            <>
              <Tabs
                className="sv-s360-tabs"
                activeKey={listTab}
                onChange={(key) => {
                  setListTab(key as 'active' | 'deleted');
                  setSelectedRowKeys([]);
                }}
                items={[
                  { key: 'active', label: 'Reports' },
                  { key: 'deleted', label: `Deleted (${deletedCount})` },
                ]}
              />

              <div className="sv-s360-toolbar">
                <div className="ant-form-item" style={{ margin: 0, minWidth: 200, flex: 1 }}>
                  <div className="ant-form-item-label">
                    <label htmlFor="mr-month-filter">
                      <CalendarOutlined /> Month
                    </label>
                  </div>
                  <DatePicker
                    id="mr-month-filter"
                    picker="month"
                    value={month}
                    format="MMMM YYYY"
                    allowClear
                    placeholder="All months"
                    style={{ width: '100%' }}
                    onChange={(value) => setMonth(value ? value.startOf('month') : null)}
                  />
                </div>
                <div className="sv-s360-toolbar-actions">
                  {isDeletedTab ? (
                    <Popconfirm
                      title="Restore the selected reports to the Reports list?"
                      okText="Restore"
                      cancelText="Cancel"
                      disabled={!selectedRowKeys.length || loading}
                      onConfirm={() => void applyToSelected('restore')}
                    >
                      <Button
                        icon={<UndoOutlined />}
                        disabled={!selectedRowKeys.length || loading}
                      >
                        Restore selected{selectedRowKeys.length ? ` (${selectedRowKeys.length})` : ''}
                      </Button>
                    </Popconfirm>
                  ) : null}
                  <Popconfirm
                    title={isDeletedTab ? (
                      <span>
                        Permanently delete {selectedRowKeys.length || 'the'} selected report{selectedRowKeys.length === 1 ? '' : 's'}?
                        <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                          This cannot be undone.
                        </div>
                      </span>
                    ) : (
                      <span>
                        Move {selectedRowKeys.length || 'the'} selected report{selectedRowKeys.length === 1 ? '' : 's'} to Deleted?
                        <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                          You can permanently delete them later from the Deleted tab.
                        </div>
                      </span>
                    )}
                    okText={isDeletedTab ? 'Delete permanently' : 'Move to Deleted'}
                    okButtonProps={{ danger: true }}
                    cancelText="Cancel"
                    disabled={!selectedRowKeys.length || loading}
                    onConfirm={() => void applyToSelected(isDeletedTab ? 'purge' : 'delete')}
                  >
                    <Button danger icon={<DeleteOutlined />} disabled={!selectedRowKeys.length || loading}>
                      {isDeletedTab ? 'Delete permanently' : 'Move to Deleted'}
                      {selectedRowKeys.length ? ` (${selectedRowKeys.length})` : ''}
                    </Button>
                  </Popconfirm>
                </div>
              </div>

              <div className="sv-s360-table-panel">
                <Table
                  rowKey={(row) => `${row.companyId}-${row.month}`}
                  loading={loading}
                  columns={shownColumns}
                  dataSource={rows}
                  rowSelection={{
                    selectedRowKeys,
                    onChange: (keys) => setSelectedRowKeys(keys.map(String)),
                  }}
                  pagination={{
                    pageSize: 20,
                    showSizeChanger: true,
                    showTotal: (total) => `${total} records`,
                  }}
                  locale={{
                    emptyText: isDeletedTab
                      ? 'No deleted reports'
                      : month
                        ? 'No monthly reports for this month.'
                        : 'No monthly reports yet.',
                  }}
                  size="middle"
                />
              </div>
            </>
          ) : (
            <div className="sv-s360-table-panel">
              <Table
                className="mr-client-table"
                rowKey="month"
                loading={loading}
                dataSource={published}
                pagination={{
                  pageSize: 20,
                  showTotal: (total) => `${total} records`,
                }}
                locale={{ emptyText: unavailable || 'No monthly reports are available.' }}
                size="middle"
                columns={[
                  {
                    title: 'Month',
                    dataIndex: 'period',
                    render: (period: string) => (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <TeamOutlined style={{ color: '#146438' }} />
                        {period}
                      </span>
                    ),
                  },
                  {
                    title: 'Report file',
                    key: 'reportPdf',
                    width: 120,
                    align: 'center',
                    render: (_, row) => {
                      const busy = pdfBusyKey === pdfKeyOf(row.companyId, row.month);
                      return (
                        <button
                          type="button"
                          className="sv-s360-action-btn sv-s360-action-btn--view"
                          title={busy ? 'Generating PDF…' : 'Open PDF'}
                          aria-label="Open report PDF"
                          disabled={busy}
                          onClick={() => void openPdf(row.companyId, row.month)}
                        >
                          <FilePdfOutlined />
                        </button>
                      );
                    },
                  },
                ]}
              />
            </div>
          )}
        </div>
      </div>

      <Modal
        title={copyTarget ? `Copy ${copyTarget.name} · ${copyTarget.period}` : 'Copy monthly report'}
        open={!!copyTarget}
        okText="Copy"
        confirmLoading={copying}
        onOk={() => void confirmCopy()}
        onCancel={() => {
          if (copying) return;
          setCopyTarget(null);
          setCopyMonth(null);
        }}
      >
        <p>Copy this monthly report to another month. The client cannot see the copy until you turn Client view on.</p>
        <DatePicker
          picker="month"
          value={copyMonth}
          format="MMMM YYYY"
          allowClear={false}
          onChange={(value) => setCopyMonth(value)}
          disabledDate={(value) => !!value && value.format('YYYY-MM') === copyTarget?.month}
        />
      </Modal>
    </Layout>
  );
}
