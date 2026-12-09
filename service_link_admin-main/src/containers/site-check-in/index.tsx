import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  AimOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import TableComponent from '@app/components/common/Table/index';
import { notification } from '@app/components';
import { ServiceIconGlyph } from '@app/components/service-icon/ServiceIcon';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  distanceMetres,
  formatDistanceMetres,
  getStaffLocationDetailed,
  parseLatLng,
  type LatLng,
} from '@app/library/helpers/geolocation';
import { ColDef } from 'ag-grid-community';
import { Button, Form, Input, Popconfirm, Select } from 'antd';
import moment from 'moment';
import { formatAuDateTime } from '@app/library/helpers/australianDatetime';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import './site-check-in.css';

type SiteRow = {
  id: number;
  name: string;
  location?: string;
  addressName?: string;
  checkInDistance?: number;
  openCheckInId?: number | null;
  isCheckedIn?: boolean;
  checkInTime?: string | null;
  companyName?: string;
  serviceName?: string;
};

type SiteWithDistance = SiteRow & {
  distanceM: number | null;
  inRange: boolean;
};

type CheckInStatusFilter = 'all' | 'checkedIn' | 'notCheckedIn';

type FilterValues = {
  keyword?: string;
  status?: CheckInStatusFilter;
  type?: string;
};

const NEAREST_SUGGESTION_COUNT = 5;

const matchesKeyword = (row: SiteRow, keyword: string) => {
  if (!keyword) return true;
  const haystack = [row.name, row.addressName, row.location, row.companyName, row.serviceName]
    .map((v) => String(v || '').toLowerCase())
    .join(' ');
  return haystack.includes(keyword);
};

const matchesStatus = (row: SiteRow, status: CheckInStatusFilter) => {
  if (status === 'checkedIn') return !!row.isCheckedIn;
  if (status === 'notCheckedIn') return !row.isCheckedIn;
  return true;
};

const matchesType = (row: SiteRow, type: string) => {
  if (!type || type === 'all') return true;
  return String(row.serviceName || '').trim().toLowerCase() === type.toLowerCase();
};

const withDistance = (rows: SiteRow[], coords: LatLng | null): SiteWithDistance[] =>
  rows.map((row) => {
    const siteCoords = parseLatLng(row.location);
    if (!coords || !siteCoords) {
      return { ...row, distanceM: null, inRange: false };
    }
    const metres = distanceMetres(coords.lat, coords.lng, siteCoords.lat, siteCoords.lng);
    const limit = +(row.checkInDistance ?? 0) || 0;
    return {
      ...row,
      distanceM: metres,
      inRange: limit <= 0 || metres <= limit,
    };
  });

const sortByNearest = (rows: SiteWithDistance[]) =>
  [...rows].sort((a, b) => {
    if (a.distanceM == null && b.distanceM == null) {
      return String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      });
    }
    if (a.distanceM == null) return 1;
    if (b.distanceM == null) return -1;
    return a.distanceM - b.distanceM;
  });

