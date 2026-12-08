import { momentAu } from './australianDatetime';

/** Format elapsed time as classical clock "HH:MM:SS" (total hours, not days:hours). */
export function formatDurationMs(distanceMs: number): string {
  if (!Number.isFinite(distanceMs) || distanceMs <= 0) {
    return '—';
  }
  const totalSeconds = Math.floor(distanceMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatHoursBetween(checkIn?: string, checkOut?: string): string {
  if (!checkIn || !checkOut) return '—';
  const out = momentAu(checkOut);
  const inn = momentAu(checkIn);
  if (!out || !inn) return '—';
  const distance = out.valueOf() - inn.valueOf();
  if (distance <= 0) return '—';
  return formatDurationMs(distance);
}

/** API total field is seconds. */
export function formatTotalSeconds(totalSeconds: number): string {
  return formatDurationMs(totalSeconds * 1000);
}
