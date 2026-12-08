import moment from "moment";
import endPoint from "@app/constants/endPoint";
import serviceType from "@app/constants/serviceType";
import { callAPIAsync } from "@app/library/helpers/api";
import { userType } from "../../constants/statusUser";

/** Backend stores custom reports on user_tasks; this module is the reports layer only. */
export const CUSTOM_REPORT_TYPE = "CUSTOM";

export type CustomReportListFilters = {
  startDate?: string;
  endDate?: string;
  siteId?: number;
  serviceId?: string;
  keyword?: string;
  companyId?: number;
};

export type CustomReportListSort = {
  orderBy?: string;
  orderValue?: string;
};

export type CustomReportListParams = CustomReportListFilters & {
  page?: number;
  limit?: number;
  tab?: "active" | "deleted";
  reportId?: number;
  staffId?: number;
  sort?: CustomReportListSort;
  templateCategory?: string;
  /** When true, list completed + in-progress drafts (status=si). */
  includeDrafts?: boolean;
};

function listQueryParams(input: CustomReportListParams): Record<string, unknown> {
  if (input.reportId) {
    return {
      type: CUSTOM_REPORT_TYPE,
      reportId: +input.reportId,
      page: 1,
      limit: 1,
    };
  }

  const params: Record<string, unknown> = {
    type: CUSTOM_REPORT_TYPE,
    status:
      input.tab === "deleted"
        ? "deleted"
        : input.includeDrafts
          ? "si"
          : "s",
    page: input.page ?? 1,
    limit: input.limit ?? 100,
  };

  if (input.sort?.orderBy) {
    params.orderBy = input.sort.orderBy;
    params.orderValue = input.sort.orderValue;
  }
  if (input.staffId) params.staffId = input.staffId;
  if (input.startDate) params.startDate = input.startDate;
  if (input.endDate) params.endDate = input.endDate;
  if (input.siteId) params.siteId = input.siteId;
  if (input.serviceId) params.serviceId = input.serviceId;
  if (input.keyword?.trim()) params.keyword = input.keyword.trim();
  if (input.companyId) params.companyId = input.companyId;
  if (input.templateCategory?.trim()) {
    params.templateCategory = input.templateCategory.trim().toUpperCase();
  }

  return params;
}

export async function fetchCustomReportsList(input: CustomReportListParams) {
  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/getAllUserTasksByUserId`,
    "GET",
    listQueryParams(input),
  );
  if (res?.code !== 1) {
    return { rows: [] as any[], count: 0, error: res?.message || "Could not load reports" };
  }
  return {
    rows: (res?.data?.rows || []) as any[],
    count: res?.data?.count || 0,
    error: "" as string,
  };
}

export async function fetchCustomReportById(reportId: number) {
  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/${reportId}`,
    "GET",
  );
  return res?.code === 1 ? res.data : null;
}

export type CustomReportSummaryBucket = { name: string; count: number };

export type CustomReportSummary = {
  total: number;
  services: CustomReportSummaryBucket[];
  companies: CustomReportSummaryBucket[];
};

