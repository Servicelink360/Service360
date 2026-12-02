import urlConfig from "@app/config/site.config";
import { dateTimeFormat } from "@app/config/data.config";
import { AU_UTC_OFFSET, momentAu } from "@app/library/helpers/australianDatetime";
import moment from "moment";
import { userType } from "../../constants/statusUser";
import { EM_DASH } from "./new-reports-field-utils";

function isLocalHost(hostname: string) {
  const h = String(hostname || "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
}

/**
 * Public file base for PDF links — never prefer localhost.
 * Absolute non-local URLs (S3 / BASE_UPLOAD_URL) pass through unchanged.
 */
function publicFileBase(): string {
  const api = String(urlConfig.orderApiURL || "").trim();
  try {
    if (api) {
      const u = new URL(api);
      if (!isLocalHost(u.hostname)) return api.replace(/\/+$/, "");
    }
  } catch {
    /* ignore */
  }
  // Same public upload host New Reports / API use when S3 is off.
  return "http://3.104.215.45:8001";
}

/** PDF URLs from the API are usually absolute; older rows may store `public/pdf/...` only. */
export function resolveReportPdfHref(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (!isLocalHost(u.hostname)) return s;
      // Rewrite localhost PDF links to the internal public host (same idea as New Reports S3/public URLs).
      const base = publicFileBase();
      const baseUrl = new URL(base.endsWith("/") ? base : `${base}/`);
      return `${baseUrl.origin}${u.pathname}${u.search}${u.hash}`;
    } catch {
      return s;
    }
  }
  const base = publicFileBase();
  const path = s.replace(/^\/+/, "");
  return path ? `${base}/${path}` : "";
}

export function getReportPdfField(row: any): string {
  const v = row?.pdfFile ?? row?.pdf_file;
  return typeof v === "string" ? v.trim() : "";
}

/** Prefer display title from site/template; then PDF filename from URL. */
export function reportPdfLinkLabel(row: any, href: string): string {
  const title = buildReportDisplayTitle(row);
  if (title && title !== "Report") return title;
  try {
    const pathOnly = href.split(/[?#]/)[0];
    const last = pathOnly.split("/").filter(Boolean).pop() || "";
    const base = decodeURIComponent(last.replace(/\.pdf$/i, ""));
    if (base) return base.replace(/-/g, " ");
  } catch {
    /* ignore */
  }
  return "PDF";
}

/** Admin uploads embed epoch ms in filenames; use when check_in predates actual submit. */
function inferSubmissionFromReportMedia(row: any): moment.Moment | null {
  const reports = row?.reports;
  if (!Array.isArray(reports)) return null;
  let maxTs = 0;
  for (const r of reports) {
    const val = String(r?.value ?? "");
    const re = /\/(\d{13})(?:-|\.)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(val)) !== null) {
      const ts = Number(match[1]);
      if (Number.isFinite(ts) && ts > maxTs) maxTs = ts;
    }
  }
  if (maxTs <= 0) return null;
  const m = moment(maxTs);
  return m.isValid() ? m : null;
}

/** When the report was submitted — align with PDF reference time, not PDF regen / bad check_in. */
function getReportSubmittedAt(row: any): string | Date | null | undefined {
  const checkIn = row?.checkIn ?? row?.check_in ?? null;
  const createdAt = row?.createdAt ?? row?.created_at ?? null;
  const media = inferSubmissionFromReportMedia(row);

  let ref: string | Date | null = createdAt ?? checkIn;

  if (checkIn && createdAt) {
    const ci = moment(checkIn);
    const ca = moment(createdAt);
    if (ci.isValid() && ca.isValid()) {
      const forwardSkewMin = ci.diff(ca, "minutes");
      if (forwardSkewMin >= 540 && forwardSkewMin <= 660) ref = createdAt;
    }
  }

  if (media && ref) {
    const refM = moment(ref);
    if (refM.isValid()) {
      const aheadMin = media.diff(refM, "minutes");
      const behindMin = refM.diff(media, "minutes");
      if (aheadMin > 30 || behindMin > 30) ref = media.toDate();
    }
  } else if (media && !ref) {
    ref = media.toDate();
  }

  return ref;
}

