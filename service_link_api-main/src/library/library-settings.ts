export const LIBRARY_FILE_SIZE_OPTIONS_MB = [10, 25, 50, 100, 250, 500, 1024];
export const LIBRARY_DEFAULT_MAX_FILE_MB = 25;
export const LIBRARY_PLATFORM_STORAGE_BYTES = 5 * 1024 * 1024 * 1024;
export const LIBRARY_INFRA_MAX_FILE_MB = 50;

export const LIBRARY_TYPE_GROUPS = {
  pdf: ['pdf'],
  word: ['doc', 'docx', 'rtf'],
  excel: ['xls', 'xlsx', 'csv'],
  powerpoint: ['ppt', 'pptx'],
  images: ['jpg', 'jpeg', 'png', 'webp'],
  zip: ['zip'],
  text: ['txt'],
  opendocument: ['odt', 'ods', 'odp'],
} as const;

export type LibraryTypeGroup = keyof typeof LIBRARY_TYPE_GROUPS;

export const LIBRARY_TYPE_GROUP_IDS = Object.keys(LIBRARY_TYPE_GROUPS) as LibraryTypeGroup[];

export const LIBRARY_RETENTION_OPTIONS = ['never', '7', '30', '90', '365'] as const;
export type LibraryRetention = (typeof LIBRARY_RETENTION_OPTIONS)[number];

export type LibraryOrgSettings = {
  maxFileMb: number;
  storageQuotaBytes: number;
  allowedTypes: LibraryTypeGroup[];
  deletedRetention: LibraryRetention;
};

export function platformMaxFileMb(): number {
  return Math.min(LIBRARY_INFRA_MAX_FILE_MB, Math.max(...LIBRARY_FILE_SIZE_OPTIONS_MB));
}

export function permittedFileSizeOptionsMb(): number[] {
  const cap = platformMaxFileMb();
  return LIBRARY_FILE_SIZE_OPTIONS_MB.filter((value) => value <= cap);
}

export function defaultLibrarySettings(): LibraryOrgSettings {
  return {
    maxFileMb: LIBRARY_DEFAULT_MAX_FILE_MB,
    storageQuotaBytes: LIBRARY_PLATFORM_STORAGE_BYTES,
    allowedTypes: [...LIBRARY_TYPE_GROUP_IDS],
    deletedRetention: 'never',
  };
}

export function extensionsForTypes(groups: LibraryTypeGroup[]): string[] {
  return groups.flatMap((group) => [...(LIBRARY_TYPE_GROUPS[group] || [])]);
}

export function retentionDays(value: LibraryRetention): number | null {
  if (value === 'never') return null;
  const days = Number(value);
  return Number.isFinite(days) && days > 0 ? days : null;
}

export function libraryTypeLabel(itemType: string, name: string): string {
  if (itemType === 'folder') return 'Folder';
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (/\.(doc|docx|odt|rtf)$/.test(lower)) return 'Word';
  if (/\.(xls|xlsx|csv|ods)$/.test(lower)) return 'Excel';
  if (/\.(ppt|pptx|odp)$/.test(lower)) return 'PowerPoint';
  if (/\.(jpg|jpeg|png|webp)$/.test(lower)) return 'Image';
  if (lower.endsWith('.zip')) return 'ZIP';
  if (lower.endsWith('.txt')) return 'Text';
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1).toUpperCase() : '';
  return ext || 'File';
}

export function compareLibraryItems(
  left: { itemType: string; name: string; sizeBytes?: number | null; updatedAt?: string | Date | null },
  right: { itemType: string; name: string; sizeBytes?: number | null; updatedAt?: string | Date | null },
  sort: string,
  order: 'asc' | 'desc',
): number {
  if (left.itemType !== right.itemType) return left.itemType === 'folder' ? -1 : 1;
  const direction = order === 'desc' ? -1 : 1;
  let result = 0;
  if (sort === 'type') {
    result = libraryTypeLabel(left.itemType, left.name).localeCompare(libraryTypeLabel(right.itemType, right.name), undefined, { sensitivity: 'base' });
  } else if (sort === 'size') {
    result = (Number(left.sizeBytes) || 0) - (Number(right.sizeBytes) || 0);
  } else if (sort === 'modified') {
    result = new Date(left.updatedAt || 0).getTime() - new Date(right.updatedAt || 0).getTime();
  } else {
    result = String(left.name || '').localeCompare(String(right.name || ''), undefined, { sensitivity: 'base' });
  }
  if (result === 0) {
    result = String(left.name || '').localeCompare(String(right.name || ''), undefined, { sensitivity: 'base' });
  }
  return result * direction;
}
