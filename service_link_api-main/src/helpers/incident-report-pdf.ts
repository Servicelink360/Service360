/**
 * WHS Incident Report PDF — matches Servicelink mockup (light-green panel headers).
 */
import * as fs from 'fs';
import * as path from 'path';

export type IncidentPdfImageResolver = (src: string) => Promise<string>;

export type IncidentPdfFormatters = {
  formatDate: (raw: unknown) => string;
  formatTime: (raw: unknown) => string;
  formatDateTime: (raw: unknown) => string;
  submittedByLabel: (row: any) => string;
  siteName: (row: any, items: any[]) => string;
  siteAddress: (row: any, items: any[]) => string;
  referenceDateLabel: (row: any, items: any[]) => string;
  parseMediaUrls: (value: unknown) => string[];
  resolveImageDataUri: IncidentPdfImageResolver;
  logoDataUri?: string;
};

function escapeHtml(unsafe: unknown): string {
  return String(unsafe ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(unsafe: unknown): string {
  return escapeHtml(unsafe).replace(/'/g, '&#39;');
}

function normName(name: unknown): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/:$/, '')
    .replace(/\s+/g, ' ');
}

function findByNames(items: any[], names: string[]): any | undefined {
  const wanted = names.map(normName);
  return (items || []).find((it) => wanted.includes(normName(it?.name)));
}

function findByIncludes(items: any[], needles: string[]): any | undefined {
  const list = needles.map((n) => n.toLowerCase());
  return (items || []).find((it) => {
    const n = normName(it?.name);
    return list.some((needle) => n.includes(needle));
  });
}

function rawValue(it: any): string {
  if (!it || it.value == null) return '';
  return String(it.value).trim();
}

function val(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

function display(v: unknown): string {
  const s = val(v);
  return s === '—' ? '<span class="ir-muted">—</span>' : escapeHtml(s);
}

function ynAnswer(raw: unknown): string {
  const yn = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (!yn) return '<span class="ir-muted">—</span>';
  const isYes = yn === 'YES' || yn === 'TRUE' || yn === '1';
  const isNo = yn === 'NO' || yn === 'FALSE' || yn === '0';
  const label = isYes ? 'Yes' : isNo ? 'No' : String(raw);
  const cls = isYes ? 'ir-answer yes' : isNo ? 'ir-answer no' : 'ir-answer';
  return `<span class="${cls}">${escapeHtml(label)}</span>`;
}

function typePill(text: string): string {
  if (!text) return display('');
  return `<span class="ir-pill ir-pill-type">${escapeHtml(text)}</span>`;
}

function severityValuePill(text: string): string {
  if (!text) return display('');
  const level = text.trim().toLowerCase();
  const cls =
    level === 'low'
      ? 'ir-pill-sev-low'
      : level === 'medium'
        ? 'ir-pill-sev-medium'
        : level === 'high' || level === 'critical'
          ? 'ir-pill-sev-high'
          : 'ir-pill-type';
  return `<span class="ir-pill ${cls}">${escapeHtml(text)}</span>`;
}

function field(label: string, valueHtml: string): string {
  return `<div class="ir-field"><span class="ir-label">${escapeHtml(
    label,
  )}</span><span class="ir-value">${valueHtml}</span></div>`;
}

function textBlock(value: unknown): string {
  const s = String(value ?? '').trim();
  if (!s) return '<div class="ir-text ir-muted">—</div>';
  return `<div class="ir-text">${escapeHtml(s)}</div>`;
}

function actionsList(text: string): string {
  if (!text) return textBlock('');
  let items = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^\d+[).]\s*/, '').replace(/^[-•*]\s*/, ''));
  if (items.length === 1 && /\d+[).]\s/.test(text)) {
    items = text
      .split(/(?=\d+[).]\s)/)
      .map((l) => l.replace(/^\d+[).]\s*/, '').trim())
      .filter(Boolean);
  }
  if (items.length <= 1) return textBlock(text);
  return `<ol class="ir-actions">${items
    .map((l, i) => `<li><span class="n">${i + 1}</span><span>${escapeHtml(l)}</span></li>`)
    .join('')}</ol>`;
}

