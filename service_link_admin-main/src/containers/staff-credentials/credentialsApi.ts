import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  CategoryDef,
  CredentialDoc,
  RoleRequirement,
  StaffProfile,
} from './types';

export type CredentialsSnapshot = {
  categories: CategoryDef[];
  staffList: StaffProfile[];
  /** Includes soft-deleted register rows for Deleted-tab name lookup */
  staffNames: Array<{ staffId: number; staffName: string }>;
  docs: CredentialDoc[];
  roleRequirements: RoleRequirement[];
};

const empty: CredentialsSnapshot = {
  categories: [],
  staffList: [],
  staffNames: [],
  docs: [],
  roleRequirements: [],
};

function normalizeSnapshot(data: any): CredentialsSnapshot {
  if (!data || typeof data !== 'object') return empty;
  const staffList = Array.isArray(data.staffList) ? data.staffList : [];
  const staffNames = Array.isArray(data.staffNames)
    ? data.staffNames
    : staffList.map((s: StaffProfile) => ({
        staffId: s.staffId,
        staffName: s.staffName,
      }));
  return {
    categories: Array.isArray(data.categories) ? data.categories : [],
    staffList,
    staffNames,
    docs: Array.isArray(data.docs) ? data.docs : [],
    roleRequirements: Array.isArray(data.roleRequirements)
      ? data.roleRequirements.map((r: RoleRequirement) => ({
          ...r,
          categoryIds: [...(r.categoryIds || [])],
          enforced: r.enforced !== false,
        }))
      : [],
  };
}

export async function fetchCredentialsSnapshot(): Promise<CredentialsSnapshot> {
  const res = await callAPIAsync(
    serviceType.COMMON,
    endPoint.STAFF_CREDENTIALS,
    'GET',
  );
  if (res?.code !== 1) throw new Error(res?.message || 'Could not load credentials');
  return normalizeSnapshot(res.data);
}

export async function fetchMyCredentials(): Promise<{
  categories: CategoryDef[];
  roleRequirements: RoleRequirement[];
  staff: StaffProfile | null;
  docs: CredentialDoc[];
}> {
  const res = await callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/mine`,
    'GET',
  );
  if (res?.code !== 1) throw new Error(res?.message || 'Could not load credentials');
  const data = res.data || {};
  return {
    categories: Array.isArray(data.categories) ? data.categories : [],
    roleRequirements: Array.isArray(data.roleRequirements)
      ? data.roleRequirements
      : [],
    staff: data.staff || null,
    docs: Array.isArray(data.docs) ? data.docs : [],
  };
}

export async function apiCreateCategory(payload: {
  id?: string;
  name: string;
  documents?: string;
}) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/categories`,
    'POST',
    payload,
  );
}

export async function apiUpdateCategory(
  slug: string,
  payload: { name?: string; documents?: string },
) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/categories/${encodeURIComponent(slug)}`,
    'PATCH',
    payload,
  );
}

export async function apiDeleteCategory(slug: string) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/categories/${encodeURIComponent(slug)}`,
    'DELETE',
  );
}

export async function apiSaveRoles(
  roleRequirements: Array<RoleRequirement & { previousRole?: string }>,
) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/roles`,
    'PUT',
    { roleRequirements },
  );
}

export async function apiUpsertStaff(payload: {
  staffId: number;
  staffName: string;
  roles?: string[];
  /** @deprecated use roles */
  role?: string;
}) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/staff`,
    'POST',
    payload,
  );
}

export async function apiCreateDoc(payload: Record<string, unknown>) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs`,
    'POST',
    payload,
  );
}

export async function apiUpdateDoc(id: string, payload: Record<string, unknown>) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs/${encodeURIComponent(id)}`,
    'PATCH',
    payload,
  );
}

export async function apiSoftDeleteDoc(id: string) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs/${encodeURIComponent(id)}/delete`,
    'POST',
  );
}

export async function apiRestoreDoc(id: string) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs/${encodeURIComponent(id)}/restore`,
    'POST',
  );
}

export async function apiHardDeleteDoc(id: string) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs/${encodeURIComponent(id)}`,
    'DELETE',
  );
}

export async function apiPurgeDeletedDocs() {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/docs/purge-deleted`,
    'POST',
  );
}

export async function apiRemoveStaff(staffId: number) {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/staff/${encodeURIComponent(String(staffId))}`,
    'DELETE',
  );
}

export async function apiSyncDirectoryStaff() {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/staff/sync-directory`,
    'POST',
  );
}

export async function apiSendCredentialReminders() {
  return callAPIAsync(
    serviceType.COMMON,
    `${endPoint.STAFF_CREDENTIALS}/reminders/send`,
    'POST',
  );
}

export async function apiQuickVerifyDoc(id: string, verifiedBy?: string) {
  return apiUpdateDoc(id, {
    status: 'valid',
    verified: true,
    verifiedBy: verifiedBy || 'Admin',
    verifiedAt: new Date().toISOString().slice(0, 10),
  });
}

export async function apiQuickDeclineDoc(id: string, notes: string) {
  return apiUpdateDoc(id, {
    status: 'declined',
    verified: false,
    verificationNotes: notes,
  });
}
