import { DeleteOutlined, DownOutlined, PlusOutlined } from '@ant-design/icons';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import { Button, Divider, Empty, Input, Popover, Space, message } from 'antd';
import React, { useEffect, useMemo, useState } from 'react';

const DEFAULT_RATINGS = ['1', '2', '3', 'Other'];
const RATINGS_STORAGE_KEY = 'staff-ratings-list-v2';

type RatingOption = { id?: number; label: string; isDefault?: boolean };

function normalizeRatingLabel(raw: unknown): string {
  return String(raw ?? '').trim();
}

function loadLocalRatingLabels(): string[] {
  try {
    const raw = localStorage.getItem(RATINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((n) => normalizeRatingLabel(n)).filter(Boolean);
  } catch {
    return [];
  }
}

/** Persist both numbers (1–3) and labels like Other. */
export function toRatingsFormValue(raw: unknown): string | undefined {
  if (raw == null || raw === '') return undefined;
  const label = normalizeRatingLabel(raw);
  if (!label) return undefined;
  if (label === '0') return 'Other';
  return label;
}

export function toRatingsApiValue(raw: unknown): string | number {
  const label = normalizeRatingLabel(raw);
  if (!label) return 0;
  if (/^\d+$/.test(label)) return Number(label);
  return label;
}

async function fetchRatingOptions(): Promise<RatingOption[]> {
  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USERS}/staff-rating-options`,
    'GET',
  );
  if (res?.code !== 1 || !Array.isArray(res.data)) {
    return DEFAULT_RATINGS.map((label) => ({ label, isDefault: true }));
  }
  return res.data
    .map((row: any) => ({
      id: row.id,
      label: normalizeRatingLabel(row.label),
      isDefault: !!row.isDefault,
    }))
    .filter((row: RatingOption) => row.label);
}

async function migrateLocalRatingLabels(existing: RatingOption[]) {
  const local = loadLocalRatingLabels();
  const known = new Set(existing.map((row) => row.label.toLowerCase()));
  for (const label of local) {
    if (DEFAULT_RATINGS.some((opt) => opt.toLowerCase() === label.toLowerCase())) continue;
    if (known.has(label.toLowerCase())) continue;
    await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.USERS}/staff-rating-options`,
      'POST',
      { label },
    );
    known.add(label.toLowerCase());
  }
}

type Props = {
  value?: number | string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
};