const ICO: Record<string, string> = {
  clipboard:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M8 12h8M8 16h5"/></svg>',
  info: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  layers:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>',
  pin: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>',
  file: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>',
  cross:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2a2 2 0 0 0-2 2v5H4a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2h5v5c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2v-5h5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-5V4a2 2 0 0 0-2-2z"/></svg>',
  rain: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m16 14-3 5m-3-5-3 5m9-5-3 5"/></svg>',
  wrench:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  users:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  image:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>',
  pen: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  globe:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></svg>',
  phone:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>',
};

function panel(title: string, iconKey: keyof typeof ICO, body: string): string {
  return `<section class="ir-panel"><h2>${ICO[iconKey] || ''}${escapeHtml(
    title,
  )}</h2><div class="ir-body">${body}</div></section>`;
}

function formatGps(valIn: unknown): string {
  if (valIn == null || String(valIn).trim() === '') return '';
  try {
    const o = typeof valIn === 'string' ? JSON.parse(valIn) : valIn;
    if (o && typeof o === 'object') {
      const lat = (o as any).lat ?? (o as any).latitude;
      const lng = (o as any).lng ?? (o as any).lon ?? (o as any).longitude;
      if (lat != null && lng != null) {
        const a = Number(lat);
        const b = Number(lng);
        if (Number.isFinite(a) && Number.isFinite(b)) return `${a.toFixed(5)}, ${b.toFixed(5)}`;
        return `${lat}, ${lng}`;
      }
    }
  } catch {
    /* keep */
  }
  return String(valIn).trim();
}

async function photosHtml(
  value: unknown,
  parseMediaUrls: (v: unknown) => string[],
  resolve: IncidentPdfImageResolver,
): Promise<string> {
  const urls = parseMediaUrls(value);
  if (!urls.length) return textBlock('No evidence attached.');
  const parts: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    try {
      const uri = await resolve(urls[i]);
      parts.push(
        `<figure><img alt="Incident evidence ${i + 1}" src="${escapeAttr(uri)}" /></figure>`,
      );
    } catch {
      parts.push(`<figure><span class="ir-muted">Image unavailable</span></figure>`);
    }
  }
  return `<div class="ir-evidence">${parts.join('')}</div>`;
}

async function signatureHtml(value: unknown, resolve: IncidentPdfImageResolver): Promise<string> {
  const s = String(value ?? '').trim();
  if (!s) return display('');
  if (/^data:image\//i.test(s) || /^https?:\/\//i.test(s)) {
    try {
      const uri = await resolve(s);
      return `<img class="ir-signature" src="${escapeAttr(uri)}" alt="Reporter signature" />`;
    } catch {
      return '<span class="ir-muted">Signature unavailable</span>';
    }
  }
  return `<span class="ir-sign-text">${escapeHtml(s)}</span>`;
}

function reportWhen(items: any[], row: any, fmt: IncidentPdfFormatters) {
  const combined = findByNames(items, ['Report date & time', 'Report datetime']);
  if (combined && rawValue(combined)) {
    const full = fmt.formatDateTime(combined.value);
    const m = full.match(/^(.+?)\s+(\d{1,2}:\d{2}\s*[AP]M)$/i);
    if (m) return { date: m[1], time: m[2] };
    return { date: full, time: '' };
  }
  const d = findByNames(items, ['Report date']);
  const t = findByNames(items, ['Report time']);
  return {
    date: d && rawValue(d) ? fmt.formatDate(d.value) : fmt.referenceDateLabel(row, items),
    time: t && rawValue(t) ? fmt.formatTime(t.value) : '',
  };
}

function incidentWhen(items: any[], fmt: IncidentPdfFormatters) {
  const combined = findByNames(items, ['Date & time of incident', 'Date time of incident']);
  if (combined && rawValue(combined)) {
    const full = fmt.formatDateTime(combined.value);
    const m = full.match(/^(.+?)\s+(\d{1,2}:\d{2}\s*[AP]M)$/i);
    if (m) return { date: m[1], time: m[2] };
    return { date: full, time: '' };
  }
  const d = findByNames(items, ['Date of incident']);
  const t = findByNames(items, ['Time of incident']);
  return {
    date: d && rawValue(d) ? fmt.formatDate(d.value) : '',
    time: t && rawValue(t) ? fmt.formatTime(t.value) : '',
  };
}

