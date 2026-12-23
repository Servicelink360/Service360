export const GROUP_WINDOW_MINUTES = 5;

function sameGroup(a: any, b: any, windowMs: number) {
  if (!a || !b) return false;
  if (String(a.userId || '') !== String(b.userId || '')) return false;
  if (String(a.module || '') !== String(b.module || '')) return false;
  if (String(a.action || '') !== String(b.action || '')) return false;
  const gap = Math.abs(new Date(a.createdAt || a.created_at).getTime() - new Date(b.createdAt || b.created_at).getTime());
  return Number.isFinite(gap) && gap <= windowMs;
}

export function groupTimeline(rows: any[], windowMinutes = GROUP_WINDOW_MINUTES) {
  const windowMs = Math.max(1, windowMinutes) * 60_000;
  const groups: Array<{ key: string; items: any[] }> = [];
  for (const row of rows || []) {
    const last = groups[groups.length - 1];
    if (last && sameGroup(last.items[last.items.length - 1], row, windowMs)) {
      last.items.push(row);
      continue;
    }
    groups.push({ key: `group-${row.id}`, items: [row] });
  }
  return groups;
}

export function groupTitle(items: any[]) {
  const summaries = [...new Set(items.map((row) => String(row.summary || '').trim()).filter(Boolean))];
  if (items.length > 1 && summaries.length === 1) {
    if (summaries[0] === 'Updated a scheduled task') return 'Updated scheduled tasks';
    if (summaries[0] === 'Updated a report') return 'Updated reports';
    if (summaries[0] === 'Created a Library folder') return 'Created Library folders';
    if (/uploaded a file to the library/i.test(summaries[0])) return `Uploaded ${items.length} files to the Library`;
    return summaries[0];
  }
  return items[0]?.summary || 'Activity';
}

export function eventTitle(row: any) {
  return String(row?.summary || 'Activity');
}

export function recordNameOf(row: any) {
  return String(row?.recordName || row?.record_name || '').trim();
}
