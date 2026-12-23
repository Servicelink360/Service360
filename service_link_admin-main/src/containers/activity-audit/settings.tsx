import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { SettingOutlined } from '@ant-design/icons';
import { InputNumber, Select, message } from 'antd';
import React, { useEffect, useState } from 'react';
import AuditChrome from './AuditChrome';

export default function ActivityAuditSettings() {
  const [data, setData] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/settings', 'GET');
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not load Activity & Audit settings');
        return;
      }
      setData(res.data);
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/activity-audit/settings', 'PATCH', {
      timezone: data.timezone,
      usageRetentionDays: data.usage_retention_days,
      loginRetentionDays: data.login_retention_days,
      auditRetentionDays: data.audit_retention_days,
      securityRetentionDays: data.security_retention_days,
      onlineThresholdSeconds: data.online_threshold_seconds,
    });
    setSaving(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save settings');
      return;
    }
    setData(res.data);
    message.success('Activity & Audit settings saved');
  };

  return (
    <AuditChrome
      title="Activity & Audit settings"
      subtitle="Retention periods and the online activity threshold"
      icon={<SettingOutlined />}
    >
        <div className="nr-s360-panel" style={{ maxWidth: 640 }}>
          <p>Display timezone</p>
          <Select
            value={data?.timezone || 'Australia/Sydney'}
            onChange={(value) => setData({ ...data, timezone: value })}
            style={{ width: '100%', marginBottom: 12 }}
            options={[{ value: 'Australia/Sydney', label: 'Australia/Sydney' }, { value: 'UTC', label: 'UTC' }]}
          />
          <p>Usage statistics retention (days)</p>
          <InputNumber min={7} value={data?.usage_retention_days} onChange={(value) => setData({ ...data, usage_retention_days: value })} style={{ width: '100%', marginBottom: 12 }} />
          <p>Login history retention (days)</p>
          <InputNumber min={30} value={data?.login_retention_days} onChange={(value) => setData({ ...data, login_retention_days: value })} style={{ width: '100%', marginBottom: 12 }} />
          <p>Audit record retention (days)</p>
          <InputNumber min={90} value={data?.audit_retention_days} onChange={(value) => setData({ ...data, audit_retention_days: value })} style={{ width: '100%', marginBottom: 12 }} />
          <p>Security event retention (days)</p>
          <InputNumber min={90} value={data?.security_retention_days} onChange={(value) => setData({ ...data, security_retention_days: value })} style={{ width: '100%', marginBottom: 12 }} />
          <p>Online threshold (seconds)</p>
          <InputNumber min={60} max={3600} value={data?.online_threshold_seconds} onChange={(value) => setData({ ...data, online_threshold_seconds: value })} style={{ width: '100%', marginBottom: 12 }} />
          <button type="button" className="nr-s360-primary" onClick={save} disabled={!data || saving}>Save settings</button>
        </div>
    </AuditChrome>
  );
}
