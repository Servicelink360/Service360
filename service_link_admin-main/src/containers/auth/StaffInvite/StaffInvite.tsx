import MarketingLogo from '@app/containers/marketing/MarketingLogo';
import { notificationComponent } from '@app/components/common/Notification';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import { Button, Form, Input } from 'antd';
import React, { useEffect, useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import '@app/containers/marketing/marketing.css';
import './staff-invite.css';

export default function StaffInvite() {
  const history = useHistory();
  const location = useLocation();
  const token = new URLSearchParams(location.search).get('token') || '';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!token) {
        setError('This invitation link is missing or invalid.');
        setLoading(false);
        return;
      }
      const res = await callAPIAsync(
        serviceType.COMMON,
        'v1/auth/staffInvite',
        'GET',
        { token },
      );
      if (cancelled) return;
      if (res?.code === 1) {
        setEmail(res?.data?.email || '');
      } else if (res?.code === 16) {
        setError('This invitation link has expired. Ask your administrator to send a new one.');
      } else {
        setError('This invitation link is invalid or has already been used.');
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onFinish = async (values: { password: string; confirm: string }) => {
    if (values.password !== values.confirm) {
      notificationComponent('error', 3, 'Passwords do not match', '');
      return;
    }
    setSaving(true);
    const res = await callAPIAsync(serviceType.COMMON, 'v1/auth/staffInvite', 'POST', {
      token,
      password: values.password,
    });
    setSaving(false);
    if (res?.code === 1) {
      setDone(true);
      return;
    }
    notificationComponent('error', 3, res?.message || 'Could not set password', '');
  };

  return (
    <div className="s360-staff-invite-page">
      <div className="s360-staff-invite-card">
        <Link to="/">
          <MarketingLogo />
        </Link>
        <h1>Create your password</h1>
        {loading ? <p>Checking your invitation…</p> : null}
        {!loading && error ? <p className="s360-staff-invite-error">{error}</p> : null}
        {!loading && !error && done ? (
          <>
            <p>Your password is set. You can sign in with {email || 'your staff email'}.</p>
            <Button type="primary" onClick={() => history.push('/signin')}>
              Sign in
            </Button>
          </>
        ) : null}
        {!loading && !error && !done ? (
          <>
            <p>
              {email
                ? `Set a password for ${email}. This link can be used once.`
                : 'Set a password for your staff account. This link can be used once.'}
            </p>
            <Form layout="vertical" onFinish={onFinish} autoComplete="off">
              <Form.Item
                name="password"
                label="Password"
                rules={[
                  { required: true, message: 'Enter a password' },
                  { min: 6, message: 'Use at least 6 characters' },
                  { max: 50, message: 'Use 50 characters or fewer' },
                ]}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
              <Form.Item
                name="confirm"
                label="Confirm password"
                rules={[{ required: true, message: 'Confirm your password' }]}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={saving} block>
                Save password
              </Button>
            </Form>
          </>
        ) : null}
      </div>
    </div>
  );
}
