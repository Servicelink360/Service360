import * as moment from 'moment';

export const AU_TIMEZONE = 'Australia/Sydney';

/**
 * Minutes east of UTC for Australia/Sydney at the given instant (handles DST).
 * e.g. +600 in standard time, +660 in daylight saving.
 */
export function sydneyOffsetMinutes(at: Date = new Date()): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: AU_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf
      .formatToParts(at)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const asUtc = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour === 24 ? 0 : +parts.hour,
    +parts.minute,
    +parts.second,
  );
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Moment at the same instant, displayed in Sydney wall time (DST-aware). */
export function momentSydney(value?: string | Date | null) {
  if (value == null || value === '') return null;
  const m = moment(value);
  if (!m.isValid()) return null;
  return m.clone().utcOffset(sydneyOffsetMinutes(m.toDate()));
}

/** Start/end of "today" in Australia/Sydney as DB-friendly local strings. */
export function sydneyTodayRange(at: Date = new Date()) {
  const offsetMin = sydneyOffsetMinutes(at);
  const wall = moment(at).utcOffset(offsetMin);
  return {
    startDate: wall.clone().startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    endDate: wall.clone().endOf('day').format('YYYY-MM-DD HH:mm:ss'),
  };
}
