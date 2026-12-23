import Layout from '@app/components/layout/Layout';
import {
  FileSearchOutlined,
  FileTextOutlined,
  LoginOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import React from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import '../reports/new-reports-s360.css';
import './activity-audit.css';

const TABS = [
  { key: 'overview', label: 'Overview', path: '/activity-audit', icon: <FileTextOutlined /> },
  { key: 'users', label: 'User Activity', path: '/activity-audit-users', icon: <TeamOutlined /> },
  { key: 'logins', label: 'Login History', path: '/activity-audit-logins', icon: <LoginOutlined /> },
  { key: 'records', label: 'Audit Log', path: '/activity-audit-records', icon: <FileSearchOutlined /> },
];

function activeTab(pathname: string) {
  if (pathname.startsWith('/activity-audit-users')) return 'users';
  if (pathname.startsWith('/activity-audit-logins')) return 'logins';
  if (pathname.startsWith('/activity-audit-records')) return 'records';
  return 'overview';
}

export default function AuditChrome({
  action,
  children,
}: {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const history = useHistory();
  const location = useLocation();
  const current = activeTab(location.pathname);

  return (
    <Layout>
      <div className="nr-s360 nr-list-page s360-audit">
        <header className="nr-s360-header">
          <div className="nr-s360-heading">
            <span className="nr-s360-emblem" aria-hidden><FileTextOutlined /></span>
            <div>
              <h1>Activity & Audit</h1>
              <p>Monitor user activity, application usage and security</p>
            </div>
          </div>
          {action || null}
        </header>
        <nav className="s360-audit-tabs" aria-label="Activity and Audit sections">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={current === tab.key ? 'active' : ''}
              onClick={() => history.push(tab.path)}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
        {children}
      </div>
    </Layout>
  );
}
