import React, { useEffect, useState } from 'react';
import NewReports from '@app/containers/reports/new-reports';
import { INCIDENT_REPORT_CATEGORY } from '@app/constants/statusUser';
import { INCIDENT_REPORT_TEMPLATE } from '@app/library/report-templates/incidentReportTemplate';
import { seedIncidentSampleReports } from '@app/library/report-templates/seedSampleReports';
import { Spin } from 'antd';

/**
 * Fill / list Incident Reports using INCIDENT report templates (staff + admin).
 * Seeds sample template + demo submissions only when REACT_APP_ALLOW_SAMPLE_SEED
 * or REACT_APP_DEMO_MODE is enabled (off in production by default).
 */
const IncidentReportPage: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [seedKey, setSeedKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await seedIncidentSampleReports([INCIDENT_REPORT_TEMPLATE]);
      } catch {
        /* ignore */
      }
      if (!cancelled) {
        setSeedKey((n) => n + 1);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div style={{ padding: 48, textAlign: 'center' }}>
        <Spin tip="Preparing incident reports…" />
      </div>
    );
  }

  return (
    <NewReports
      key={`incident-reports-${seedKey}`}
      lockedTemplateCategory={INCIDENT_REPORT_CATEGORY}
      pageTitle="sidebar.incidentReport"
    />
  );
};

export default IncidentReportPage;
