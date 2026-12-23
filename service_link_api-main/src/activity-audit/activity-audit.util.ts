import { createHash, randomUUID } from 'crypto';

export const ONLINE_THRESHOLD_SECONDS = 300;

const SENSITIVE_KEY = /pass(word)?|token|secret|authorization|cookie|otp|salt|refresh/i;

export type ClientMeta = {
  ipAddress: string;
  userAgent: string;
  browser: string;
  operatingSystem: string;
  deviceType: string;
  platform: string;
};

export function newSessionId(): string {
  return randomUUID();
}

export function hashToken(token: string): string {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

export function clientMetaFromRequest(req: any): ClientMeta {
  const headers = req?.headers || {};
  const forwarded = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ipAddress = forwarded || String(req?.ip || req?.raw?.ip || '').replace('::ffff:', '');
  const userAgent = String(headers['user-agent'] || '');
  const hinted = String(headers['x-app-platform'] || req?.body?.platform || '').trim();
  return {
    ipAddress: ipAddress.slice(0, 64),
    userAgent: userAgent.slice(0, 500),
    browser: detectBrowser(userAgent),
    operatingSystem: detectOs(userAgent),
    deviceType: detectDevice(userAgent),
    platform: detectPlatform(userAgent, hinted),
  };
}

export function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  return ua ? 'Other' : 'Unknown';
}

export function detectOs(ua: string): string {
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return ua ? 'Other' : 'Unknown';
}

