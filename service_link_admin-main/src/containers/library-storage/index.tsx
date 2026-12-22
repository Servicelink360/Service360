import Layout from '@app/components/layout/Layout';
import { callAPIAsync } from '@app/library/helpers/api';
import serviceType from '@app/constants/serviceType';
import { Button, Select, message } from 'antd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './library-storage.css';

type LibraryStorageSettings = {
  usedBytes: number;
  files: number;
  deleted: number;
  utilisation: number;
  maxFileMb: number;
  storageQuotaBytes: number;
  allowedTypes: string[];
  deletedRetention: string;
  fileSizeOptionsMb: number[];
  platformMaxFileMb: number;
  quotaEditable: boolean;
  typeOptions: string[];
  retentionOptions: string[];
};

const TYPE_LABELS: Record<string, string> = {
  pdf: 'PDF',
  word: 'Word',
  excel: 'Excel',
  powerpoint: 'PowerPoint',
  images: 'Images',
  zip: 'ZIP',
  text: 'Text files',
  opendocument: 'OpenDocument',
};

const RETENTION_LABELS: Record<string, string> = {
  never: 'Never — manual deletion only',
  '7': '7 days',
  '30': '30 days',
  '90': '90 days',
  '365': '365 days',
};

function formatSize(bytes?: number | null) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(bytes % (1024 * 1024 * 1024) === 0 ? 0 : 1)} GB`;
}

function fileSizeLabel(mb: number) {
  return mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`;
}

const LibraryStoragePage: React.FC = () => {
  const [data, setData] = useState<LibraryStorageSettings | null>(null);
  const [maxFileMb, setMaxFileMb] = useState(25);
  const [allowedTypes, setAllowedTypes] = useState<string[]>([]);
  const [deletedRetention, setDeletedRetention] = useState('never');
  const [saving, setSaving] = useState(false);

  const apply = (next: LibraryStorageSettings) => {
    setData(next);
    setMaxFileMb(next.maxFileMb);
    setAllowedTypes(next.allowedTypes || []);
    setDeletedRetention(next.deletedRetention || 'never');
  };

  const load = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/settings', 'GET');
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load Library & Storage settings');
      return;
    }
    apply(res.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!data) return false;
    return maxFileMb !== data.maxFileMb
      || deletedRetention !== data.deletedRetention
      || allowedTypes.slice().sort().join() !== (data.allowedTypes || []).slice().sort().join();
  }, [allowedTypes, data, deletedRetention, maxFileMb]);

  const save = async (reset = false) => {
    setSaving(true);
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/settings', 'PATCH', reset
      ? { reset: true }
      : { maxFileMb, allowedTypes, deletedRetention });
    setSaving(false);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save Library & Storage settings');
      return;
    }
    apply(res.data);
    message.success(reset ? 'Library settings restored to defaults' : 'Library settings saved');
  };

  const copySettings = async () => {
    if (!data) return;
    const text = [
      `Maximum file size: ${fileSizeLabel(maxFileMb)}`,
      `Total Library storage limit: ${formatSize(data.storageQuotaBytes)}`,
      `Allowed file types: ${allowedTypes.map((item) => TYPE_LABELS[item] || item).join(', ')}`,
      `Deleted items policy: ${RETENTION_LABELS[deletedRetention] || deletedRetention}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      message.success('Settings copied');
    } catch {
      message.error('Could not copy settings');
    }
  };

  const utilisation = data ? Math.min(100, (data.utilisation || 0) * 100) : 0;

  return (
    <Layout>
      <div className="s360-library-storage">
        <div className="s360-library-storage-card">
          <div className="s360-library-storage-head">
            <div className="s360-library-storage-mark">▣</div>
            <div>
              <h1>Library & Storage</h1>
              <p>Manage file uploads, storage and retention policies</p>
            </div>
          </div>

          <section>
            <h2>Storage overview</h2>
            <div className="s360-library-storage-stats">
              <div><span>Storage used</span><strong>{formatSize(data?.usedBytes)}</strong></div>
              <div><span>Total files</span><strong>{data?.files ?? '—'}</strong></div>
              <div><span>Deleted items</span><strong>{data?.deleted ?? '—'}</strong></div>
            </div>
            <div className="s360-library-storage-meter-label">
              <span>Storage utilisation</span>
              <span>{utilisation.toFixed(2)}% used</span>
            </div>
            <div className="s360-library-storage-meter" aria-hidden>
              <span style={{ width: `${Math.max(utilisation, utilisation > 0 ? 1 : 0)}%` }} />
            </div>
          </section>

          <section>
            <h2>Upload settings</h2>
            <div className="s360-library-storage-grid">
              <label>
                Maximum file size
                <Select
                  value={maxFileMb}
                  onChange={setMaxFileMb}
                  options={(data?.fileSizeOptionsMb || [25]).map((value) => ({ value, label: fileSizeLabel(value) }))}
                />
                <small>Maximum size of each uploaded file. Platform limit {data?.platformMaxFileMb || 50} MB.</small>
              </label>
              <label>
                Total Library storage limit
                <Select
                  value={data?.storageQuotaBytes}
                  disabled
                  options={[{ value: data?.storageQuotaBytes, label: formatSize(data?.storageQuotaBytes) }]}
                />
                <small>Maximum storage for the organisation. Set by the platform.</small>
              </label>
            </div>
            <div className="s360-library-storage-types">
              <span>Allowed file types</span>
              <div>
                {(data?.typeOptions || Object.keys(TYPE_LABELS)).map((item) => (
                  <label key={item}>
                    <input
                      type="checkbox"
                      checked={allowedTypes.includes(item)}
                      onChange={(event) => {
                        setAllowedTypes((current) => (
                          event.target.checked ? [...current, item] : current.filter((value) => value !== item)
                        ));
                      }}
                    />
                    {TYPE_LABELS[item] || item}
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section>
            <h2>Deleted items policy</h2>
            <label>
              Automatically permanently delete items after
              <Select
                value={deletedRetention}
                onChange={setDeletedRetention}
                options={(data?.retentionOptions || ['never']).map((value) => ({
                  value,
                  label: RETENTION_LABELS[value] || value,
                }))}
              />
              <small>
                {deletedRetention === 'never'
                  ? 'Deleted files continue to occupy storage until permanently removed.'
                  : 'This permanently deletes items that have been in Deleted longer than the selected period.'}
              </small>
            </label>
          </section>

          <div className="s360-library-storage-actions">
            <Button onClick={() => void save(true)} disabled={saving}>Reset defaults</Button>
            <Button onClick={() => void copySettings()}>Copy settings</Button>
            <Button type="primary" onClick={() => void save(false)} disabled={!dirty || saving}>Save</Button>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default LibraryStoragePage;
