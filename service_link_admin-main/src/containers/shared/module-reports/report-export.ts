import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import { resolveReportPdfHref } from '@app/containers/reports/new-reports-display-utils';
import { reportSuccess } from '@app/containers/shared/module-reports/report-toast';
import * as XLSX from 'xlsx';

export type ReportPayload = {
  title: string;
  reportId?: string;
  generatedAt?: string;
  columns: string[];
  rows: Record<string, any>[];
  summary?: Record<string, any>;
  filters?: Record<string, string>;
  generatedBy?: string;
  subtitle?: string;
  /** API path that returns { url } via New Reports PDF chrome. Default: assets analytics. */
  pdfEndpoint?: string;
};

function labelize(key: string) {
  return String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function csvCell(value: unknown) {
  const raw = value == null ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

/** Period / filter line for PDF + file exports (never silent “today only”). */
export function buildReportSubtitle(payload: Pick<ReportPayload, 'subtitle' | 'filters'>) {
  if (payload.subtitle && String(payload.subtitle).trim()) {
    return String(payload.subtitle).trim();
  }
  const f = payload.filters || {};
  const parts: string[] = [];
  const from = String(f.fromDate || f.startDate || '').trim();
  const to = String(f.toDate || f.endDate || '').trim();
  if (from || to) {
    parts.push(`Period: ${from || '…'} → ${to || '…'}`);
  }
  if (f.site && f.site !== 'All') parts.push(`Site: ${f.site}`);
  if (f.staff && f.staff !== 'All') parts.push(`Staff: ${f.staff}`);
  if (f.category && f.category !== 'All') parts.push(`Category: ${f.category}`);
  if (f.condition && f.condition !== 'All') parts.push(`Condition: ${f.condition}`);
  if (f.status && f.status !== 'All') parts.push(`Status: ${f.status}`);
  return parts.join(' · ');
}

function filterMetaRows(payload: ReportPayload): string[][] {
  const rows: string[][] = [[payload.title || 'Report']];
  const subtitle = buildReportSubtitle(payload);
  if (subtitle) rows.push([subtitle]);
  const f = payload.filters || {};
  Object.entries(f).forEach(([key, value]) => {
    if (value == null || value === '') return;
    rows.push([labelize(key), String(value)]);
  });
  if (payload.generatedAt) rows.push(['Generated', payload.generatedAt]);
  rows.push([]);
  return rows;
}

export function exportReportCsv(payload: ReportPayload) {
  const cols = payload.columns || [];
  const meta = filterMetaRows(payload).map((row) => row.map(csvCell).join(','));
  const lines = [
    ...meta,
    cols.map(labelize).map(csvCell).join(','),
    ...payload.rows.map((row) =>
      cols
        .map((col) => csvCell(row[col]))
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${safeName(payload.title)}.csv`);
}

export function exportReportExcel(payload: ReportPayload) {
  const cols = payload.columns || [];
  const metaRows = filterMetaRows(payload).map((row) => {
    const out: Record<string, any> = {};
    row.forEach((cell, idx) => {
      out[idx === 0 ? 'Field' : 'Value'] = cell;
    });
    return out;
  });
  const sheetRows = payload.rows.map((row) => {
    const out: Record<string, any> = {};
    for (const col of cols) out[labelize(col)] = row[col] ?? '';
    return out;
  });
  const workbook = XLSX.utils.book_new();
  if (metaRows.length) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(metaRows),
      'Filters',
    );
  }
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(sheetRows.length ? sheetRows : [{ Notice: 'No rows' }]),
    'Report',
  );
  XLSX.writeFile(workbook, `${safeName(payload.title)}.xlsx`);
}

/**
 * Generate a real PDF on the server (same template as New Reports) and open the file.
 * Does not open the browser print dialog.
 */
export async function printReportPdf(payload: ReportPayload) {
  const endpoint = payload.pdfEndpoint || `${endPoint.ASSETS}/analytics/pdf`;
  const subtitle = buildReportSubtitle(payload);
  const res = await callAPIAsync(serviceType.COMMON, endpoint, 'POST', {
    title: payload.title,
    subtitle,
    columns: payload.columns || [],
    rows: payload.rows || [],
    generatedBy: payload.generatedBy || '',
  });
  if (res?.code !== 1 || !res?.data?.url) {
    throw new Error(res?.message || 'Could not create the PDF');
  }
  const href = resolveReportPdfHref(res.data.url);
  if (!href) {
    throw new Error('Could not open the PDF');
  }
  reportSuccess('PDF ready', 'module-report-pdf-ok');
  window.open(href, '_blank', 'noopener,noreferrer');
  return href;
}

function safeName(title: string) {
  return String(title || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
