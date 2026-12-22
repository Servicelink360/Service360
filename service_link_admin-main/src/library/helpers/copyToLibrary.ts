import urlConfig from '@app/config/site.config';
import serviceType from '@app/constants/serviceType';
import { callAPIAsync, callAPIUploadAsync } from '@app/library/helpers/api';

const INVALID_NAME = /[<>:"|?*\u0000-\u001f]/g;

type LibraryRow = { id: number; name: string; itemType: 'folder' | 'file' };

export function librarySafeFileName(base: string, extension: string) {
  const ext = String(extension || '').replace(/^\./, '').toLowerCase() || 'bin';
  const cleaned = String(base || 'file')
    .replace(INVALID_NAME, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'file';
  const withoutExt = cleaned.toLowerCase().endsWith(`.${ext}`)
    ? cleaned.slice(0, -(ext.length + 1))
    : cleaned;
  return `${withoutExt.slice(0, 170)}.${ext}`;
}

export function extensionFromBlob(blob: Blob, fallback = 'jpg') {
  const type = String(blob?.type || '').toLowerCase();
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('pdf')) return 'pdf';
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
  return fallback;
}

export async function fetchAuthorizedBlob(pathOrUrl: string): Promise<Blob> {
  const raw = String(pathOrUrl || '').trim();
  if (!raw) throw new Error('Could not read the file');
  const isAbsolute = /^(https?:|blob:|data:)/i.test(raw);
  const url = isAbsolute ? raw : `${String(urlConfig.orderApiURL || '').replace(/\/+$/, '')}/${raw.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = {};
  const needsAuth = !isAbsolute || /\/v1\//.test(url);
  if (needsAuth && !raw.startsWith('blob:') && !raw.startsWith('data:')) {
    headers.Authorization = `Bearer ${localStorage.getItem('id_token') || ''}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    let message = 'Could not read the file';
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  if (!blob?.size) throw new Error('The file is empty');
  return blob;
}

async function libraryRootId() {
  const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/root', 'GET');
  if (res?.code !== 1 || !res?.data?.id) {
    throw new Error(res?.message || 'Could not open Library');
  }
  return Number(res.data.id);
}

async function listFolder(parentId: number): Promise<LibraryRow[]> {
  const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items', 'GET', {
    parentId,
    scope: 'active',
    sort: 'name',
    order: 'asc',
    limit: 200,
  });
  if (res?.code !== 1) throw new Error(res?.message || 'Could not open Library');
  return Array.isArray(res.data?.items) ? res.data.items : [];
}

async function ensureFolder(parentId: number, name: string) {
  const existing = (await listFolder(parentId)).find((item) => item.itemType === 'folder' && item.name === name);
  if (existing) return Number(existing.id);
  const created: any = await callAPIAsync(serviceType.COMMON, 'v1/library/folders', 'POST', { parentId, name });
  if (created?.code === 1 && created?.data?.id) return Number(created.data.id);
  const again = (await listFolder(parentId)).find((item) => item.itemType === 'folder' && item.name === name);
  if (again) return Number(again.id);
  throw new Error(created?.message || `Could not create ${name} in Library`);
}

function nextAvailableName(fileName: string, taken: Set<string>) {
  if (!taken.has(fileName.toLowerCase())) return fileName;
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${stem} (${i})${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${stem} ${Date.now()}${ext}`;
}

export async function copyFileToLibrary(options: {
  blob: Blob;
  fileName: string;
  folderName: string;
}): Promise<{ folderName: string; fileName: string }> {
  const rootId = await libraryRootId();
  const folderId = await ensureFolder(rootId, options.folderName);
  const taken = new Set((await listFolder(folderId)).map((item) => String(item.name || '').toLowerCase()));
  let fileName = nextAvailableName(options.fileName, taken);
  const mime = options.blob.type || 'application/octet-stream';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const file = new File([options.blob], fileName, { type: mime, lastModified: Date.now() });
    const form = new FormData();
    form.append('parentId', String(folderId));
    form.append('files', file, fileName);
    const res: any = await callAPIUploadAsync(serviceType.COMMON, 'v1/library/files', 'POST', form);
    if (res?.code === 1 && !res.data?.errors?.length) {
      return { folderName: options.folderName, fileName };
    }
    const errorText = res?.data?.errors?.[0]?.message || res?.message || 'Could not copy to Library';
    if (!/already exists/i.test(errorText) || attempt === 2) {
      throw new Error(errorText);
    }
    taken.add(fileName.toLowerCase());
    fileName = nextAvailableName(options.fileName, taken);
  }
  throw new Error('Could not copy to Library');
}
