import moment from 'moment';

/** Category id — built-ins use stable slugs; custom categories get generated ids. */
export type CredentialCategoryId = string;

export type CredentialStatus =
  | 'valid'
  | 'expiring_soon'
  | 'expired'
  | 'missing'
  | 'pending_verification'
  | 'declined';

export type AttachmentKind = 'image' | 'pdf' | 'other';

export type OverallStatus =
  | 'compliant'
  | 'expiring_soon'
  | 'expired'
  | 'missing'
  | 'pending_verification'
  | 'declined'
  | 'empty';

export type CategoryDef = {
  id: CredentialCategoryId;
  name: string;
  documents: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CredentialDoc = {
  id: string;
  staffId: number;
  category: CredentialCategoryId;
  /** Optional detail when category alone is not enough (e.g. White Card under Certificates). */
  details?: string;
  status: CredentialStatus;
  issueDate?: string;
  expiryDate?: string;
  attachmentName?: string;
  attachmentUrl?: string;
  attachmentKind?: AttachmentKind;
  verified?: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  verificationNotes?: string;
  deletedAt?: string | null;
};

export type StaffProfile = {
  staffId: number;
  staffName: string;
  /** One or more compliance roles. */
  roles?: string[];
  /** First role — legacy single-role field from the API. */
  role?: string;
  /**
   * Categories hard-deleted as empty missing placeholders.
   * Excluded from missing gaps until a real doc is uploaded or roles change.
   */
  dismissedCategorySlugs?: string[];
};

export function staffRoleList(profile?: Pick<StaffProfile, 'roles' | 'role'> | null): string[] {
  if (!profile) return [];
  // Empty roles[] is authoritative (cleared). Only fall back to legacy
  // `role` when roles was never set (undefined/null — older payloads).
  if (Array.isArray(profile.roles)) {
    return [...new Set(profile.roles.map((r) => String(r || '').trim()).filter(Boolean))];
  }
  const single = String(profile.role || '').trim();
  return single ? [single] : [];
}

export function staffRolesLabel(profile?: Pick<StaffProfile, 'roles' | 'role'> | null): string {
  const roles = staffRoleList(profile);
  return roles.length ? roles.join(', ') : '';
}

/** Required category ids from all enforced roles assigned to the staff member. */
export function requiredCategoriesForStaffRoles(
  roleNames: string[],
  roleRequirements: RoleRequirement[],
  dismissedCategorySlugs: string[] = [],
): CredentialCategoryId[] {
  const dismissed = new Set(
    dismissedCategorySlugs.map((s) => String(s || '').trim()).filter(Boolean),
  );
  const required = new Set<CredentialCategoryId>();
  for (const name of roleNames) {
    const key = String(name || '').trim().toLowerCase();
    const req = roleRequirements.find(
      (r) => String(r.role || '').trim().toLowerCase() === key,
    );
    if (!req || req.enforced === false) continue;
    for (const id of req.categoryIds || []) {
      const slug = String(id || '').trim();
      if (!slug || dismissed.has(slug)) continue;
      required.add(slug);
    }
  }
  return [...required];
}

export type StaffRegisterRow = StaffProfile & {
  docs: CredentialDoc[];
  counts: Record<CredentialStatus, number>;
  total: number;
  overall: OverallStatus;
};

export type CredentialFormValues = {
  staffId: number;
  /** Compliance roles for the staff member (register), not a document field. */
  roles?: string[];
  /** @deprecated use roles */
  role?: string;
  category: CredentialCategoryId;
  details?: string;
  status: CredentialStatus;
  issueDate?: moment.Moment | null;
  expiryDate?: moment.Moment | null;
  attachmentName?: string;
  verified?: boolean;
  verifiedBy?: string;
  verifiedAt?: moment.Moment | null;
  verificationNotes?: string;
};

export type RoleRequirement = {
  role: string;
  categoryIds: CredentialCategoryId[];
  /** When on, staff My credentials treats listed categories as required for this role. */
  enforced: boolean;
};

export const STATUS_META: Record<
  CredentialStatus,
  { label: string; color: string; tone: string }
> = {
  valid: { label: 'Valid', color: 'green', tone: '' },
  expiring_soon: { label: 'Expiring Soon', color: 'orange', tone: 'amber' },
  expired: { label: 'Expired', color: 'red', tone: 'red' },
  missing: { label: 'Missing', color: 'default', tone: 'amber' },
  pending_verification: { label: 'Pending review', color: 'blue', tone: 'blue' },
  declined: { label: 'Declined', color: 'red', tone: 'red' },
};

export const OVERALL_META: Record<OverallStatus, { label: string; color: string }> = {
  compliant: { label: 'Compliant', color: 'green' },
  expiring_soon: { label: 'Expiring Soon', color: 'orange' },
  expired: { label: 'Expired', color: 'red' },
  missing: { label: 'Missing', color: 'default' },
  pending_verification: { label: 'Pending review', color: 'blue' },
  declined: { label: 'Declined', color: 'red' },
  empty: { label: 'No documents', color: 'default' },
};

export function emptyCounts(): Record<CredentialStatus, number> {
  return {
    valid: 0,
    expiring_soon: 0,
    expired: 0,
    missing: 0,
    pending_verification: 0,
    declined: 0,
  };
}

/** Recompute expiry-driven statuses (does not override pending/declined/missing). */
export function statusFromExpiry(
  status: CredentialStatus,
  expiryDate?: string | null,
  now = moment(),
): CredentialStatus {
  if (
    status === 'pending_verification' ||
    status === 'declined' ||
    status === 'missing'
  ) {
    return status;
  }
  if (!expiryDate) return status === 'expiring_soon' ? 'valid' : status;
  const expiry = moment(expiryDate, 'YYYY-MM-DD', true);
  if (!expiry.isValid()) return status;
  if (expiry.isBefore(now, 'day')) return 'expired';
  if (expiry.diff(now, 'days') <= 30) return 'expiring_soon';
  if (status === 'expired' || status === 'expiring_soon') return 'valid';
  return status;
}

export function summarizeDocs(docs: CredentialDoc[]): {
  counts: Record<CredentialStatus, number>;
  total: number;
  overall: OverallStatus;
} {
  const counts = emptyCounts();
  for (const doc of docs) {
    const status = statusFromExpiry(doc.status, doc.expiryDate);
    counts[status] += 1;
  }
  const total = docs.length;
  let overall: OverallStatus = 'empty';
  if (total === 0) overall = 'empty';
  else if (counts.expired > 0 || counts.declined > 0)
    overall = counts.expired > 0 ? 'expired' : 'declined';
  else if (counts.missing > 0) overall = 'missing';
  else if (counts.expiring_soon > 0) overall = 'expiring_soon';
  else if (counts.pending_verification > 0) overall = 'pending_verification';
  else overall = 'compliant';
  return { counts, total, overall };
}

/** Include missing required categories (when role is enforced) in overall. */
export function summarizeStaffCompliance(
  docs: CredentialDoc[],
  requiredCategoryIds: CredentialCategoryId[] = [],
): {
  counts: Record<CredentialStatus, number>;
  total: number;
  overall: OverallStatus;
  gapCategoryIds: CredentialCategoryId[];
} {
  const active = docs.filter((d) => !d.deletedAt);
  // Real hold = anything except empty missing placeholders (matches admin alert + reminders).
  const heldReal = new Set(
    active
      .filter((d) => d.status !== 'missing' || Boolean(d.attachmentUrl))
      .map((d) => d.category),
  );
  const gapCategoryIds = requiredCategoryIds.filter((id) => !heldReal.has(id));
  const summary = summarizeDocs(active);
  // Placeholders already counted via status=missing. Only add required categories
  // that have no doc row at all (e.g. hard-deleted + dismissed).
  const categoriesWithDoc = new Set(active.map((d) => d.category));
  const absentGaps = gapCategoryIds.filter((id) => !categoriesWithDoc.has(id));
  if (absentGaps.length) {
    summary.counts.missing += absentGaps.length;
  }
  if (gapCategoryIds.length) {
    if (
      summary.overall === 'empty' ||
      summary.overall === 'compliant' ||
      summary.overall === 'pending_verification' ||
      summary.overall === 'expiring_soon'
    ) {
      summary.overall = 'missing';
    }
  } else if (summary.total === 0 && requiredCategoryIds.length === 0) {
    summary.overall = 'empty';
  } else if (summary.total === 0 && requiredCategoryIds.length > 0) {
    summary.counts.missing = requiredCategoryIds.length;
    summary.overall = 'missing';
  }
  return { ...summary, gapCategoryIds };
}

export const MAX_CREDENTIAL_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function assertCredentialFile(file: File): string | null {
  if (file.size > MAX_CREDENTIAL_UPLOAD_BYTES) {
    return 'File must be 10 MB or smaller';
  }
  const kind = attachmentKindFromName(file.name, file.type);
  const okMime =
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    /\.(png|jpe?g|gif|webp|bmp|pdf|docx?)$/i.test(file.name);
  if (!okMime && kind === 'other') {
    return 'Use an image, PDF, or Word document';
  }
  return null;
}

export function attachmentKindFromName(name?: string, mime?: string): AttachmentKind {
  const lower = String(name || '').toLowerCase();
  const type = String(mime || '').toLowerCase();
  if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(lower)) return 'image';
  if (type.includes('pdf') || lower.endsWith('.pdf')) return 'pdf';
  return 'other';
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export function sampleThumb(label: string, tone = '#146438'): string {
  const safe = label.replace(/[<>&]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="120" viewBox="0 0 96 120">
  <rect width="96" height="120" rx="8" fill="#f4faf6"/>
  <rect x="1" y="1" width="94" height="118" rx="7" fill="none" stroke="#d6e9dc"/>
  <rect x="18" y="22" width="60" height="8" rx="2" fill="${tone}" opacity="0.2"/>
  <rect x="18" y="38" width="48" height="6" rx="2" fill="${tone}" opacity="0.15"/>
  <rect x="18" y="52" width="54" height="6" rx="2" fill="${tone}" opacity="0.15"/>
  <rect x="18" y="66" width="40" height="6" rx="2" fill="${tone}" opacity="0.15"/>
  <rect x="18" y="88" width="60" height="18" rx="4" fill="${tone}"/>
  <text x="48" y="101" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="11" font-weight="700">${safe}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function sortDate(a?: string, b?: string) {
  const aDate = a || '';
  const bDate = b || '';
  if (!aDate && !bDate) return 0;
  if (!aDate) return 1;
  if (!bDate) return -1;
  return aDate.localeCompare(bDate);
}

export function sortCategories(list: CategoryDef[]): CategoryDef[] {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

export function slugifyCategoryId(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || `category_${Date.now()}`;
}