export function resolveReportSubmittedDisplayMoment(row: any): moment.Moment | null {
  const t = getReportSubmittedAt(row);
  if (!t) return null;
  const checkIn = row?.checkIn ?? row?.check_in ?? null;
  const createdAt = row?.createdAt ?? row?.created_at ?? null;
  const wallClockStorage =
    checkIn &&
    createdAt &&
    Math.abs(moment(checkIn).diff(moment(createdAt), "minutes")) <= 2;
  const m = wallClockStorage
    ? moment(t).utcOffset(AU_UTC_OFFSET, true)
    : momentAu(t);
  return m && m.isValid() ? m : null;
}

export function formatReportSubmittedAt(row: any): string {
  const m = resolveReportSubmittedDisplayMoment(row);
  return m ? m.format(dateTimeFormat) : EM_DASH;
}

export const REPORT_DISPLAY_DATE = "D MMM YYYY";
export const REPORT_LIST_SEP = " · ";

/** Form TimePicker display (12-hour with AM/PM). Stored values stay 24h HH:mm:ss. */
export const REPORT_TIME_PICKER_FORMAT = "hh:mm A";
/** Form DatePicker+time display (12-hour with AM/PM). */
export const REPORT_DATETIME_PICKER_FORMAT = "YYYY-MM-DD hh:mm A";

export function formatReportViewDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (moment(s, "YYYY-MM-DD", true).isValid()) {
    return moment(s, "YYYY-MM-DD", true).format(REPORT_DISPLAY_DATE);
  }
  const m = moment(s);
  return m.isValid() ? m.format(REPORT_DISPLAY_DATE) : s;
}

export function formatReportViewTime(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s || s === "Invalid date") return "";
  const strict = moment(s, ["HH:mm:ss", "HH:mm", "h:mm:ss A", "h:mm A", "h:mm:ss a", "h:mm a"], true);
  if (strict.isValid()) return strict.format(REPORT_TIME_PICKER_FORMAT);
  const m = moment(s);
  return m.isValid() ? m.format(REPORT_TIME_PICKER_FORMAT) : s;
}

const AUTO_REPORT_NAME_SUFFIX = / - \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/;
const AUTO_REPORT_NAME_PREFIX = /^New Report - \d{4}-\d{2}-\d{2}/;

function isAutoGeneratedReportInternalName(name: string): boolean {
  const s = String(name || "").trim();
  if (!s) return false;
  return AUTO_REPORT_NAME_PREFIX.test(s) || AUTO_REPORT_NAME_SUFFIX.test(s);
}

/** e.g. "Bayside Public Amenities Cleaning Report" */
export function buildReportDisplayTitle(row: {
  siteName?: string;
  serviceName?: string;
  taskName?: string;
  reportTemplate?: { name?: string };
}): string {
  const site = String(row.siteName || "").trim();
  const service = String(row.serviceName || "").trim();
  const tpl = String(row.reportTemplate?.name || "").trim();

  if (site && service) {
    let suffix = service;
    const siteLower = site.toLowerCase();
    const svcLower = service.toLowerCase();
    if (siteLower.endsWith("public amenities") && svcLower.startsWith("public amenities ")) {
      suffix = service.slice("Public Amenities ".length).trim() || service;
    } else if (svcLower.startsWith(`${siteLower} `)) {
      suffix = service.slice(site.length).trim() || service;
    }
    const base = `${site} ${suffix}`.replace(/\s+/g, " ").trim();
    return / report$/i.test(base) ? base : `${base} Report`;
  }
  if (site && tpl) {
    const base = `${site} ${tpl}`.replace(/\s+/g, " ").trim();
    return / report$/i.test(base) ? base : `${base} Report`;
  }
  if (site) {
    return / report$/i.test(site) ? site : `${site} Report`;
  }

  const legacyInternalName = String(row.taskName || "").trim();
  if (legacyInternalName && !isAutoGeneratedReportInternalName(legacyInternalName)) {
    return legacyInternalName.replace(AUTO_REPORT_NAME_SUFFIX, "").trim();
  }
  if (tpl) return tpl;
  return "Report";
}