/** Select-or-add rating — options live in PostgreSQL. */
const StaffRatingSelect: React.FC<Props> = ({ value, onChange, disabled }) => {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<RatingOption[]>(
    DEFAULT_RATINGS.map((label) => ({ label, isDefault: true })),
  );
  const [newLabel, setNewLabel] = useState('');

  const selected = useMemo(() => toRatingsFormValue(value), [value]);

  const reload = async () => {
    const rows = await fetchRatingOptions();
    await migrateLocalRatingLabels(rows);
    const next = await fetchRatingOptions();
    setOptions(next);
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    if (!open) return;
    void reload();
  }, [open]);

  useEffect(() => {
    if (!selected) return;
    setOptions((prev) => {
      if (prev.some((opt) => opt.label.toLowerCase() === selected.toLowerCase())) return prev;
      return [...prev, { label: selected }];
    });
  }, [selected]);

  const selectRating = (rating: string) => {
    onChange?.(rating);
    setOpen(false);
  };

  const handleAdd = async () => {
    const label = normalizeRatingLabel(newLabel);
    if (!label) {
      message.warning('Enter a rating first');
      return;
    }
    const existing = options.find((opt) => opt.label.toLowerCase() === label.toLowerCase());
    if (existing) {
      setNewLabel('');
      selectRating(existing.label);
      return;
    }
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.USERS}/staff-rating-options`,
      'POST',
      { label },
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save rating');
      return;
    }
    setNewLabel('');
    message.success(`Rating added: ${label}`);
    await reload();
    selectRating(label);
  };

  const removeRating = async (rating: RatingOption) => {
    if (rating.isDefault || DEFAULT_RATINGS.some((opt) => opt.toLowerCase() === rating.label.toLowerCase())) {
      message.warning('Default ratings cannot be removed');
      return;
    }
    if (!rating.id) return;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.USERS}/staff-rating-options/${rating.id}`,
      'DELETE',
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not remove rating');
      return;
    }
    if (selected?.toLowerCase() === rating.label.toLowerCase()) onChange?.(undefined);
    message.success(`Rating removed: ${rating.label}`);
    await reload();
  };

  const panel = (
    <div
      style={{
        background: '#fff',
        borderRadius: 2,
        boxShadow: '0 3px 6px -4px rgba(0,0,0,.12), 0 6px 16px 0 rgba(0,0,0,.08)',
        width: 320,
        maxWidth: '90vw',
      }}
    >
      <div style={{ maxHeight: 240, overflowY: 'auto', padding: '4px 0' }}>
        {options.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No ratings yet" />
        ) : (
          options.map((rating) => (
            <div
              key={rating.id || rating.label}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderBottom: '1px solid #f0f0f0',
                cursor: 'pointer',
                background:
                  selected?.toLowerCase() === rating.label.toLowerCase() ? '#e5f3ea' : undefined,
              }}
              onClick={() => selectRating(rating.label)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  selectRating(rating.label);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span style={{ flex: 1, fontSize: 14, color: 'rgba(0, 0, 0, 0.88)' }}>
                {rating.label}
              </span>
              {!rating.isDefault &&
              !DEFAULT_RATINGS.some((opt) => opt.toLowerCase() === rating.label.toLowerCase()) ? (
                <Button
                  type="text"
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  aria-label={`Remove ${rating.label}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    void removeRating(rating);
                  }}
                />
              ) : null}
            </div>
          ))
        )}
      </div>
      <Divider style={{ margin: 0 }} />
      <div style={{ padding: '8px 12px' }}>
        <Space style={{ width: '100%' }}>
          <Input
            placeholder="Other rating name"
            value={newLabel}
            disabled={disabled}
            maxLength={40}
            onChange={(event) => setNewLabel(event.target.value)}
            onPressEnter={(event) => {
              event.preventDefault();
              void handleAdd();
            }}
            onClick={(event) => event.stopPropagation()}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
              void handleAdd();
            }}
          >
            Add
          </Button>
        </Space>
      </div>
    </div>
  );

  return (
    <div className="staff-rating-select-field">
      <Popover
        content={panel}
        trigger="click"
        open={open && !disabled}
        onOpenChange={(next) => {
          if (!disabled) setOpen(next);
          if (!next) setNewLabel('');
        }}
        placement="bottomLeft"
        overlayStyle={{ padding: 0 }}
        getPopupContainer={() => document.body}
      >
        <div
          className="staff-rating-select-trigger ant-select ant-select-single ant-select-show-arrow"
          style={{
            width: '100%',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.6 : 1,
          }}
          role="button"
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setOpen((prev) => !prev);
            }
          }}
        >
          <div className="ant-select-selector">
            <span
              className={
                selected
                  ? 'ant-select-selection-item'
                  : 'ant-select-selection-placeholder'
              }
              style={{
                color: selected ? 'rgba(0, 0, 0, 0.88)' : 'rgba(0, 0, 0, 0.25)',
                opacity: 1,
              }}
            >
              {selected || 'Select rating'}
            </span>
            <span className="ant-select-arrow" style={{ userSelect: 'none' }}>
              <DownOutlined />
            </span>
          </div>
        </div>
      </Popover>
      <style>{`
        .staff-rating-select-trigger .ant-select-selector {
          height: 32px;
          align-items: center;
          display: flex;
        }
      `}</style>
    </div>
  );
};

export default StaffRatingSelect;
