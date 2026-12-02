import Layout from '@app/components/layout/Layout';
import {
  BarChartOutlined,
  PlusOutlined,
  ReadOutlined,
  TeamOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import React, { useCallback, useEffect, useState } from 'react';
import { useHistory } from 'react-router-dom';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { callAPIAsync } from '../../library/helpers/api';
import '../assets/asset-register.css';

export type TrainingAdminSection = 'modules' | 'staff' | 'progress' | 'certificates';

type Metric = [string, number, string];

type Props = {
  active: TrainingAdminSection;
  children: React.ReactNode;
  primaryLabel?: string;
  onPrimary?: () => void;
  metrics?: Metric[] | null;
};

const SECTION_TABS: { key: TrainingAdminSection; label: string; icon: React.ReactNode }[] = [
  { key: 'modules', label: 'Modules', icon: <ReadOutlined /> },
  { key: 'staff', label: 'Staff', icon: <TeamOutlined /> },
  { key: 'progress', label: 'Progress', icon: <BarChartOutlined /> },
  { key: 'certificates', label: 'Certificates', icon: <TrophyOutlined /> },
];

export const TrainingAdminShell: React.FC<Props> = ({
  active,
  children,
  primaryLabel,
  onPrimary,
  metrics: metricsProp,
}) => {
  const history = useHistory();
  const [metrics, setMetrics] = useState<Metric[]>(
    metricsProp || [
      ['Total Modules', 0, ''],
      ['Learners', 0, ''],
      ['Passed', 0, ''],
      ['In Progress', 0, 'blue'],
      ['Overdue', 0, 'amber'],
      ['Expired', 0, 'red'],
    ],
  );

  const loadMetrics = useCallback(async () => {
    if (metricsProp) {
      setMetrics(metricsProp);
      return;
    }
    try {
      const [modRes, progressRes] = await Promise.all([
        callAPIAsync(serviceType.COMMON, `${endPoint.TRAINING}/admin/modules`, 'GET', null),
        callAPIAsync(serviceType.COMMON, `${endPoint.TRAINING}/admin/progress`, 'GET', null),
      ]);
      const summary = progressRes?.code === 1 ? progressRes.data?.summary || {} : {};
      setMetrics([
        ['Total Modules', modRes?.code === 1 ? (modRes.data || []).length : 0, ''],
        ['Learners', summary.learners || 0, ''],
        ['Passed', summary.passed || 0, ''],
        ['In Progress', summary.inProgress || 0, 'blue'],
        ['Overdue', summary.overdue || 0, 'amber'],
        ['Expired', summary.expired || 0, 'red'],
      ]);
    } catch {
      /* keep previous */
    }
  }, [metricsProp]);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  useEffect(() => {
    if (metricsProp) setMetrics(metricsProp);
  }, [metricsProp]);

  const go = (key: TrainingAdminSection) => {
    if (key === 'staff') {
      history.push('/training-admin/staff');
      return;
    }
    if (key === 'certificates') {
      history.push('/training-admin/certificates');
      return;
    }
    if (key === 'progress') {
      history.push('/training-admin?section=progress');
      return;
    }
    history.push('/training-admin');
  };

  return (
    <Layout title="Training admin">
      <div className="ast-page">
        <header className="ast-heading">
          <div>
            <h1>Training Admin</h1>
            <p>Manage modules, staff assignments, progress and certificates</p>
          </div>
          {primaryLabel && onPrimary ? (
            <button type="button" className="ast-primary" onClick={onPrimary}>
              <PlusOutlined /> {primaryLabel}
            </button>
          ) : null}
        </header>

        <section className="ast-metrics">
          {metrics.map(([label, value, tone]) => (
            <article key={label} className={`ast-metric ${tone}`.trim()}>
              <strong>{value}</strong>
              <span>{label}</span>
            </article>
          ))}
        </section>

        <nav className="ast-tabs" aria-label="Training admin sections">
          {SECTION_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={active === item.key ? 'active' : ''}
              onClick={() => go(item.key)}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        {children}
      </div>
    </Layout>
  );
};