export function formatMobileReportCardTitle(row: any): string {
  const base = buildReportDisplayTitle(row);
  const m = resolveReportSubmittedDisplayMoment(row);
  if (!m) return base;
  return `${base} ${m.format("D MMM")} ${m.format("HH:mm")}`;
}

/** Admin New Reports list column — staff person name (or Admin). */
export function formatSubmittedByRow(row: any): string {
  const staffName = String(row?.staff?.fullName || row?.staff?.username || "").trim();
  const creatorType = row?.createdUser?.type != null ? +row.createdUser.type : 0;
  const createdBy = row?.createdBy != null ? +row.createdBy : 0;
  const staffId = row?.staffId != null ? +row.staffId : 0;

  if (creatorType === userType.ADMIN || (createdBy > 0 && staffId > 0 && createdBy !== staffId)) {
    return "Admin";
  }
  return staffName || EM_DASH;
}

/** View modal / PDF-style label: always Usr-{id}. */
export function formatSubmittedByUserCode(row: any): string {
  const staffId = row?.staffId != null ? +row.staffId : +(row?.staff?.id || 0);
  if (Number.isFinite(staffId) && staffId > 0) return `Usr-${staffId}`;
  const createdBy =
    row?.createdBy != null
      ? +row.createdBy
      : +(row?.createdUser?.id || row?.user?.id || 0);
  if (Number.isFinite(createdBy) && createdBy > 0) return `Usr-${createdBy}`;
  return EM_DASH;
}

export function formatCustomerDisplayName(row: any): string {
  const company =
    String(row?.companyName || row?.customer?.customerInfo?.companyName || "").trim();
  const person = String(
    row?.customer?.fullName || row?.customerName || row?.customer?.username || "",
  ).trim();
  if (company) return company;
  if (person) return person;
  return EM_DASH;
}

/** Value of a named field from a custom report's `reports` items (e.g. Incident type). */
export function getCustomReportFieldValue(row: any, fieldName: string): string {
  const want = String(fieldName || "")
    .trim()
    .toLowerCase();
  if (!want) return "";
  const reports = Array.isArray(row?.reports) ? row.reports : [];
  for (const item of reports) {
    const name = String(item?.name || "")
      .trim()
      .toLowerCase();
    if (name !== want) continue;
    const val = item?.value;
    if (val == null) return "";
    const s = String(val).trim();
    return s;
  }
  return "";
}

export function formatIncidentType(row: any): string {
  return getCustomReportFieldValue(row, "Incident type") || EM_DASH;
}

/** Template name for PPE / Asset report lists. */
export function formatReportTemplateName(row: any): string {
  const tpl = String(row?.reportTemplate?.name || "").trim();
  if (tpl) return tpl;
  const task = String(row?.taskName || "").trim();
  if (task) {
    const cleaned = task.replace(/^\[Sample\]\s*/i, "").split(/[—\-–]/)[0].trim();
    if (cleaned) return cleaned;
  }
  return EM_DASH;
}

export function formatPpeItem(row: any): string {
  return (
    getCustomReportFieldValue(row, "PPE item / type") ||
    getCustomReportFieldValue(row, "PPE item") ||
    getCustomReportFieldValue(row, "Required PPE") ||
    EM_DASH
  );
}

export function formatPpeResult(row: any): string {
  return (
    getCustomReportFieldValue(row, "Result") ||
    getCustomReportFieldValue(row, "Compliance result") ||
    getCustomReportFieldValue(row, "Condition") ||
    EM_DASH
  );
}

export function formatAssetName(row: any): string {
  return getCustomReportFieldValue(row, "Asset name") || EM_DASH;
}

export function formatAssetCondition(row: any): string {
  return (
    getCustomReportFieldValue(row, "Condition") ||
    getCustomReportFieldValue(row, "Fault severity") ||
    getCustomReportFieldValue(row, "Status") ||
    EM_DASH
  );
}

export function formatAssetStatus(row: any): string {
  return (
    getCustomReportFieldValue(row, "Status") ||
    getCustomReportFieldValue(row, "Result") ||
    getCustomReportFieldValue(row, "Is the asset still in service?") ||
    EM_DASH
  );
}