function companyChrome(logoDataUri?: string): string {
  const logo = logoDataUri
    ? `<img class="ir-logo" src="${escapeAttr(logoDataUri)}" alt="ServiceLink" />`
    : '<strong>Servicelink</strong>';
  return `<header class="ir-header">${logo}<div class="ir-company">
    <strong>Servicelink Pty Ltd</strong>
    <div>ABN 77 624 079 698</div>
    <div class="ir-company-row">${ICO.pin}<span>Suite 309/49-51 Queens Rd, Five Dock NSW 2046</span></div>
    <div class="ir-company-row">${ICO.mail}<span>Helpdesk@servicelink.net.au</span></div>
    <div class="ir-company-row">${ICO.globe}<span>www.servicelink.net.au</span></div>
    <div class="ir-company-row">${ICO.phone}<span>0420 220 220</span></div>
  </div></header>`;
}

function titleRow(continued: boolean, severity: string, dateLabel: string): string {
  const sev = String(severity || '').toLowerCase();
  const sevCls =
    sev === 'low'
      ? 'ir-low'
      : sev === 'medium'
        ? 'ir-medium'
        : sev === 'high' || sev === 'critical'
          ? sev === 'critical'
            ? 'ir-critical'
            : 'ir-high'
          : 'ir-medium';
  return `<div class="ir-title"><span class="ir-title-icon">${ICO.clipboard}</span><h1>INCIDENT REPORT${
    continued ? ' (CONTINUED)' : ''
  }</h1>${
    severity
      ? `<span class="ir-severity ${sevCls}">Severity: ${escapeHtml(severity)}</span>`
      : ''
  }${
    dateLabel
      ? `<span class="ir-date">${ICO.calendar}${escapeHtml(dateLabel)}</span>`
      : ''
  }</div>`;
}

function footerHtml(
  reportedBy: string,
  reportDate: string,
  reportTime: string,
  id: unknown,
  page: number,
  pages: number,
): string {
  return `<footer class="ir-footer">
    <div><strong>Incident Report</strong><div>Submitted by: ${escapeHtml(
      val(reportedBy),
    )} @ ${escapeHtml(val(reportDate))} ${escapeHtml(val(reportTime))} | Submitted Id: ${escapeHtml(
      val(id),
    )}</div></div>
    <div class="ir-footer-center"><strong>Your Partner in Facilities</strong><div>www.servicelink.net.au</div></div>
    <div class="ir-footer-right">Page ${page} of ${pages}</div>
  </footer>`;
}

export function isIncidentReportPdf(row: any, items?: any[]): boolean {
  const cat = String(row?.reportTemplate?.category || row?.report_template?.category || '')
    .trim()
    .toUpperCase();
  if (cat === 'INCIDENT') return true;
  const name = String(row?.reportTemplate?.name || row?.taskName || '')
    .trim()
    .toLowerCase();
  if (name.includes('incident report')) return true;
  if (name.startsWith('incident ') && !name.includes('audit')) return true;
  const list = Array.isArray(items) ? items : Array.isArray(row?.reports) ? row.reports : [];
  const hasType = list.some((it) => normName(it?.name) === 'incident type');
  const hasWhat = list.some((it) => normName(it?.name).includes('what happened'));
  return hasType && hasWhat;
}

export function getIncidentSeverityMeta(items: any[]): {
  level: '' | 'low' | 'medium' | 'high' | 'critical';
  label: string;
  badgeHtml: string;
} {
  const it = findByNames(items, ['Severity']);
  const label = rawValue(it);
  const level = (label.toLowerCase() as any) || '';
  const ok =
    level === 'low' || level === 'medium' || level === 'high' || level === 'critical' ? level : '';
  return { level: ok, label, badgeHtml: '' };
}

function resolveIncidentTemplatePath(): string {
  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, 'template-incident.html'),
    path.join(__dirname, '..', '..', 'template-incident.html'),
    path.join(__dirname, '..', '..', '..', 'template-incident.html'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return path.normalize(p);
  }
  throw new Error(`Incident PDF template not found (tried: ${candidates.join(', ')})`);
}