const SiteCheckIn: React.FC = () => {
  const intl = useIntl();
  const [form] = Form.useForm<FilterValues>();
  const [rows, setRows] = useState<SiteRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [actionSiteId, setActionSiteId] = useState<number | null>(null);
  const [staffCoords, setStaffCoords] = useState<LatLng | null>(null);
  const [staffLocationStr, setStaffLocationStr] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [appliedFilters, setAppliedFilters] = useState<FilterValues>({
    keyword: '',
    status: 'all',
    type: 'all',
  });

  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.JOB_SITES}/getSitesByStaff`,
        'GET',
      );
      if (res?.data?.rows) {
        setRows(res.data.rows);
      } else {
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSites();
  }, [loadSites]);

  const findNearest = useCallback(async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const result = await getStaffLocationDetailed();
      if (!result.location) {
        setStaffCoords(null);
        setStaffLocationStr(null);
        setLocationError(result.error || 'Could not get your location.');
        notification('error', result.error || 'Could not get your location.');
        return;
      }
      const coords = parseLatLng(result.location);
      if (!coords) {
        setStaffCoords(null);
        setStaffLocationStr(null);
        setLocationError('Invalid GPS coordinates.');
        notification('error', 'Invalid GPS coordinates.');
        return;
      }
      setStaffCoords(coords);
      setStaffLocationStr(result.location);
      notification('success', 'Closest sites ranked by your current location.');
    } finally {
      setLocating(false);
    }
  }, []);

  const typeOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        rows
          .map((row) => String(row.serviceName || '').trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    return [
      { value: 'all', label: 'All types' },
      ...names.map((name) => ({ value: name, label: name })),
    ];
  }, [rows]);

  const rankedRows = useMemo(
    () => sortByNearest(withDistance(rows, staffCoords)),
    [rows, staffCoords],
  );

  const filteredRows = useMemo(() => {
    const keyword = String(appliedFilters.keyword || '')
      .trim()
      .toLowerCase();
    const status = (appliedFilters.status || 'all') as CheckInStatusFilter;
    const type = String(appliedFilters.type || 'all');
    return rankedRows.filter(
      (row) =>
        matchesKeyword(row, keyword) &&
        matchesStatus(row, status) &&
        matchesType(row, type),
    );
  }, [rankedRows, appliedFilters]);

  const nearestSuggestions = useMemo(() => {
    if (!staffCoords) return [] as SiteWithDistance[];
    return filteredRows
      .filter((row) => row.distanceM != null && !row.isCheckedIn)
      .slice(0, NEAREST_SUGGESTION_COUNT);
  }, [filteredRows, staffCoords]);

  const metrics = useMemo(() => {
    const total = rows.length;
    const checkedIn = rows.filter((r) => r.isCheckedIn).length;
    const notCheckedIn = Math.max(0, total - checkedIn);
    return [
      {
        label: 'Total Sites',
        value: total,
        tone: 'green' as const,
        icon: <EnvironmentOutlined />,
      },
      {
        label: 'Checked In',
        value: checkedIn,
        tone: 'green' as const,
        icon: <CheckCircleOutlined />,
      },
      {
        label: 'Not Checked In',
        value: notCheckedIn,
        tone: 'amber' as const,
        icon: <ClockCircleOutlined />,
      },
    ];
  }, [rows]);

  const applyFilters = useCallback((values?: FilterValues) => {
    const next = values ?? form.getFieldsValue();
    setAppliedFilters({
      keyword: String(next.keyword || '').trim(),
      status: (next.status || 'all') as CheckInStatusFilter,
      type: String(next.type || 'all'),
    });
  }, [form]);

  const resetFilters = useCallback(() => {
    form.setFieldsValue({ keyword: undefined, status: 'all', type: 'all' });
    setAppliedFilters({ keyword: '', status: 'all', type: 'all' });
    setStaffCoords(null);
    setStaffLocationStr(null);
    setLocationError(null);
  }, [form]);

  const postAttendance = useCallback(
    async (site: SiteRow, type: 1 | 2) => {
      setActionSiteId(site.id);
      try {
        let staffLocation = staffLocationStr;
        if (!staffLocation) {
          const result = await getStaffLocationDetailed();
          staffLocation = result.location;
          if (result.location) {
            const coords = parseLatLng(result.location);
            if (coords) {
              setStaffCoords(coords);
              setStaffLocationStr(result.location);
            }
          } else if ((site.checkInDistance ?? 0) > 0) {
            notification(
              'error',
              result.error || 'Enable location access to check in at this job site',
            );
            return;
          }
        }
        if ((site.checkInDistance ?? 0) > 0 && !staffLocation) {
          notification(
            'error',
            'Enable location access to check in at this job site',
          );
          return;
        }
        const body: Record<string, unknown> = {
          siteId: site.id,
          siteLocation: staffLocation || site.location || '',
          staffLocation: staffLocation || '',
          type,
        };
        if (type === 2) {
          body.checkInId = site.openCheckInId;
        }
        const res = await callAPIAsync(
          serviceType.COMMON,
          endPoint.USER_DAILY_JOBS,
          'POST',
          body,
        );
        if (res?.code === 1) {
          notification('success', type === 1 ? 'Checked in' : 'Checked out');
          await loadSites();
        } else {
          notification('error', res?.message || 'Request failed');
        }
      } finally {
        setActionSiteId(null);
      }
    },
    [loadSites, staffLocationStr],
  );

  const columns: ColDef[] | any = useMemo(
    () => [
      {
        title: 'Site',
        dataIndex: 'name',
        width: 240,
        sorter: (a: SiteWithDistance, b: SiteWithDistance) =>
          String(a.name || '').localeCompare(String(b.name || ''), undefined, {
            sensitivity: 'base',
          }),
        render: (_: unknown, row: SiteWithDistance) => (
          <div className="sci-s360-site-cell">
            <span className="sci-s360-site-icon" aria-hidden>
              <ServiceIconGlyph
                serviceName={row.serviceName || row.name}
                size={22}
              />
            </span>
            <span className="sci-s360-site-name">{row.name}</span>
          </div>
        ),
      },
      {
        title: 'Client',
        dataIndex: 'companyName',
        width: 160,
        sorter: (a: SiteWithDistance, b: SiteWithDistance) =>
          String(a.companyName || '').localeCompare(String(b.companyName || ''), undefined, {
            sensitivity: 'base',
          }),
        render: (_: unknown, row: SiteWithDistance) =>
          row.companyName ? (
            <span className="sci-s360-client-badge" title={row.companyName}>
              {row.companyName}
            </span>
          ) : (
            '—'
          ),
      },
      {
        title: 'Address',
        dataIndex: 'addressName',
        width: 220,
        sorter: (a: SiteWithDistance, b: SiteWithDistance) =>
          String(a.addressName || '').localeCompare(String(b.addressName || ''), undefined, {
            sensitivity: 'base',
          }),
        render: (text: string) => text || '—',
      },
      ...(staffCoords
        ? [
            {
              title: 'Distance',
              dataIndex: 'distanceM',
              width: 120,
              defaultSortOrder: 'ascend' as const,
              sorter: (a: SiteWithDistance, b: SiteWithDistance) => {
                if (a.distanceM == null && b.distanceM == null) return 0;
                if (a.distanceM == null) return 1;
                if (b.distanceM == null) return -1;
                return a.distanceM - b.distanceM;
              },
              render: (_: unknown, row: SiteWithDistance) => (
                <span
                  className={
                    row.inRange
                      ? 'sci-s360-distance sci-s360-distance--near'
                      : 'sci-s360-distance'
                  }
                >
                  {formatDistanceMetres(row.distanceM)}
                  {row.inRange && !row.isCheckedIn ? (
                    <span className="sci-s360-distance-tag">In range</span>
                  ) : null}
                </span>
              ),
            },
          ]
        : []),
      {
        title: 'Status',
        dataIndex: 'isCheckedIn',
        width: 150,
        sorter: (a: SiteWithDistance, b: SiteWithDistance) =>
          Number(!!a.isCheckedIn) - Number(!!b.isCheckedIn),
        render: (_: unknown, row: SiteWithDistance) =>
          row.isCheckedIn ? (
            <span className="sci-s360-status sci-s360-status--in">
              <CheckCircleOutlined /> Checked In
            </span>
          ) : (
            <span className="sci-s360-status sci-s360-status--out">
              <ClockCircleOutlined /> Not Checked In
            </span>
          ),
      },
      {
        title: 'Check-In Time',
        dataIndex: 'checkInTime',
        width: 170,
        sorter: (a: SiteWithDistance, b: SiteWithDistance) => {
          const ta = a.checkInTime ? moment(a.checkInTime).valueOf() : 0;
          const tb = b.checkInTime ? moment(b.checkInTime).valueOf() : 0;
          return ta - tb;
        },
        render: (_: unknown, row: SiteWithDistance) =>
          row.checkInTime ? formatAuDateTime(row.checkInTime) : '—',
      },
      {
        title: 'Action',
        dataIndex: 'action',
        width: 150,
        align: 'center',
        fixed: 'right',
        render: (_: unknown, row: SiteWithDistance) => {
          const busy = actionSiteId === row.id;
          if (!row.isCheckedIn) {
            return (
              <Popconfirm
                title="Check in at this job site?"
                okText={intl.formatMessage({ id: 'button.Yes' })}
                cancelText={intl.formatMessage({ id: 'button.No' })}
                onConfirm={() => postAttendance(row, 1)}
              >
                <button type="button" className="sci-s360-action-btn" disabled={busy}>
                  <EnvironmentOutlined /> Check In
                </button>
              </Popconfirm>
            );
          }
          return (
            <Popconfirm
              title="Check out from this job site?"
              okText={intl.formatMessage({ id: 'button.Yes' })}
              cancelText={intl.formatMessage({ id: 'button.No' })}
              onConfirm={() => postAttendance(row, 2)}
            >
              <button
                type="button"
                className="sci-s360-action-btn sci-s360-action-btn--out"
                disabled={busy}
              >
                Check Out
              </button>
            </Popconfirm>
          );
        },
      },
    ],
    [intl, actionSiteId, postAttendance, staffCoords],
  );

  return (
    <Layout title="sidebar.siteCheckIn">
      <div className="sci-s360">
        <header className="sci-s360-header">
          <div className="sci-s360-heading">
            <span className="sci-s360-emblem" aria-hidden>
              <EnvironmentOutlined />
            </span>
            <div>
              <h1>Site Check-In</h1>
              <p>Find the closest site from your GPS and check in.</p>
            </div>
          </div>
          <div className="sci-s360-header-actions">
            <button
              type="button"
              className="sci-s360-primary"
              onClick={() => void findNearest()}
              disabled={locating || loading}
            >
              <AimOutlined /> {locating ? 'Locating…' : 'Find nearest'}
            </button>
            <button
              type="button"
              className="sci-s360-secondary"
              onClick={() => void loadSites()}
              disabled={loading}
            >
              <ReloadOutlined /> Refresh
            </button>
          </div>
        </header>

        <section className="sci-s360-metrics" aria-label="Site check-in summary">
          {metrics.map((metric) => (
            <article
              key={metric.label}
              className={`sci-s360-metric sci-s360-metric--${metric.tone}`}
            >
              <span className="sci-s360-metric-icon">{metric.icon}</span>
              <div>
                <span className="sci-s360-metric-label">{metric.label}</span>
                <span className="sci-s360-metric-value">{metric.value}</span>
              </div>
            </article>
          ))}
        </section>

        <div className="sci-s360-panel">
          <Form
            form={form}
            layout="vertical"
            className="sci-s360-toolbar"
            initialValues={{ status: 'all', type: 'all' }}
            onFinish={() => applyFilters()}
            onValuesChange={(_changed, allValues) => applyFilters(allValues)}
          >
            <Form.Item name="keyword" label="Keyword">
              <Input
                allowClear
                maxLength={200}
                placeholder="Search site, address or client..."
                prefix={<SearchOutlined style={{ color: '#8aa094' }} />}
              />
            </Form.Item>
            <Form.Item name="status" label="Status">
              <Select
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'checkedIn', label: 'Checked In' },
                  { value: 'notCheckedIn', label: 'Not Checked In' },
                ]}
              />
            </Form.Item>
            <Form.Item name="type" label="Type">
              <Select
                showSearch
                optionFilterProp="label"
                options={typeOptions}
                placeholder="All types"
              />
            </Form.Item>
            <Form.Item>
              <div className="sci-s360-toolbar-actions">
                <Button
                  type="primary"
                  className="sci-s360-btn-search"
                  icon={<AimOutlined />}
                  loading={locating}
                  onClick={() => void findNearest()}
                >
                  Near me
                </Button>
                <Button icon={<ReloadOutlined />} onClick={resetFilters}>
                  Reset
                </Button>
              </div>
            </Form.Item>
          </Form>

          {locationError ? (
            <p className="sci-s360-location-msg sci-s360-location-msg--error">{locationError}</p>
          ) : null}
          {staffCoords ? (
            <p className="sci-s360-location-msg">
              Using your location — sites sorted closest first
              {staffLocationStr ? ` (${staffLocationStr})` : ''}.
            </p>
          ) : null}

          {nearestSuggestions.length ? (
            <section className="sci-s360-suggestions" aria-label="Closest site matches">
              <div className="sci-s360-suggestions-head">
                <h2>Closest matches</h2>
                <span>Suggested check-in from your current location</span>
              </div>
              <div className="sci-s360-suggestions-list">
                {nearestSuggestions.map((site, index) => (
                  <article
                    key={site.id}
                    className={`sci-s360-suggestion${site.inRange ? ' is-near' : ''}`}
                  >
                    <div className="sci-s360-suggestion-rank">{index + 1}</div>
                    <span className="sci-s360-site-icon" aria-hidden>
                      <ServiceIconGlyph
                        serviceName={site.serviceName || site.name}
                        size={20}
                      />
                    </span>
                    <div className="sci-s360-suggestion-body">
                      <strong>{site.name}</strong>
                      <div className="sci-s360-suggestion-meta">
                        {site.companyName ? (
                          <span className="sci-s360-client-badge">{site.companyName}</span>
                        ) : null}
                        <span>{formatDistanceMetres(site.distanceM)}</span>
                        {site.inRange ? (
                          <span className="sci-s360-distance-tag">In range</span>
                        ) : null}
                      </div>
                      {site.addressName ? <p>{site.addressName}</p> : null}
                    </div>
                    <Popconfirm
                      title="Check in at this job site?"
                      okText={intl.formatMessage({ id: 'button.Yes' })}
                      cancelText={intl.formatMessage({ id: 'button.No' })}
                      onConfirm={() => postAttendance(site, 1)}
                    >
                      <button
                        type="button"
                        className="sci-s360-action-btn"
                        disabled={actionSiteId === site.id}
                      >
                        <EnvironmentOutlined /> Check In
                      </button>
                    </Popconfirm>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <div className="sci-s360-table-panel">
            <TableComponent
              heightTable="650px"
              pagination={false}
              columns={columns}
              keys="id"
              page={1}
              count={filteredRows.length}
              limit={Math.max(filteredRows.length, 1)}
              data={filteredRows}
              loading={loading || locating}
            />
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default SiteCheckIn;
