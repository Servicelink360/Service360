export function formatWhen(value?: string | Date | null, timeZone = 'Australia/Sydney') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-AU', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relativeWhen(value?: string | Date | null) {
  if (!value) return '—';
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '—';
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))} min ago`;
  if (diff < 86_400_000) {
    const hours = Math.max(1, Math.round(diff / 3_600_000));
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }
  if (diff < 172_800_000) return 'Yesterday';
  return formatWhen(value);
}

export function formatEventTime(value?: string | Date | null, timeZone = 'Australia/Sydney') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-AU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateHeading(value?: string | Date | null, timeZone = 'Australia/Sydney') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const day = date.toLocaleDateString('en-CA', { timeZone });
  const today = new Date().toLocaleDateString('en-CA', { timeZone });
  const label = date.toLocaleDateString('en-AU', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return day === today ? `Today, ${label}` : label;
}

export const RANGE_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'custom', label: 'Custom' },
];