export async function buildIncidentReportHtml(
  row: any,
  items: any[],
  fmt: IncidentPdfFormatters,
): Promise<{ html: string; title: string; dateLabel: string; severityLabel: string }> {
  const list = Array.isArray(items) ? items : [];
  const when = reportWhen(list, row, fmt);
  const iWhen = incidentWhen(list, fmt);
  const severity = rawValue(findByNames(list, ['Severity']));

  const description =
    rawValue(findByNames(list, ['Description', 'Task description'])) ||
    String(row?.description || '').trim() ||
    String(row?.taskName || '')
      .replace(/^Incident Report\s*[-–—]\s*/i, '')
      .trim();

  const incidentType = rawValue(findByNames(list, ['Incident type']));
  const exactLoc = rawValue(findByNames(list, ['Exact location on site']));
  const gps = formatGps(findByNames(list, ['GPS location (if captured)'])?.value);
  const whatHappened = rawValue(
    findByNames(list, ['What happened (description)', 'What happened']),
  );
  const weather = rawValue(findByNames(list, ['Weather / environmental conditions']));

  const injured = findByNames(list, ['Was anyone injured or ill?']);
  const injuredRole = rawValue(findByNames(list, ['Injured / affected person role']));
  const witnesses = rawValue(findByNames(list, ['Witnesses (names & contacts)']));
  const nature = rawValue(findByNames(list, ['Nature of injury / illness']));
  const bodyParts = rawValue(findByNames(list, ['Body part(s) affected']));
  const firstAid = findByNames(list, ['First aid given?']);
  const treatmentDetails = rawValue(findByNames(list, ['Treatment / first aid details']));
  const medical = findByNames(list, ['Medical / hospital treatment required?']);
  const timeLost = findByNames(list, ['Worker ceased work / time lost?']);

  const propDamaged = findByNames(list, ['Property or equipment damaged?']);
  const damageDesc = rawValue(findByNames(list, ['Damage description']));
  const envImpact = findByNames(list, ['Environmental impact?']);

  const immediate = rawValue(findByNames(list, ['Immediate actions taken to make safe']));
  const supervisor = findByNames(list, ['Supervisor / manager notified?']);
  const whoNotified = rawValue(findByNames(list, ['Who was notified and when']));
  const emergency = findByNames(list, ['Emergency services contacted?']);
  const regulator = findByNames(list, ['Regulator / insurer notification required?']);

  const cause = rawValue(findByNames(list, ['Likely cause / contributing factors']));
  const swms = findByNames(list, ['Was a risk assessment / SWMS in place?']);
  const corrective = rawValue(findByNames(list, ['Corrective / preventive actions required']));
  const furtherInv = findByNames(list, ['Further investigation required?']);
  const invNotes = rawValue(findByNames(list, ['Investigation / follow-up notes']));

  const photosItem =
    findByIncludes(list, ['incident photos', 'photos / evidence']) ||
    findByNames(list, ['Photos', 'Incident photos']);
  const comments = rawValue(findByNames(list, ['Additional comments']));
  const signature = findByNames(list, ['Reporter signature']);
  const signOffDate = findByNames(list, ['Sign-off date']);

  const siteName = fmt.siteName(row, list);
  const siteAddress = fmt.siteAddress(row, list);
  const reportedBy = fmt.submittedByLabel(row);
  const dateLabel = when.date || fmt.referenceDateLabel(row, list);
  const reportId = row?.id ?? '';

  const photos = await photosHtml(photosItem?.value, fmt.parseMediaUrls, fmt.resolveImageDataUri);
  const signHtml = await signatureHtml(signature?.value, fmt.resolveImageDataUri);
  const signDate =
    signOffDate && rawValue(signOffDate) ? fmt.formatDate(signOffDate.value) : '';

  const hdr = companyChrome(fmt.logoDataUri);
  const foot1 = footerHtml(reportedBy, when.date, when.time, reportId, 1, 2);
  const foot2 = footerHtml(reportedBy, when.date, when.time, reportId, 2, 2);

  const page1 = `
    <article class="ir-page">
      ${hdr}
      ${titleRow(false, severity, dateLabel)}
      <div class="ir-grid">
        ${panel(
          'Incident Overview',
          'info',
          [
            field('Description', display(description)),
            field('Report date', display(when.date)),
            field('Report time', display(when.time)),
            field('Reported by', display(reportedBy)),
          ].join(''),
        )}
        ${panel(
          'Incident Classification',
          'layers',
          [
            field('Incident type', typePill(incidentType)),
            field('Severity', severityValuePill(severity)),
            field('Date of incident', display(iWhen.date)),
            field('Time of incident', display(iWhen.time)),
          ].join(''),
        )}
      </div>
      ${panel(
        'Site & Location',
        'pin',
        [
          field('Site', display(siteName)),
          field('Site address', display(siteAddress)),
          field('Exact location on site', display(exactLoc)),
          field('GPS location', display(gps)),
        ].join(''),
      )}
      ${panel('What Happened', 'file', textBlock(whatHappened))}
      <div class="ir-grid">
        ${panel(
          'Injury & Medical Information',
          'cross',
          [
            field('Was anyone injured or ill?', ynAnswer(injured?.value)),
            field('Injured / affected person role', display(injuredRole)),
            field('Witnesses (names & contacts)', display(witnesses)),
            field('Nature of injury / illness', display(nature)),
            field('Body part(s) affected', display(bodyParts)),
            field('First aid given?', ynAnswer(firstAid?.value)),
          ].join(''),
        )}
        ${panel('Environmental Conditions', 'rain', textBlock(weather))}
      </div>
      <div class="ir-grid">
        ${panel(
          'Property Damage',
          'wrench',
          [
            field('Property or equipment damaged?', ynAnswer(propDamaged?.value)),
            field('Damage description', display(damageDesc)),
          ].join(''),
        )}
        ${panel(
          'Environmental Impact',
          'leaf',
          field('Environmental impact?', ynAnswer(envImpact?.value)),
        )}
      </div>
      ${foot1}
    </article>`;

  // Page 2 mockup: Immediate | Notifications, then Treatment half-width, then full sections
  const page2 = `
    <article class="ir-page ir-page-2">
      ${hdr}
      ${titleRow(true, severity, dateLabel)}
      <div class="ir-grid">
        ${panel('Immediate Actions', 'shield', textBlock(immediate))}
        ${panel(
          'Notifications',
          'users',
          [
            field('Supervisor / manager notified?', ynAnswer(supervisor?.value)),
            field('Who was notified and when', display(whoNotified)),
            field('Emergency services contacted?', ynAnswer(emergency?.value)),
            field('Regulator / insurer notification required?', ynAnswer(regulator?.value)),
          ].join(''),
        )}
      </div>
      <div class="ir-half">
        ${panel(
          'Treatment & Work Impact',
          'cross',
          [
            field('Treatment / first aid details', display(treatmentDetails)),
            field('Medical / hospital treatment required?', ynAnswer(medical?.value)),
            field('Worker ceased work / time lost?', ynAnswer(timeLost?.value)),
          ].join(''),
        )}
      </div>
      ${panel(
        'Causes & Investigation',
        'search',
        [
          field('Likely cause / contributing factors', display(cause)),
          field('Further investigation required?', ynAnswer(furtherInv?.value)),
          field('Investigation / follow-up notes', display(invNotes)),
        ].join(''),
      )}
      ${panel(
        'Risk & Corrective Actions',
        'clipboard',
        [
          field('Was a risk assessment / SWMS in place?', ynAnswer(swms?.value)),
          `<div class="ir-label" style="padding-top:6px;padding-bottom:4px">Corrective / preventive actions required</div>`,
          actionsList(corrective),
        ].join(''),
      )}
      <div class="ir-grid">
        ${panel('Incident Photos / Evidence', 'image', photos)}
        <div class="ir-col">
          ${panel('Additional Information', 'chat', textBlock(comments))}
          ${panel(
            'Reporter Sign-off',
            'pen',
            [
              `<div class="ir-field"><span class="ir-label">Reporter signature</span><span class="ir-value">${signHtml}</span></div>`,
              field('Sign-off date', display(signDate)),
            ].join(''),
          )}
        </div>
      </div>
      ${foot2}
    </article>`;

  const tplPath = resolveIncidentTemplatePath();
  let html = fs.readFileSync(tplPath, 'utf8');
  html = html.replace('{{BODY}}', `${page1}${page2}`);

  return {
    html,
    title: 'Incident Report',
    dateLabel,
    severityLabel: severity,
  };
}

export async function buildIncidentReportContent(
  row: any,
  items: any[],
  fmt: IncidentPdfFormatters,
): Promise<string> {
  const built = await buildIncidentReportHtml(row, items, fmt);
  return built.html;
}
