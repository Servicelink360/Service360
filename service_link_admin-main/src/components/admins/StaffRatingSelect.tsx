import { DeleteOutlined, DownOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Divider, Empty, Input, Popover, Space, message } from 'antd';
import React, { useEffect, useMemo, useState } from 'react';

const DEFAULT_RATINGS = ['1', '2', '3', 'Other'];
const RATINGS_STORAGE_KEY = 'staff-ratings-list-v2';

function normalizeRatingLabel(raw: unknown): string {
  return String(raw ?? '').trim();
}

function loadRatingOptions(): string[] {
  try {
    const raw = localStorage.getItem(RATINGS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_RATINGS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_RATINGS];
    const labels = parsed
      .map((n) => normalizeRatingLabel(n))
      .filter(Boolean);
    return Array.from(new Set([...DEFAULT_RATINGS, ...labels]));
  } catch {
    return [...DEFAULT_RATINGS];
  }
}

function saveRatingOptions(options: string[]) {
  try {
    localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(options));
  } catch {
    /* ignore */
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

type Props = {
  value?: number | string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
};

/** Select-or-add rating — same UX as personnel type (supports Other). */
const StaffRatingSelect: React.FC<Props> = ({ value, onChange, disabled }) => {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<string[]>(() => loadRatingOptions());
  const [newLabel, setNewLabel] = useState('');

  const selected = useMemo(() => toRatingsFormValue(value), [value]);

  useEffect(() => {
    if (!open) return;
    setOptions(loadRatingOptions());
  }, [open]);

  useEffect(() => {
    if (!selected) return;
    setOptions((prev) => {
      if (prev.some((opt) => opt.toLowerCase() === selected.toLowerCase())) return prev;
      const next = [...prev, selected];
      saveRatingOptions(next);
      return next;
    });
  }, [selected]);

  const selectRating = (rating: string) => {
    onChange?.(rating);
    setOpen(false);
  };

  const handleAdd = () => {
    const label = normalizeRatingLabel(newLabel);
    if (!label) {
      message.warning('Enter a rating first');
      return;
    }
    const existing = options.find((opt) => opt.toLowerCase() === label.toLowerCase());
    if (existing) {
      setNewLabel('');
      selectRating(existing);
      return;
    }
    const next = [...options, label];
    setOptions(next);
    saveRatingOptions(next);
    setNewLabel('');
    message.success(`Rating added: ${label}`);
    selectRating(label);
  };

  const removeRating = (rating: string) => {
    if (DEFAULT_RATINGS.some((opt) => opt.toLowerCase() === rating.toLowerCase())) {
      message.warning('Default ratings cannot be removed');
      return;
    }
    const next = options.filter((opt) => opt.toLowerCase() !== rating.toLowerCase());
    setOptions(next);
    saveRatingOptions(next);
    if (selected?.toLowerCase() === rating.toLowerCase()) onChange?.(undefined);
    message.success(`Rating removed: ${rating}`);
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
              key={rating}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderBottom: '1px solid #f0f0f0',
                cursor: 'pointer',
                background:
                  selected?.toLowerCase() === rating.toLowerCase() ? '#f6ffed' : undefined,
              }}
              onClick={() => selectRating(rating)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  selectRating(rating);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span style={{ flex: 1, fontSize: 14, color: 'rgba(0, 0, 0, 0.88)' }}>
                {rating}
              </span>
              {!DEFAULT_RATINGS.some((opt) => opt.toLowerCase() === rating.toLowerCase()) ? (
                <Button
                  type="text"
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  aria-label={`Remove ${rating}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    removeRating(rating);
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
              handleAdd();
            }}
            onClick={(event) => event.stopPropagation()}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
              handleAdd();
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
              {selected || 'Select or add rating'}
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
