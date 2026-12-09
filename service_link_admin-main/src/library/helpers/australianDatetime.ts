import moment, { Moment } from 'moment';
import { dateFormat, dateTimeFormat } from '@app/config/data.config';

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

/** @deprecated Prefer momentAu / AU_TIMEZONE — kept for callers that expect a fixed offset string. */
export const AU_UTC_OFFSET = '+10:00';

/** Moment at the same instant, displayed in Sydney wall time (DST-aware). */
export function momentAu(value?: string | Date | null): Moment | null {
  if (value == null || value === '') return null;
  const m = moment(value);
  if (!m.isValid()) return null;
  return m.clone().utcOffset(sydneyOffsetMinutes(m.toDate()));
}

export function formatAuDate(value?: string | Date | null): string {
  const m = momentAu(value);
  return m ? m.format(dateFormat) : '—';
}

export function formatAuTime(value?: string | Date | null): string {
  const m = momentAu(value);
  return m ? m.format('HH:mm:ss') : '—';
}

export function formatAuDateTime(value?: string | Date | null): string {
  const m = momentAu(value);
  return m ? m.format(dateTimeFormat) : '—';
}

const AU_DATE_TIME_WITH_SECONDS = 'DD/MM/YYYY HH:mm:ss';

/** Ant Design DatePicker value (DD/MM/YYYY HH:mm:ss) in Sydney wall time. */
export function toAuDatePickerValue(value?: string | Date | null): Moment | null {
  const m = momentAu(value);
  if (!m) return null;
  return moment(m.format(AU_DATE_TIME_WITH_SECONDS), AU_DATE_TIME_WITH_SECONDS);
}

/** Persist picker wall-clock time as UTC ISO for the API (Sydney offset at that day). */
export function auDatePickerToISO(value?: Moment | null): string | undefined {
  if (!value || !moment.isMoment(value) || !value.isValid()) return undefined;
  const wall = value.format('YYYY-MM-DD HH:mm:ss');
  // Interpret wall clock as Sydney local for that calendar day (DST at noon that day).
  const noonGuess = moment(`${value.format('YYYY-MM-DD')} 12:00:00`, 'YYYY-MM-DD HH:mm:ss');
  const offsetMin = sydneyOffsetMinutes(noonGuess.toDate());
  return moment(wall, 'YYYY-MM-DD HH:mm:ss').utcOffset(offsetMin, true).toISOString();
}