export function detectDevice(ua: string): string {
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function detectPlatform(ua: string, hinted?: string): string {
  const hint = String(hinted || '').toLowerCase();
  if (hint === 'ios' || hint === 'android' || hint === 'web') return hint === 'ios' ? 'iOS' : hint === 'android' ? 'Android' : 'Web';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  return 'Web';
}

export function isQuietActivityPath(path: string): boolean {
  return /mark(all)?[a-z]*(opened|unread|read)|staff-view|staff-acted/i.test(String(path || ''));
}

export function moduleFromPath(path: string): string {
  const value = String(path || '').toLowerCase();
  if (value.includes('/auth')) return 'Authentication';
  if (value.includes('/messages')) return 'Messages';
  if (value.includes('/tickets')) return 'Tickets';
  if (value.includes('/field-photos')) return 'Camera';
  if (
    value.includes('/report')
    || value.includes('/monthly-report')
    || value.includes('/user-tasks/updatereport')
    || value.includes('/user-tasks/createcustomerreports')
    || value.includes('/user-tasks/updatecustomerreports')
    || value.includes('/user-tasks/updatereportitem')
  ) return 'Reports';
  if (value.includes('/user-tasks') || value.includes('/schedule') || /\/tasks(\/|\?|$)/.test(value)) return 'Tasks';
  if (value.includes('/users') || value.includes('/roles') || value.includes('/admin')) return 'Users & Roles';
  if (value.includes('/staff') || value.includes('/customers') || value.includes('/companies') || value.includes('/sites') || value.includes('/services')) return 'Directory';
  if (value.includes('/library')) return 'Library';
  if (value.includes('/staff-credentials') || value.includes('/credential')) return 'Staff Credentials';
  if (value.includes('/assets')) return 'Assets';
  if (value.includes('/ppe')) return 'PPE';
  if (value.includes('/invoices') || value.includes('/consumables')) return 'Finance';
  if (value.includes('/settings') || value.includes('/activity-audit/settings')) return 'Settings';
  if (value.includes('/activity-audit')) return 'Security';
  return 'Application';
}

export function activitySummary(action: string, moduleName: string, path = ''): string {
  const value = String(path || '').toLowerCase();
  const verb = String(action || '').toLowerCase();
  if (verb === 'login') return 'Signed in';
  if (verb === 'logout') return 'Signed out';
  if (verb === 'login_failed' || verb === 'failed_login') return 'Failed login attempt';
  if (verb === 'session_revocation' || value.includes('/revoke')) return 'Revoked a session';
  if (verb === 'settings_change') return 'Updated Activity & Audit settings';
  if (value.includes('/messages/send')) return 'Sent a message';
  if (value.includes('/messages/') && value.includes('/delete')) return 'Deleted a message';
  if (value.includes('/user-tasks/updatereport') || value.includes('/user-tasks/updatereportitem')) return 'Uploaded a report';
  if (value.includes('/user-tasks/createcustomerreports')) return 'Created customer reports';
  if (value.includes('/user-tasks/updatecustomerreports')) return 'Updated a customer report';
  if (value.includes('/user-tasks/checkin')) return 'Checked in to a task';
  if (value.includes('/user-tasks/checkout')) return 'Checked out of a task';
  if (value.includes('/user-tasks/tasksuccess')) return 'Completed a task';
  if (value.includes('/report-faults/createcomment')) return 'Commented on a fault report';
  if (value.includes('/report-faults') && (verb === 'create' || verb === 'upload')) return 'Submitted a fault report';
  if (value.includes('/tickets/createcomment')) return 'Commented on a ticket';
  if (value.includes('/tickets') && verb === 'create') return 'Created a ticket';
  if (moduleName === 'Camera' && (verb === 'upload' || verb === 'create')) return 'Uploaded a field photograph';
  if (moduleName === 'Library' && (verb === 'upload' || verb === 'file_upload')) return 'Uploaded a file to the Library';
  if (moduleName === 'Library' && (verb === 'create' || verb === 'folder_create')) return 'Created a Library folder';
  if (moduleName === 'Library' && verb === 'rename') return 'Renamed a Library item';
  if (moduleName === 'Library' && verb === 'move') return 'Moved a Library item';
  if (moduleName === 'Library' && verb === 'copy') return 'Copied a Library item';
  if (moduleName === 'Library' && verb === 'delete') return 'Deleted a Library item';
  if (moduleName === 'Library' && verb === 'restore') return 'Restored a Library item';
  if (moduleName === 'Library' && (verb === 'permanent_delete' || verb === 'retention_delete')) return 'Permanently deleted a Library item';
  if (moduleName === 'Reports' && verb === 'view') return 'Viewed a report';
  if (moduleName === 'Reports' && (verb === 'create' || verb === 'upload')) return 'Uploaded a report';
  if (moduleName === 'Tasks' && (verb === 'update' || verb === 'create')) return verb === 'create' ? 'Created a task' : 'Updated a scheduled task';
  const verbs: Record<string, string> = {
    create: 'Created',
    update: 'Updated',
    delete: 'Deleted',
    permanent_delete: 'Permanently deleted',
    session_revocation: 'Revoked',
    settings_change: 'Updated',
    upload: 'Uploaded',
    file_upload: 'Uploaded',
    export: 'Exported',
    restore: 'Restored',
    assign: 'Assigned',
    approve: 'Approved',
    verify: 'Verified',
    reject: 'Rejected',
    view: 'Viewed',
  };
  const nouns: Record<string, string> = {
    Authentication: 'a sign-in record',
    Library: 'a Library item',
    Reports: 'a report',
    Camera: 'a field photo',
    Tasks: 'a task',
    Security: 'a security record',
    Settings: 'a setting',
    Directory: 'a directory record',
    'Users & Roles': 'a user or role',
    'Staff Credentials': 'a staff credential',
    Assets: 'an asset',
    PPE: 'a PPE record',
    Finance: 'a finance record',
    Application: 'an application record',
    Messages: 'a message',
    Tickets: 'a ticket',
  };
  const actionLabel = verbs[verb] || verb.replace(/_/g, ' ');
  const noun = nouns[moduleName] || `a ${moduleName || 'application'} record`;
  return `${actionLabel.charAt(0).toUpperCase()}${actionLabel.slice(1)} ${noun}`;
}

export function clipActivitySummary(value: string): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= 255) return text;
  return `${text.slice(0, 252)}…`;
}

export function directedActivitySummary(fromName: string, phrase: string, toName?: string | null): string {
  const from = String(fromName || '').trim() || 'A user';
  const to = String(toName || '').trim();
  return clipActivitySummary(to ? `${from} ${phrase} ${to}` : `${from} ${phrase}`);
}

