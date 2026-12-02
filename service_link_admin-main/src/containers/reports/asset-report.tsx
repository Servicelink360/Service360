import React, { useEffect, useState } from 'react';
import NewReports from '@app/containers/reports/new-reports';
import { ASSET_REPORT_CATEGORY } from '@app/constants/statusUser';
import { ASSET_SAMPLE_TEMPLATES } from '@app/library/report-templates/assetReportTemplate';
import { seedAssetSampleReports } from '@app/library/report-templates/seedSampleReports';
import { Spin } from 'antd';

/**
 * Fill / list Asset reports using ASSET report templates (same UX as New Reports).
 * Seeds sample templates + demo submissions only when REACT_APP_ALLOW_SAMPLE_SEED
 * or REACT_APP_DEMO_MODE is enabled (off in production by default).
 */
const AssetReportPage: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [seedKey, setSeedKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await seedAssetSampleReports(ASSET_SAMPLE_TEMPLATES);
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
        <Spin tip="Preparing Asset reports…" />
      </div>
    );
  }

  return (
    <NewReports
      key={`asset-reports-${seedKey}`}
      lockedTemplateCategory={ASSET_REPORT_CATEGORY}
      pageTitle="sidebar.assetReport"
    />
  );
};

export default AssetReportPage;
