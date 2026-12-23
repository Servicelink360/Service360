import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { SafetyOutlined } from '@ant-design/icons';
import { DatePicker, Select, Table, message } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import AuditChrome from './AuditChrome';
import { RANGE_OPTIONS, formatWhen } from './format';

const { RangePicker } = DatePicker;

export default function ActivityAuditSecurity() {
  const [range, setRange] = useState('7d');
  const [custom, setCustom] = useState<any>(null);
  const [severity, setSeverity] = useState('');
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ rows: [], total: 0 });

  const load = useCallback(async () => {
    const payload: any = { range, severity: severity || undefined, eventType: eventType || undefined, page, limit: 20 };
    if (range === 'custom' && custom?.[0] && custom?.[1]) {
      payload.from = custom[0].toISOString();
      payload.to = custom[1].toISOString();
    }
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/security', 'GET', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load security events');
      return;
    }
    setData(res.data);
  }, [range, custom, severity, eventType, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <AuditChrome
      title="Security Events"
      subtitle="Failed authentication, denied access and suspicious activity"
      icon={<SafetyOutlined />}
    >
        <div className="nr-toolbar-card s360-audit-filters">
          <Select value={range} onChange={setRange} options={RANGE_OPTIONS} style={{ width: 160 }} />
          {range === 'custom' ? <RangePicker onChange={setCustom} /> : null}
          <Select value={severity} onChange={setSeverity} style={{ width: 150 }} options={[
            { value: '', label: 'All severities' },
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ]} />
          <Select value={eventType} onChange={setEventType} style={{ width: 240 }} options={[
            { value: '', label: 'All events' },
            { value: 'failed_login', label: 'Failed login' },
            { value: 'suspicious_login_failures', label: 'Repeated login failures' },
            { value: 'unauthorised_access', label: 'Unauthorised access' },
            { value: 'permission_violation', label: 'Permission violation' },
            { value: 'invalid_or_expired_authentication', label: 'Invalid authentication' },
            { value: 'session_revocation', label: 'Session revocation' },
            { value: 'rejected_file_upload', label: 'Rejected upload' },
          ]} />
        </div>
        <div className="nr-list-table-panel">
        <Table
          rowKey="id"
          dataSource={data.rows}
          pagination={{ current: page, total: data.total, pageSize: 20, onChange: setPage }}
          columns={[
            { title: 'When', dataIndex: 'created_at', render: (value) => formatWhen(value) },
            { title: 'Severity', dataIndex: 'severity' },
            { title: 'Event', dataIndex: 'event_type' },
            { title: 'Summary', dataIndex: 'summary' },
            { title: 'User', dataIndex: 'full_name', render: (value) => value || '—' },
            { title: 'IP address', dataIndex: 'ip_address', render: (value) => value || '—' },
          ]}
        />
        </div>
    </AuditChrome>
  );
}
