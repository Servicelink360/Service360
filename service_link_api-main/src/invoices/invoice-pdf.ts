import * as fs from 'fs';
import * as path from 'path';
import * as puppeteer from 'puppeteer';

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
    issued: 'Unpaid',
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

function statusTone(status?: string | null) {
  const key = String(status || '').trim().toLowerCase();
  if (key === 'paid' || key === 'credited') return 'ok';
  if (key === 'overdue' || key === 'cancelled' || key === 'disputed') return 'bad';
  if (key === 'draft') return 'muted';
  return 'warn';
}

function logoDataUri(): string {
  const candidates = [
    path.join(process.cwd(), 'public', 'assets', 'servicelink-logo.png'),
    path.join(process.cwd(), 'public', 'upload', 'files', 'logo-a8a4.png'),
    path.join(__dirname, '..', '..', 'public', 'assets', 'servicelink-logo.png'),
    path.join(__dirname, '..', 'training', 'assets', 'servicelink-logo.png'),
    path.join(process.cwd(), 'src', 'training', 'assets', 'servicelink-logo.png'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
      }
    } catch {
      /* try next */
    }
  }
  return '';
}

function detailRow(label: string, value: string, opts?: { strong?: boolean }) {
  if (!value) return '';
  return `<tr>
    <th>${escapeHtml(label)}</th>
    <td class="${opts?.strong ? 'strong' : ''}">${escapeHtml(value)}</td>
  </tr>`;
}