export function joinActivityNames(names: Array<string | null | undefined>): string {
  const unique = [...new Set(names.map((name) => String(name || '').trim()).filter(Boolean))];
  if (unique.length <= 1) return unique[0] || '';
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, 2).join(', ')} and ${unique.length - 2} others`;
}

export function displayActivitySummary(summary: string | null | undefined, action: string, moduleName: string) {
  const raw = String(summary || '').trim();
  if (/^folder create a library item$/i.test(raw)) return 'Created a Library folder';
  if (/^file upload a library item$/i.test(raw)) return 'Uploaded a file to the Library';
  if (/^rename a library item$/i.test(raw)) return 'Renamed a Library item';
  if (/^move a library item$/i.test(raw)) return 'Moved a Library item';
  if (/^copy a library item$/i.test(raw)) return 'Copied a Library item';
  if (/^retention delete a library item$/i.test(raw)) return 'Permanently deleted a Library item';
  if (
    !raw
    || /^(create|update|delete|upload|export|view|restore|assign|permanent_delete)\s+/i.test(raw)
    || /^Library\s+/i.test(raw)
    || /^Created a security record$/i.test(raw)
    || /^File upload a Library item$/i.test(raw)
    || /^(create|update|delete|upload|export|permanent_delete)\s+(Library|Reports|Tasks|Security|Messages)$/i.test(raw)
  ) {
    if (/^Created a security record$/i.test(raw) || (moduleName === 'Security' && String(action).toLowerCase() === 'create')) {
      return 'Revoked a session';
    }
    return activitySummary(action, moduleName);
  }
  return raw;
}

export function actionFromMethod(method: string, path: string): string {
  const verb = String(method || 'GET').toUpperCase();
  const value = String(path || '').toLowerCase();
  if (value.includes('/download') || value.includes('/pdf') || value.includes('/export')) return 'export';
  if (value.includes('/restore')) return 'restore';
  if (value.includes('/permanent')) return 'permanent_delete';
  if (value.includes('/approve')) return 'approve';
  if (value.includes('/verify')) return 'verify';
  if (value.includes('/reject')) return 'reject';
  if (value.includes('/assign')) return 'assign';
  if (verb === 'POST' && (value.includes('/files') || value.includes('/upload'))) return 'upload';
  if (verb === 'GET') return 'view';
  if (verb === 'POST') return 'create';
  if (verb === 'PATCH' || verb === 'PUT') return 'update';
  if (verb === 'DELETE') return 'delete';
  return verb.toLowerCase();
}

const DISPLAY_HIDDEN_KEY = /pass(word)?|token|secret|authorization|cookie|otp|salt|refresh|body|message|attach/i;

export function displayAuditValues(value: unknown, depth = 0): unknown {
  if (value == null || depth > 3) return value == null ? null : '[truncated]';
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => displayAuditValues(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = DISPLAY_HIDDEN_KEY.test(key) ? '[redacted]' : displayAuditValues(item, depth + 1);
  }
  return out;
}

export function sanitiseRecord(value: unknown, depth = 0): unknown {
  if (value == null || depth > 3) return value == null ? null : '[truncated]';
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return '[file]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitiseRecord(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : sanitiseRecord(item, depth + 1);
  }
  return out;
}

function zonedYmd(date: Date, timeZone: string) {
  return date.toLocaleDateString('en-CA', { timeZone });
}

function addDaysYmd(ymd: string, days: number) {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function zonedMidnight(ymd: string, timeZone: string) {
  let utc = Date.parse(`${ymd}T00:00:00Z`);
  for (let i = 0; i < 3; i += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utc));
    const value = (type: string) => parts.find((part) => part.type === type)?.value || '00';
    const shown = Date.parse(`${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}:${value('second')}Z`);
    const wanted = Date.parse(`${ymd}T00:00:00Z`);
    utc += wanted - shown;
  }
  return new Date(utc);
}

export function rangeBounds(query: Record<string, string | undefined>, timeZone = 'Australia/Sydney'): { from: Date; to: Date } {
  const to = query.to ? new Date(query.to) : new Date();
  const range = String(query.range || '7d');
  if (query.from) return { from: new Date(query.from), to };
  const today = zonedYmd(to, timeZone);
  let start = today;
  if (range === '30d') start = addDaysYmd(today, -29);
  else if (range === 'month') start = `${today.slice(0, 8)}01`;
  else if (range !== 'today') start = addDaysYmd(today, -6);
  return { from: zonedMidnight(start, timeZone), to };
}

export function pageLimit(query: Record<string, string | undefined>) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
}
