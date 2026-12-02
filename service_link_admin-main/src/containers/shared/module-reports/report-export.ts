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

export function exportReportCsv(payload: ReportPayload) {
  const cols = payload.columns || [];
  const lines = [
    cols.map(labelize).join(','),
    ...payload.rows.map((row) =>
      cols
        .map((col) => {
          const raw = row[col] == null ? '' : String(row[col]);
          return `"${raw.replace(/"/g, '""')}"`;
        })
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${safeName(payload.title)}.csv`);
}

export function exportReportExcel(payload: ReportPayload) {
  const cols = payload.columns || [];
  const sheetRows = payload.rows.map((row) => {
    const out: Record<string, any> = {};
    for (const col of cols) out[labelize(col)] = row[col] ?? '';
    return out;
  });
  const worksheet = XLSX.utils.json_to_sheet(sheetRows.length ? sheetRows : [{ Notice: 'No rows' }]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
  XLSX.writeFile(workbook, `${safeName(payload.title)}.xlsx`);
}

/**
 * Generate a real PDF on the server (same template as New Reports) and open the file.
 * Does not open the browser print dialog.
 */
export async function printReportPdf(payload: ReportPayload) {
  const endpoint = payload.pdfEndpoint || `${endPoint.ASSETS}/analytics/pdf`;
  const res = await callAPIAsync(serviceType.COMMON, endpoint, 'POST', {
    title: payload.title,
    subtitle: payload.subtitle || '',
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