export async function fetchCustomReportsSummary(): Promise<CustomReportSummary> {
  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/customReportsSummary`,
    "GET",
    {},
  );
  if (res?.code !== 1 || !res.data) {
    return { total: 0, services: [], companies: [] };
  }
  const mapBuckets = (rows: any[]): CustomReportSummaryBucket[] =>
    (Array.isArray(rows) ? rows : [])
      .map((row) => ({
        name: String(row?.name ?? "").trim(),
        count: +(row?.count ?? 0),
      }))
      .filter((row) => row.name && row.count > 0);
  return {
    total: +(res.data.total ?? 0),
    services: mapBuckets(res.data.services),
    companies: mapBuckets(res.data.companies),
  };
}

export async function fetchCustomReportDeletedCount(
  filters: CustomReportListFilters & { templateCategory?: string },
  staffId?: number,
) {
  const params: Record<string, unknown> = {
    type: CUSTOM_REPORT_TYPE,
    status: "deleted",
  };
  if (staffId) params.staffId = staffId;
  if (filters.startDate) params.startDate = filters.startDate;
  if (filters.endDate) params.endDate = filters.endDate;
  if (filters.siteId) params.siteId = filters.siteId;
  if (filters.serviceId) params.serviceId = filters.serviceId;
  if (filters.keyword?.trim()) params.keyword = filters.keyword.trim();
  if (filters.templateCategory?.trim()) {
    params.templateCategory = filters.templateCategory.trim().toUpperCase();
  }

  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/getCountUserTasksByUserId`,
    "GET",
    params,
  );
  if (res?.code !== 1) return 0;
  const n = typeof res.data === "number" ? res.data : +(res?.data?.count ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function generateAutoReportInternalName(templateLabel?: string): string {
  const base = String(templateLabel || "New Report").trim() || "New Report";
  return `${base} - ${moment().format("YYYY-MM-DD HH-mm-ss")}`;
}

export type BuildCustomReportSavePayloadInput = {
  values: Record<string, any>;
  items: any[];
  profile?: { id?: number };
  staffId: number;
  editing?: any | null;
  templateLabel?: string;
  /** Persist as in-progress draft (no PDF/email). */
  draft?: boolean;
};

/** Maps report form values to the backend create/update DTO (task fields live here, not in UI). */
export function buildCustomReportSavePayload(input: BuildCustomReportSavePayloadInput) {
  const { values, items, profile, staffId, editing, templateLabel, draft } = input;
  const now = new Date();
  const startTime = editing?.startTime ? new Date(editing.startTime) : now;
  const endTime = editing?.endTime ? new Date(editing.endTime) : now;
  const checkIn = editing?.checkIn ? new Date(editing.checkIn) : now;
  const completed = editing?.checkOut ? new Date(editing.checkOut) : now;

  const existingName = String(editing?.taskName || values.taskName || "").trim();
  const taskName =
    existingName || generateAutoReportInternalName(templateLabel);

  const customerIdNum = Number(values.customerId);
  const siteRaw = values.siteId;
  const siteIdNum =
    siteRaw === "__other__" || siteRaw === "other"
      ? 0
      : Number(siteRaw);

  return {
    taskName,
    description: values.description || "",
    siteId: Number.isFinite(siteIdNum) && siteIdNum >= 0 ? siteIdNum : 0,
    siteName: values.siteName || "",
    siteLocation: values.siteLocation || "",
    siteAddress: values.siteAddress || "",
    staffId: staffId > 0 ? staffId : profile?.id ? +profile.id : 0,
    serviceId: values.serviceId || "",
    serviceName: values.serviceName || "",
    customerName: values.customerName || "",
    companyName: values.companyName || "",
    customerId: Number.isFinite(customerIdNum) && customerIdNum > 0 ? customerIdNum : 0,
    startTime,
    endTime,
    checkIn,
    completed,
    status: draft ? 3 : 1,
    reportTemplateId: +values.reportTemplateId || 0,
    notifiesStaff: editing?.notifiesStaff != null ? +editing.notifiesStaff : 1,
    items,
  };
}

export async function createCustomReport(payload: ReturnType<typeof buildCustomReportSavePayload>) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/createCustomerReports`,
    "POST",
    payload,
  );
}

export async function updateCustomReport(
  reportId: number,
  payload: ReturnType<typeof buildCustomReportSavePayload>,
) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/updateCustomerReports/${reportId}`,
    "PUT",
    payload,
  );
}

export async function deleteCustomReport(reportId: number) {
  return callAPIAsync(serviceType.COMMON, `${endPoint.USER_TASKS}/${reportId}`, "DELETE", null);
}

export async function restoreCustomReport(reportId: number) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/${reportId}/restore`,
    "PATCH",
    {},
  );
}

export async function clearDeletedCustomReports(ids: number[]) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/clear-deleted`,
    "PATCH",
    { ids },
  );
}

export async function markAllCustomReportsOpened() {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.USER_TASKS}/markAllNewReportsOpened`,
    "PATCH",
    {},
  );
}

export async function markCustomReportOpened(reportId: number, viewerType: number) {
  const markPath =
    viewerType === userType.ADMIN
      ? `${endPoint.USER_TASKS}/markAdminOpened/${reportId}`
      : viewerType === userType.CUSTOMER
        ? `${endPoint.USER_TASKS}/markCustomerOpened/${reportId}`
        : viewerType === userType.STAFF
          ? `${endPoint.USER_TASKS}/markStaffOpened/${reportId}`
          : null;
  if (!markPath) return null;
  return callAPIAsync(serviceType.COMMON, markPath, "PATCH", {});
}

export async function markCustomReportUnread(reportId: number, viewerType: number) {
  const markPath =
    viewerType === userType.ADMIN
      ? `${endPoint.USER_TASKS}/markAdminUnread/${reportId}`
      : viewerType === userType.CUSTOMER
        ? `${endPoint.USER_TASKS}/markCustomerUnread/${reportId}`
        : null;
  if (!markPath) return null;
  return callAPIAsync(serviceType.COMMON, markPath, "PATCH", {});
}

export function isCustomReportRow(row: any): boolean {
  return String(row?.type || "").toUpperCase() === CUSTOM_REPORT_TYPE;
}

export function canUserSoftDeleteCustomReport(
  row: any,
  profileId: number,
  profileType: number,
): boolean {
  if (!profileId || !row?.id) return false;
  if (!isCustomReportRow(row)) return false;
  if (profileType === userType.ADMIN) return true;
  if (profileType === userType.CUSTOMER) {
    return +row.customerId === profileId || +row.createdBy === profileId;
  }
  if (profileType === userType.STAFF) {
    return +row.staffId === profileId && +row.createdBy === profileId;
  }
  return false;
}

export function isDuplicateReportFieldNameError(res: any): boolean {
  const pgDetail = String(res?.details?.pg?.detail || res?.message || "");
  return pgDetail.includes("uq_user_task_reports_task_name");
}