function buildTaxInvoiceHtml(invoice: InvoicePdfInput): string {
  const invoiceNo = String(invoice.invoiceNumber || '').trim() || String(invoice.id);
  const customer = String(invoice.companyName || invoice.customerName || '').trim() || '—';
  const title = String(invoice.title || '').trim();
  const siteName = String(invoice.siteName || '').trim();
  const serviceName = String(invoice.serviceName || '').trim();
  const poNumber = String(invoice.poNumber || '').trim();
  const contractReference = String(invoice.contractReference || '').trim();
  const notes = String(invoice.notes || '').trim();
  const invoiceDate = formatDate(invoice.invoiceDate) || formatDate(new Date());
  const dueDate = formatDate(invoice.dueDate);
  const periodFrom = formatDate(invoice.servicePeriodFrom);
  const periodTo = formatDate(invoice.servicePeriodTo);
  const period =
    periodFrom && periodTo
      ? `${periodFrom} – ${periodTo}`
      : periodFrom || periodTo || '';
  const status = statusLabel(invoice.displayStatus || invoice.status);
  const tone = statusTone(invoice.displayStatus || invoice.status);
  const excl = moneyLabel(invoice.amountExclGst);
  const gst = moneyLabel(invoice.gstAmount);
  const total = moneyLabel(invoice.totalInclGst);
  const paid = moneyLabel(invoice.amountPaid);
  const balance = moneyLabel(
    invoice.balance != null
      ? invoice.balance
      : money(invoice.totalInclGst) - money(invoice.amountPaid),
  );
  const lineDescription = serviceName || title || 'Services';
  const logo = logoDataUri();
  const logoHtml = logo
    ? `<img class="logo" src="${logo}" alt="Servicelink" />`
    : `<div class="logo-fallback">SERVICELINK</div>`;

  const detailRows = [
    detailRow('Invoice Number', invoiceNo),
    detailRow('Invoice Date', invoiceDate),
    detailRow('Due Date', dueDate, { strong: true }),
    detailRow('Purchase Order', poNumber),
    detailRow('Contract Reference', contractReference),
  ]
    .filter(Boolean)
    .join('');

  const workBits = [
    siteName
      ? `<div class="work-item"><span class="work-label">Job Site</span><span class="work-value">${escapeHtml(siteName)}</span></div>`
      : '',
    serviceName
      ? `<div class="work-item"><span class="work-label">Service</span><span class="work-value">${escapeHtml(serviceName)}</span></div>`
      : '',
    period
      ? `<div class="work-item"><span class="work-label">Service Period</span><span class="work-value">${escapeHtml(period)}</span></div>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 14mm 14mm 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #1f2937;
      font-size: 12px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      margin-bottom: 18px;
    }
    .logo { height: 72px; width: auto; display: block; }
    .logo-fallback {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #146438;
      padding-top: 10px;
    }
    .header-contact {
      text-align: right;
      color: #4b5563;
      font-size: 11px;
      line-height: 1.55;
      padding-top: 4px;
    }
    .header-contact .company {
      color: #146438;
      font-weight: 700;
      font-size: 13px;
      margin-bottom: 2px;
    }
    .title-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 16px;
    }
    h1 {
      margin: 0 0 4px;
      color: #146438;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: 0.02em;
    }
    .subtitle {
      margin: 0;
      color: #4b5563;
      font-size: 13px;
      font-weight: 600;
    }
    .date-pill {
      flex-shrink: 0;
      padding: 8px 14px;
      border-radius: 999px;
      background: #e8f5ee;
      color: #146438;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .cards {
      display: grid;
      grid-template-columns: 1fr 1.15fr;
      gap: 12px;
      margin-bottom: 12px;
    }
    .card {
      border: 1px solid #dce5df;
      border-radius: 10px;
      overflow: hidden;
      background: #fff;
    }
    .card-head {
      padding: 8px 12px;
      background: #e8f5ee;
      color: #083d29;
      font-size: 12px;
      font-weight: 700;
    }
    .card-body { padding: 12px; }
    .bill-to-name {
      font-size: 15px;
      font-weight: 700;
      color: #083d29;
    }
    table.details {
      width: 100%;
      border-collapse: collapse;
    }
    table.details th {
      width: 42%;
      text-align: left;
      padding: 5px 8px 5px 0;
      color: #65736d;
      font-size: 11px;
      font-weight: 600;
      vertical-align: top;
    }
    table.details td {
      padding: 5px 0;
      color: #083d29;
      font-weight: 600;
      vertical-align: top;
    }
    table.details td.strong { font-weight: 800; }
    .status-tag {
      display: inline-block;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid transparent;
    }
    .status-tag.warn {
      background: #fff7ed;
      border-color: #fdba74;
      color: #c2410c;
    }
    .status-tag.ok {
      background: #ecfdf5;
      border-color: #86efac;
      color: #166534;
    }
    .status-tag.bad {
      background: #fef2f2;
      border-color: #fca5a5;
      color: #b91c1c;
    }
    .status-tag.muted {
      background: #f3f4f6;
      border-color: #d1d5db;
      color: #4b5563;
    }
    .work {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 12px;
      padding: 12px;
      border: 1px solid #dce5df;
      border-radius: 10px;
      background: #f7faf8;
    }
    .work-item { min-width: 0; }
    .work-label {
      display: block;
      margin-bottom: 2px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #65736d;
    }
    .work-value {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: #083d29;
      word-break: break-word;
    }
    table.lines {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      border-radius: 10px;
      overflow: hidden;
    }
    table.lines th {
      background: #146438;
      color: #fff;
      text-align: left;
      padding: 10px 12px;
      font-size: 11px;
      font-weight: 700;
    }
    table.lines th.num,
    table.lines td.num {
      text-align: right;
      white-space: nowrap;
    }
    table.lines td {
      padding: 12px;
      border-bottom: 1px solid #e5ebe7;
      color: #083d29;
      font-weight: 600;
      background: #fff;
    }
    .bottom {
      display: grid;
      grid-template-columns: 1.1fr 0.9fr;
      gap: 12px;
      margin-bottom: 12px;
      align-items: start;
    }
    .notes-box {
      border: 1px solid #dce5df;
      border-radius: 10px;
      overflow: hidden;
      min-height: 120px;
      background: #fff;
    }
    .notes-box .card-head { background: #e8f5ee; }
    .notes-box .card-body {
      color: #374151;
      font-weight: 500;
      white-space: pre-wrap;
      word-break: break-word;
      min-height: 72px;
    }
    .totals {
      border: 1px solid #dce5df;
      border-radius: 10px;
      overflow: hidden;
      background: #fff;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 12px;
      border-bottom: 1px solid #eef2f0;
      color: #374151;
      font-size: 12px;
    }
    .totals-row:last-child { border-bottom: none; }
    .totals-row span:last-child { font-weight: 700; color: #083d29; }
    .totals-row.is-total {
      background: #eef8f1;
      font-weight: 700;
    }
    .totals-row.is-total span { color: #146438; }
    .totals-row.is-balance {
      background: #146438;
      color: #fff;
      font-weight: 800;
    }
    .totals-row.is-balance span { color: #fff; }
    .payment {
      border: 1px solid #dce5df;
      border-radius: 10px;
      overflow: hidden;
      background: #fff;
      margin-bottom: 18px;
    }
    .payment .card-body {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 16px;
    }
    .payment-copy {
      color: #4b5563;
      font-size: 12px;
    }
    .payment-bank {
      font-size: 12px;
      color: #083d29;
    }
    .payment-bank div { margin-bottom: 3px; }
    .payment-bank strong { color: #146438; }
    .footer {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid #e5ebe7;
      color: #6b7280;
      font-size: 11px;
    }
    .footer .tagline { font-weight: 600; color: #146438; }
  </style>
</head>
<body>
  <div class="header">
    <div>${logoHtml}</div>
    <div class="header-contact">
      <div class="company">Servicelink Pty Ltd</div>
      <div>ABN 77 624 079 698</div>
      <div>Suite 309/49-51 Queens Rd, Five Dock NSW 2046</div>
      <div>Helpdesk@servicelink.net.au</div>
      <div>www.servicelink.net.au</div>
      <div>0420 220 220</div>
    </div>
  </div>

  <div class="title-row">
    <div>
      <h1>TAX INVOICE</h1>
      <p class="subtitle">${escapeHtml(invoiceNo)} — ${escapeHtml(customer)}</p>
    </div>
    <div class="date-pill">Invoice Date: ${escapeHtml(invoiceDate)}</div>
  </div>

  <div class="cards">
    <section class="card">
      <div class="card-head">Bill To</div>
      <div class="card-body">
        <div class="bill-to-name">${escapeHtml(customer)}</div>
      </div>
    </section>
    <section class="card">
      <div class="card-head">Invoice Details</div>
      <div class="card-body">
        <table class="details">
          ${detailRows}
          <tr>
            <th>Status</th>
            <td><span class="status-tag ${tone}">${escapeHtml(status)}</span></td>
          </tr>
        </table>
      </div>
    </section>
  </div>

  ${
    workBits
      ? `<section class="work">${workBits}</section>`
      : ''
  }

  <table class="lines">
    <thead>
      <tr>
        <th>Description</th>
        <th class="num">Amount (Excl. GST)</th>
        <th class="num">GST</th>
        <th class="num">Total (Incl. GST)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapeHtml(lineDescription)}</td>
        <td class="num">${escapeHtml(excl)}</td>
        <td class="num">${escapeHtml(gst)}</td>
        <td class="num">${escapeHtml(total)}</td>
      </tr>
    </tbody>
  </table>

  <div class="bottom">
    <section class="notes-box">
      <div class="card-head">Notes</div>
      <div class="card-body">${
        notes
          ? escapeHtml(notes).replace(/\n/g, '<br/>')
          : title
            ? `Description: ${escapeHtml(title)}`
            : '—'
      }</div>
    </section>
    <section class="totals">
      <div class="totals-row"><span>Amount excluding GST</span><span>${escapeHtml(excl)}</span></div>
      <div class="totals-row"><span>GST</span><span>${escapeHtml(gst)}</span></div>
      <div class="totals-row is-total"><span>Total including GST</span><span>${escapeHtml(total)}</span></div>
      <div class="totals-row"><span>Amount paid</span><span>${escapeHtml(paid)}</span></div>
      <div class="totals-row is-balance"><span>Outstanding balance</span><span>${escapeHtml(balance)}</span></div>
    </section>
  </div>

  <section class="payment">
    <div class="card-head">Payment Details</div>
    <div class="card-body">
      <div class="payment-copy">Please pay by the due date to the account below.</div>
      <div class="payment-bank">
        <div><strong>Bank:</strong> (from company record)</div>
        <div><strong>BSB:</strong> (from company record)</div>
        <div><strong>Account No.:</strong> (from company record)</div>
        <div><strong>Account Name:</strong> Servicelink Pty Ltd</div>
      </div>
    </div>
  </section>

  <div class="footer">
    <div class="tagline">Your Partner in Facilities</div>
    <div>www.servicelink.net.au</div>
  </div>
</body>
</html>`;
}

export async function generateInvoicePdfBuffer(invoice: InvoicePdfInput): Promise<Buffer> {
  const html = buildTaxInvoiceHtml(invoice);
  const isWindows = process.platform === 'win32';
  const execPath =
    process.env.PUPPETEER_EXECUTABLE_PATH?.trim() ||
    process.env.CHROME_PATH?.trim() ||
    (!isWindows ? '/usr/bin/chromium' : undefined);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    ...(execPath ? { executablePath: execPath } : {}),
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: 'A4',
      landscape: false,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', bottom: '0', left: '0', right: '0' },
    });
    const buf = Buffer.from(pdf);
    if (!buf.length) {
      throw new Error('Could not generate invoice PDF');
    }
    return buf;
  } finally {
    await browser.close();
  }
}
