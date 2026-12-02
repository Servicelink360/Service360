import React, { useEffect, useState } from 'react';
import NewReports from '@app/containers/reports/new-reports';
import { PPE_REPORT_CATEGORY } from '@app/constants/statusUser';
import { PPE_SAMPLE_TEMPLATES } from '@app/library/report-templates/ppeReportTemplate';
import { seedPpeSampleReports } from '@app/library/report-templates/seedSampleReports';
import { Spin } from 'antd';

/**
 * Fill / list PPE reports using PPE report templates (same UX as New Reports).
 * Seeds sample templates + demo submissions only when REACT_APP_ALLOW_SAMPLE_SEED
 * or REACT_APP_DEMO_MODE is enabled (off in production by default).
 */
const PpeReportPage: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [seedKey, setSeedKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await seedPpeSampleReports(PPE_SAMPLE_TEMPLATES);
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
        <Spin tip="Preparing PPE reports…" />
      </div>
    );
  }

  return (
    <NewReports
      key={`ppe-reports-${seedKey}`}
      lockedTemplateCategory={PPE_REPORT_CATEGORY}
      pageTitle="sidebar.ppeReport"
    />
  );
};

export default PpeReportPage;
