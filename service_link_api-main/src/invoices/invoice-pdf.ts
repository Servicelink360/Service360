import { convertReportLayoutPdf } from '../helpers/util';

export type InvoicePdfInput = {
  id: number;
  invoiceNumber?: string | null;
  title?: string | null;
  notes?: string | null;
  customerName?: string | null;
  companyName?: string | null;
  siteName?: string | null;
  serviceName?: string | null;
  poNumber?: string | null;
  contractReference?: string | null;
  invoiceDate?: string | Date | null;
  dueDate?: string | Date | null;
  servicePeriodFrom?: string | Date | null;
  servicePeriodTo?: string | Date | null;
  amountExclGst?: number | string | null;
  gstAmount?: number | string | null;
  totalInclGst?: number | string | null;
  amountPaid?: number | string | null;
  balance?: number | string | null;
  status?: string | null;
  displayStatus?: string | null;
  submittedBy?: string | null;
};

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(value?: string | Date | null) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    const raw = String(value).trim();
    return raw || '';
  }
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Australia/Sydney',
  }).format(date);
}

function money(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function moneyLabel(value: unknown): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
  }).format(money(value));
}

function statusLabel(status?: string | null) {
  const key = String(status || '').trim().toLowerCase();
  const map: Record<string, string> = {
    draft: 'Draft',
    issued: 'Issued',
    unpaid: 'Unpaid',
    partially_paid: 'Partially Paid',
    paid: 'Paid',
    overdue: 'Overdue',
    disputed: 'Disputed',
    credited: 'Credited',
    cancelled: 'Cancelled',
  };
  return map[key] || (key ? key.replace(/_/g, ' ') : '—');
}

function fieldRow(label: string, value: string) {
  if (!value) return '';
  return `<div class="field-row">
    <div class="field-label">${escapeHtml(label)}</div>
    <div class="field-value"><span class="value-text">${escapeHtml(value)}</span></div>
  </div>`;
}

function sectionHead(label: string) {
  return `<div class="section-head"><span>${escapeHtml(label)}</span></div>`;
}

function buildContentHtml(invoice: InvoicePdfInput): string {
  const invoiceNo = String(invoice.invoiceNumber || '').trim() || `INV-${invoice.id}`;
  const periodFrom = formatDate(invoice.servicePeriodFrom);
  const periodTo = formatDate(invoice.servicePeriodTo);
  const period =
    periodFrom && periodTo
      ? `${periodFrom} – ${periodTo}`
      : periodFrom || periodTo || '';

  let html = '';
  html += sectionHead('Invoice details');
  html += fieldRow('Invoice number', invoiceNo);
  html += fieldRow('Title', String(invoice.title || '').trim());
  html += fieldRow('Customer', String(invoice.companyName || invoice.customerName || '').trim());
  html += fieldRow('Job site', String(invoice.siteName || '').trim());
  html += fieldRow('Service', String(invoice.serviceName || '').trim());
  html += fieldRow('Invoice date', formatDate(invoice.invoiceDate));
  html += fieldRow('Due date', formatDate(invoice.dueDate));
  html += fieldRow('Purchase order', String(invoice.poNumber || '').trim());
  html += fieldRow('Contract reference', String(invoice.contractReference || '').trim());
  html += fieldRow('Service period', period);
  html += fieldRow('Status', statusLabel(invoice.displayStatus || invoice.status));

  html += sectionHead('Financial details');
  html += fieldRow('Amount excluding GST', moneyLabel(invoice.amountExclGst));
  html += fieldRow('GST', moneyLabel(invoice.gstAmount));
  html += fieldRow('Total including GST', moneyLabel(invoice.totalInclGst));
  html += fieldRow('Amount paid', moneyLabel(invoice.amountPaid));
  html += fieldRow(
    'Outstanding balance',
    moneyLabel(
      invoice.balance != null
        ? invoice.balance
        : money(invoice.totalInclGst) - money(invoice.amountPaid),
    ),
  );

  const notes = String(invoice.notes || '').trim();
  if (notes) {
    html += sectionHead('Notes');
    html += `<div class="field-row field-row--stack">
      <div class="field-label">Description</div>
      <div class="field-value"><span class="value-text">${escapeHtml(notes).replace(/\n/g, '<br/>')}</span></div>
    </div>`;
  }

  return html;
}

export async function generateInvoicePdfBuffer(invoice: InvoicePdfInput): Promise<Buffer> {
  const invoiceNo = String(invoice.invoiceNumber || '').trim() || `INV-${invoice.id}`;
  const customer = String(invoice.companyName || invoice.customerName || '').trim();
  const subtitle = customer ? `${invoiceNo} — ${customer}` : invoiceNo;
  const dateLabel = formatDate(invoice.invoiceDate) || formatDate(new Date());
  const submittedBy = String(invoice.submittedBy || '').trim() || 'ServiceLink';

  const pdf = await convertReportLayoutPdf({
    title: 'INVOICE',
    subtitle,
    dateLabel,
    contentHtml: buildContentHtml(invoice),
    submittedBy,
    rowNumber: invoiceNo,
    asBuffer: true,
  });

  const buf = !pdf
    ? null
    : Buffer.isBuffer(pdf)
      ? pdf
      : Buffer.from(pdf as any);

  if (!buf?.length) {
    throw new Error('Could not generate invoice PDF');
  }
  return buf;
}
