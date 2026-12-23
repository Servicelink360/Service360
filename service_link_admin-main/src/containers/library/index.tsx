import Layout from '@app/components/layout/Layout';
import urlConfig from '@app/config/site.config';
import { callAPIAsync, callAPIUploadAsync } from '@app/library/helpers/api';
import { formatAuDateTime } from '@app/library/helpers/australianDatetime';
import serviceType from '@app/constants/serviceType';
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  ExportOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  FileZipOutlined,
  FolderFilled,
  FolderOpenOutlined,
  FolderOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined,
  UnorderedListOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Button, Checkbox, Input, Modal, Popconfirm, Progress, Tooltip, message } from 'antd';
import axios from 'axios';
import mammoth from 'mammoth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './library.css';

type LibraryItem = {
  id: number;
  parentId: number | null;
  name: string;
  itemType: 'folder' | 'file';
  mimeType?: string | null;
  sizeBytes?: number | null;
  updatedAt?: string;
  path?: string;
  folderPath?: string;
  containingFolderId?: number | null;
  matchIn?: 'name' | 'content' | 'both';
  matchSnippet?: string;
};

type PreviewState = {
  name: string;
  kind: 'pdf' | 'image' | 'docx';
  url?: string;
  html?: string;
};

function canPreview(item: LibraryItem) {
  if (item.itemType !== 'file') return false;
  const name = item.name.toLowerCase();
  return name.endsWith('.pdf') || /\.(png|jpe?g|webp)$/.test(name) || name.endsWith('.docx');
}

type MenuAction = {
  label: string;
  run: () => void | Promise<void>;
  separatorBefore?: boolean;
};

/** Chrome blocks XMLHttpRequest from reading some dropped File handles (net::ERR_ACCESS_DENIED). Copy the bytes first. */
async function materializeFile(file: File): Promise<File> {
  const buffer = await file.arrayBuffer();
  return new File([buffer], file.name, {
    type: file.type || 'application/octet-stream',
    lastModified: file.lastModified,
  });
}

function readDirectoryBatch(reader: { readEntries: (ok: (entries: any[]) => void, err: (error: Error) => void) => void }): Promise<any[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

async function readAllDirectoryEntries(reader: { readEntries: (ok: (entries: any[]) => void, err: (error: Error) => void) => void }): Promise<any[]> {
  const all: any[] = [];
  for (;;) {
    const batch = await readDirectoryBatch(reader);
    if (!batch.length) break;
    all.push(...batch);
  }
  return all;
}

type DropNode =
  | { kind: 'file'; file: File }
  | { kind: 'folder'; name: string; children: DropNode[] };

type DropSnapshot = { entries: any[]; files: File[] };

function dropHasFiles(transfer: DataTransfer | null) {
  const types = Array.from(transfer?.types || []);
  return types.includes('Files') || types.includes('application/x-moz-file');
}

function snapshotDrop(transfer: DataTransfer | null): DropSnapshot {
  const entries: any[] = [];
  const items = transfer?.items;
  if (items) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item || (item.kind && item.kind !== 'file')) continue;
      try {
        const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
        if (entry) entries.push(entry);
      } catch {
        // A single unreadable entry should not cancel the rest of the drop.
      }
    }
  }
  return { entries, files: Array.from(transfer?.files || []) };
}

function draggedLibraryIds(transfer: DataTransfer | null) {
  const raw = transfer?.getData('application/x-s360-library') || transfer?.getData('text/plain') || '';
  return raw.split(',').map((value) => Number(value)).filter((id) => Number.isInteger(id) && id > 0);
}

async function collectDropTree(snapshot: DropSnapshot, onFound?: (files: number, folders: number) => void): Promise<DropNode[]> {
  const entries = snapshot.entries || [];
  if (!entries.length) {
    const files = (snapshot.files || []).map((file) => ({ kind: 'file' as const, file }));
    onFound?.(files.length, 0);
    return files;
  }

  let foundFiles = 0;
  let foundFolders = 0;
  const noteFound = () => onFound?.(foundFiles, foundFolders);

  const readEntry = async (entry: any): Promise<DropNode | null> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
      foundFiles += 1;
      noteFound();
      return { kind: 'file', file };
    }
    if (entry.isDirectory) {
      foundFolders += 1;
      noteFound();
      const children: DropNode[] = [];
      const nested = await readAllDirectoryEntries(entry.createReader());
      for (const child of nested) {
        const node = await readEntry(child);
        if (node) children.push(node);
      }
      return { kind: 'folder', name: entry.name, children };
    }
    return null;
  };

  const nodes: DropNode[] = [];
  for (const entry of entries) {
    const node = await readEntry(entry);
    if (node) nodes.push(node);
  }
  return nodes;
}

function countDropNodes(nodes: DropNode[]): { files: number; folders: number } {
  return nodes.reduce((total, node) => {
    if (node.kind === 'file') return { files: total.files + 1, folders: total.folders };
    const nested = countDropNodes(node.children);
    return { files: total.files + nested.files, folders: total.folders + nested.folders + 1 };
  }, { files: 0, folders: 0 });
}

function dropHasFolder(nodes: DropNode[]) {
  return nodes.some((node) => node.kind === 'folder');
}

function uploadMustStop(reason: string) {
  return /rate limit|quota reached|network error|folder not found|still opening|unauthorized/i.test(String(reason || ''));
}

async function listLibraryChildren(parentId: number): Promise<LibraryItem[]> {
  const items: LibraryItem[] = [];
  let page = 1;
  for (;;) {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items', 'GET', {
      parentId,
      scope: 'active',
      sort: 'name',
      order: 'asc',
      page,
      limit: 200,
    });
    if (res?.code !== 1) throw new Error(res?.message || 'Could not open that folder');
    const batch: LibraryItem[] = res.data?.items || [];
    items.push(...batch);
    const total = Number(res.data?.total || 0);
    if (items.length >= total || !batch.length) break;
    page += 1;
  }
  return items;
}

function formatSize(bytes?: number | null) {
  if (bytes == null) return '—';
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatStorage(bytes?: number | null) {
  if (bytes == null) return '—';
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value < 1024 * 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${(value / (1024 * 1024 * 1024 * 1024)).toFixed(1)} TB`;
}

function formatItemSize(item: LibraryItem) {
  if (item.itemType === 'folder' && !(Number(item.sizeBytes) > 0)) return '—';
  return formatSize(item.sizeBytes);
}

function formatDate(value?: string) {
  return formatAuDateTime(value);
}

function fileTypeLabel(item: LibraryItem) {
  if (item.itemType === 'folder') return 'Folder';
  const name = item.name.toLowerCase();
  if (name.endsWith('.pdf')) return 'PDF';
  if (/\.(doc|docx|odt|rtf)$/.test(name)) return 'Word';
  if (/\.(xls|xlsx|csv|ods)$/.test(name)) return 'Excel';
  if (/\.(ppt|pptx|odp)$/.test(name)) return 'PowerPoint';
  if (/\.(jpg|jpeg|png|webp)$/.test(name)) return 'Image';
  if (name.endsWith('.zip')) return 'ZIP';
  if (name.endsWith('.txt')) return 'Text';
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toUpperCase() : '';
  return ext || 'File';
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanDisplaySnippet(text: string, query = '') {
  let value = String(text || '')
    .replace(/[^\u0020-\u007e\u00a0-\u024f…]/g, ' ')
    .replace(/\b[\w .'-]{1,40}![A-Z]{1,3}\d+\b/g, ' ')
    .replace(/(^|\s)((?:[A-Za-z0-9]\s+){2,}[A-Za-z0-9])(?=\s|$|[.…])/g, (_match, lead: string, run: string) => `${lead}${run.replace(/\s+/g, '')}`)
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
  const lower = value.toLowerCase();
  let at = -1;
  for (const token of tokens) {
    const found = lower.indexOf(token);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  if (at > 28) value = `…${value.slice(at)}`;
  return value;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
  if (!text || !tokens.length) return <>{text}</>;
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'ig');
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, index) => (
        tokens.some((token) => part.toLowerCase() === token.toLowerCase())
          ? <mark key={`${part}-${index}`} className="s360-library-hit">{part}</mark>
          : <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>
      ))}
    </>
  );
}

function fileIcon(item: LibraryItem) {
  if (item.itemType === 'folder') return <FolderFilled className="s360-library-folder" />;
  const name = item.name.toLowerCase();
  if (name.endsWith('.pdf')) return <FilePdfOutlined style={{ color: '#dc2626' }} />;
  if (name.endsWith('.doc') || name.endsWith('.docx') || name.endsWith('.odt') || name.endsWith('.rtf')) {
    return <FileWordOutlined style={{ color: '#2563eb' }} />;
  }
  if (name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv') || name.endsWith('.ods')) {
    return <FileExcelOutlined style={{ color: '#15803d' }} />;
  }
  if (name.endsWith('.ppt') || name.endsWith('.pptx') || name.endsWith('.odp')) {
    return <FilePptOutlined style={{ color: '#d24726' }} />;
  }
  if (/\.(jpg|jpeg|png|webp)$/.test(name)) return <FileImageOutlined style={{ color: '#146438' }} />;
  if (name.endsWith('.zip')) return <FileZipOutlined />;
  return <FileTextOutlined />;
}

function apiUrl(path: string) {
  const base = String(urlConfig.orderApiURL || '').replace(/\/?$/, '/');
  return `${base}${path.replace(/^\//, '')}`;
}

async function fetchBlob(path: string) {
  const response = await axios.get(apiUrl(path), {
    responseType: 'blob',
    headers: { Authorization: `Bearer ${localStorage.getItem('id_token') || ''}` },
  });
  return response.data as Blob;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const LibraryPage: React.FC = () => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [rootId, setRootId] = useState<number | null>(null);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [breadcrumb, setBreadcrumb] = useState<Array<{ id: number; name: string }>>([]);
  const [tab, setTab] = useState<'active' | 'deleted'>('active');
  const [deletedCount, setDeletedCount] = useState(0);
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [sort, setSort] = useState('name');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [columnSort, setColumnSort] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'folder' | 'library'>('folder');
  const [searching, setSearching] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; item: LibraryItem } | null>(null);
  const [usage, setUsage] = useState('');
  const [usedBytes, setUsedBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [maxFileMb, setMaxFileMb] = useState(25);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dropBusy, setDropBusy] = useState(false);
  const [dropProgress, setDropProgress] = useState({ percent: 0, label: '', detail: '' });
  const [uploadNotice, setUploadNotice] = useState('');
  const [uploadStopped, setUploadStopped] = useState(false);
  const folderIdRef = useRef<number | null>(null);
  const tabRef = useRef<'active' | 'deleted'>('active');
  const dropBusyRef = useRef(false);
  const uploadSkipsRef = useRef<string[]>([]);
  const uploadStopRef = useRef('');
  const dropProgressKeyRef = useRef('');
  folderIdRef.current = folderId;
  const [renameItem, setRenameItem] = useState<LibraryItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [destination, setDestination] = useState<{ mode: 'move' | 'copy' | 'restore'; ids: number[] } | null>(null);
  const [destinationId, setDestinationId] = useState('');
  const [pickerFolderId, setPickerFolderId] = useState<number | null>(null);
  const [pickerFolders, setPickerFolders] = useState<LibraryItem[]>([]);
  const [pickerCrumb, setPickerCrumb] = useState<Array<{ id: number; name: string }>>([]);
  const [activity, setActivity] = useState<any[] | null>(null);
  const [versions, setVersions] = useState<any[] | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const selectedItems = useMemo(() => items.filter((item) => selected.includes(item.id)), [items, selected]);
  const allSelected = items.length > 0 && items.every((item) => selected.includes(item.id));
  const upFolderId = tab === 'active' && breadcrumb.length > 1 ? breadcrumb[breadcrumb.length - 2].id : null;
  const folderCount = items.filter((item) => item.itemType === 'folder').length;
  const fileCount = items.filter((item) => item.itemType === 'file').length;
  const currentBytes = items.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  const storagePercent = quotaBytes && quotaBytes > 0 && usedBytes != null
    ? (usedBytes / quotaBytes) * 100
    : null;
  const storageLevel = storagePercent == null ? '' : storagePercent >= 90 ? 'critical' : storagePercent >= 75 ? 'warning' : '';

  const toggleChecked = (id: number, checked: boolean) => {
    setSelected((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((itemId) => itemId !== id)));
  };

  const refreshCount = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/deleted/count', 'GET');
    setDeletedCount(Number(res?.data) || 0);
  }, []);

  const loadUsage = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/storage', 'GET');
    if (res?.code === 1) {
      setMaxFileMb(Number(res.data.maxFileMb) || 25);
      setUsedBytes(Number(res.data.usedBytes) || 0);
      setQuotaBytes(Number(res.data.storageQuotaBytes) || 0);
      setUsage(`${formatStorage(res.data.usedBytes)} used · ${res.data.files} files · limit ${res.data.maxFileMb} MB`);
    }
  }, []);

  const openFolder = useCallback(async (id: number, push = true) => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items', 'GET', {
      parentId: id,
      scope: 'active',
      sort,
      order,
      limit: 200,
    });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not open the folder');
      return;
    }
    if (tabRef.current === 'deleted') return;
    tabRef.current = 'active';
    setTab('active');
    setSearching(false);
    setFolderId(id);
    setItems(res.data.items || []);
    setBreadcrumb(res.data.breadcrumb || []);
    setSelected([]);
    if (push) {
      setHistory((prev) => {
        const next = prev.slice(0, historyIndex + 1);
        next.push(id);
        setHistoryIndex(next.length - 1);
        return next;
      });
    }
  }, [historyIndex, order, sort]);

  const loadDeleted = useCallback(async () => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items', 'GET', {
      scope: 'deleted',
      sort,
      order,
      limit: 200,
    });
    if (tabRef.current !== 'deleted') return;
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load Deleted');
      return;
    }
    setItems(res.data.items || []);
    setBreadcrumb([{ id: rootId || 0, name: 'Deleted' }]);
    setSelected([]);
    setSearching(false);
  }, [order, rootId, sort]);

  useEffect(() => {
    (async () => {
      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/root', 'GET');
      if (res?.code !== 1) {
        message.error(res?.message || 'Library is unavailable');
        return;
      }
      setRootId(res.data.id);
      await openFolder(res.data.id, true);
      await refreshCount();
      await loadUsage();
    })();
    // Initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseSort = (key: string) => {
    if (sort === key) setOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(key);
      setOrder('asc');
    }
    if (searching) setColumnSort(true);
  };

  const sortMark = (key: string) => {
    if (searching && !columnSort) return '';
    if (sort !== key) return '';
    return order === 'asc' ? ' ↑' : ' ↓';
  };

  const runSearch = async () => {
    if (!query.trim()) {
      if (tab === 'deleted') await loadDeleted();
      else if (folderId) await openFolder(folderId, false);
      return;
    }
    const searchTab = tabRef.current;
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/search', 'GET', {
      q: query.trim(),
      scope: searchTab === 'deleted' ? 'deleted' : 'active',
      parentId: searchTab === 'active' && searchScope === 'folder' ? folderId : undefined,
      limit: 50,
      ...(columnSort ? { sort, order } : {}),
    });
    if (tabRef.current !== searchTab) return;
    if (res?.code !== 1) {
      message.error(res?.message || 'Search failed');
      return;
    }
    setSearching(true);
    setItems(res.data.items || []);
    setSearchTotal(Number(res.data.total) || (res.data.items || []).length);
    setSelected([]);
  };

  const clearSearch = async () => {
    setQuery('');
    setSearchTotal(0);
    setColumnSort(false);
    if (tab === 'deleted') await loadDeleted();
    else if (folderId) await openFolder(folderId, false);
  };

  useEffect(() => {
    if (!folderId) return;
    if (searching) {
      if (columnSort && query.trim()) void runSearch();
      return;
    }
    if (tab === 'deleted') void loadDeleted();
    else void openFolder(folderId, false);
  }, [sort, order, columnSort]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshView = async () => {
    if (searching && query.trim()) await runSearch();
    else if (tab === 'deleted') await loadDeleted();
    else if (folderId) await openFolder(folderId, false);
  };

  const refreshLibrary = async () => {
    await refreshView();
    await refreshCount();
    await loadUsage();
  };

  const noteSkippedUpload = (problem: string) => {
    const text = problem || 'Upload failed';
    if (!uploadSkipsRef.current.includes(text)) uploadSkipsRef.current.push(text);
  };

  const notifyUploadProblem = (problem: string) => {
    const text = problem || 'Upload failed';
    uploadStopRef.current = text;
    setUploadStopped(true);
    setUploadNotice(text);
    message.error(text);
  };

  const resetUploadOutcome = () => {
    uploadSkipsRef.current = [];
    uploadStopRef.current = '';
    setUploadStopped(false);
    setUploadNotice('');
  };

  const finishUploadNotice = () => {
    const stopReason = uploadStopRef.current;
    const skips = uploadSkipsRef.current;
    if (stopReason) {
      setUploadStopped(true);
      setUploadNotice(skips.length ? `${stopReason}\n${skips.join('\n')}` : stopReason);
      return;
    }
    if (!skips.length) return;
    const shown = skips.slice(0, 30);
    const more = skips.length - shown.length;
    setUploadStopped(false);
    setUploadNotice(
      `${skips.length} file${skips.length === 1 ? '' : 's'} could not be uploaded.\n${shown.join('\n')}${more > 0 ? `\n…and ${more} more` : ''}`,
    );
    message.warning(`${skips.length} file${skips.length === 1 ? '' : 's'} could not be uploaded`);
  };

  const uploadFilesTo = async (
    parentId: number,
    fileList: File[],
    onFileProgress?: (info: { fileName: string; fileIndex: number; fileCount: number; filePercent: number }) => void,
    pathPrefix = '',
  ) => {
    const ready: File[] = [];
    const maxBytes = maxFileMb * 1024 * 1024;
    let existingNames = new Set<string>();
    try {
      existingNames = new Set((await listLibraryChildren(parentId)).map((item) => item.name.toLowerCase()));
    } catch (error) {
      notifyUploadProblem((error as Error)?.message || 'Could not open that folder');
      return false;
    }
    for (const file of fileList) {
      const label = `${pathPrefix}${file.name}`;
      if (existingNames.has(file.name.toLowerCase())) {
        noteSkippedUpload(`${label}: already in Library`);
        continue;
      }
      try {
        const readyFile = await materializeFile(file);
        if (!readyFile.size) {
          noteSkippedUpload(`${label}: The file is empty`);
          continue;
        }
        if (readyFile.size > maxBytes) {
          noteSkippedUpload(`${label} is larger than ${maxFileMb} MB`);
          continue;
        }
        ready.push(readyFile);
      } catch {
        noteSkippedUpload(`Could not read ${label}`);
      }
    }
    const batchSize = onFileProgress ? 1 : 40;
    for (let index = 0; index < ready.length; index += batchSize) {
      const batch = ready.slice(index, index + batchSize);
      const form = new FormData();
      form.append('parentId', String(parentId));
      batch.forEach((file) => form.append('files', file, file.name));
      const batchBytes = batch.reduce((sum, file) => sum + file.size, 0);
      onFileProgress?.({
        fileName: batch[0]?.name || '',
        fileIndex: index,
        fileCount: fileList.length,
        filePercent: 0,
      });
      const res: any = await callAPIUploadAsync(serviceType.COMMON, 'v1/library/files', 'POST', form, onFileProgress ? {
        uploadFileSize: batchBytes,
        onUploadProgress: (filePercent: number) => {
          onFileProgress({
            fileName: batch[0]?.name || '',
            fileIndex: index,
            fileCount: fileList.length,
            filePercent,
          });
        },
      } : null);
      const failedItems = Array.isArray(res?.data?.errors) ? res.data.errors : [];
      if (res?.code !== 1) {
        const failed = failedItems[0];
        const fileName = failed?.name || batch[0]?.name || '';
        const reason = failed?.message || res?.message || 'Upload failed';
        const problem = fileName && !String(reason).includes(fileName) ? `${pathPrefix}${fileName}: ${reason}` : reason;
        if (uploadMustStop(reason) || uploadMustStop(problem) || !failedItems.length) {
          notifyUploadProblem(problem);
          return false;
        }
        failedItems.forEach((item: { name?: string; message?: string }) => {
          const name = item?.name || fileName;
          const itemReason = item?.message || reason;
          noteSkippedUpload(name && !String(itemReason).includes(name) ? `${pathPrefix}${name}: ${itemReason}` : itemReason);
        });
      } else if (failedItems.length) {
        failedItems.forEach((item: { name?: string; message?: string }) => {
          const name = item?.name || '';
          const itemReason = item?.message || 'Upload failed';
          noteSkippedUpload(name && !String(itemReason).includes(name) ? `${pathPrefix}${name}: ${itemReason}` : itemReason);
        });
      }
      batch.forEach((file) => existingNames.add(file.name.toLowerCase()));
      onFileProgress?.({
        fileName: batch[0]?.name || '',
        fileIndex: index + batch.length,
        fileCount: fileList.length,
        filePercent: 100,
      });
    }
    return true;
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (!files.length || !folderId || tab === 'deleted') return;
    resetUploadOutcome();
    const ok = await uploadFilesTo(folderId, files);
    setUploadOpen(false);
    await openFolder(folderId, false);
    await loadUsage();
    finishUploadNotice();
    if (!ok) return;
  };

  const placeDroppedNodes = async (
    parentId: number,
    nodes: DropNode[],
    tracker?: { files: number; folders: number; doneFiles: number; doneFolders: number; folderName: string },
    pathPrefix = '',
  ): Promise<boolean> => {
    const report = (detail: string, filePartial = 0) => {
      if (!tracker) return;
      const total = tracker.files + tracker.folders;
      const done = tracker.doneFiles + tracker.doneFolders + filePartial;
      const percent = total ? Math.min(99, Math.round((done / total) * 100)) : 0;
      const label = tracker.folderName ? `Uploading ${tracker.folderName}` : 'Uploading dropped items';
      const key = `${percent}|${label}|${detail}`;
      if (dropProgressKeyRef.current === key) return;
      dropProgressKeyRef.current = key;
      setDropProgress({ percent, label, detail });
    };

    const files = nodes.filter((node): node is { kind: 'file'; file: File } => node.kind === 'file').map((node) => node.file);
    if (files.length) {
      const startDone = tracker?.doneFiles || 0;
      const uploaded = await uploadFilesTo(parentId, files, tracker ? (info) => {
        const completedInThisCall = Math.min(files.length, info.fileIndex);
        tracker.doneFiles = startDone + completedInThisCall;
        const partial = info.filePercent < 100 ? info.filePercent / 100 : 0;
        const current = Math.min(tracker.files, tracker.doneFiles + (info.filePercent < 100 ? 1 : 0));
        report(
          tracker.files
            ? `${current} of ${tracker.files} files${info.fileName ? ` · ${info.fileName}` : ''}`
            : info.fileName,
          partial,
        );
      } : undefined, pathPrefix);
      if (!uploaded) return false;
      if (tracker) tracker.doneFiles = startDone + files.length;
    }
    for (const node of nodes) {
      if (node.kind !== 'folder') continue;
      report(`Creating folder ${node.name}`);
      const created: any = await callAPIAsync(serviceType.COMMON, 'v1/library/folders', 'POST', {
        parentId,
        name: node.name,
      });
      let folderIdForNode = created?.code === 1 ? Number(created?.data?.id) : 0;
      if (!folderIdForNode) {
        const createMessage = created?.message || `Could not create ${node.name}`;
        if (String(createMessage).includes('already exists')) {
          try {
            const existing = (await listLibraryChildren(parentId)).find(
              (item) => item.itemType === 'folder' && item.name.toLowerCase() === node.name.toLowerCase(),
            );
            folderIdForNode = existing?.id || 0;
          } catch (error) {
            notifyUploadProblem((error as Error)?.message || createMessage);
            return false;
          }
        }
        if (!folderIdForNode) {
          notifyUploadProblem(createMessage);
          return false;
        }
      }
      if (tracker) tracker.doneFolders += 1;
      const placed = await placeDroppedNodes(folderIdForNode, node.children, tracker, `${pathPrefix}${node.name}/`);
      if (!placed) return false;
    }
    return true;
  };

  const createFolder = async () => {
    if (!folderId) return;
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/folders', 'POST', { parentId: folderId });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not create the folder');
      return;
    }
    await openFolder(folderId, false);
  };

  const toggleSelect = (item: LibraryItem, event?: React.MouseEvent) => {
    const multi = !!event && (event.ctrlKey || event.metaKey || event.shiftKey);
    setSelected((prev) => {
      if (multi) return prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id];
      return [item.id];
    });
  };

  const openItem = async (item: LibraryItem) => {
    if (tab === 'deleted') return;
    if (item.itemType === 'folder') {
      await openFolder(item.id, true);
      return;
    }
    const res: any = await callAPIAsync(serviceType.COMMON, `v1/library/items/${item.id}/open`, 'POST');
    if (res?.code !== 1) message.error(res?.message || 'Could not open this file');
  };

  const closePreview = () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const previewItem = async (item: LibraryItem) => {
    if (tab === 'deleted') return;
    if (item.itemType === 'folder') {
      await openFolder(item.id, true);
      return;
    }
    if (!canPreview(item)) {
      await openItem(item);
      return;
    }
    const name = item.name.toLowerCase();
    try {
      const blob = await fetchBlob(`v1/library/items/${item.id}/preview`);
      if (name.endsWith('.docx')) {
        const converted = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
        setPreview({ name: item.name, kind: 'docx', html: converted.value || '<p>This document has no readable text.</p>' });
        return;
      }
      const url = URL.createObjectURL(blob);
      setPreview({ name: item.name, kind: name.endsWith('.pdf') ? 'pdf' : 'image', url });
    } catch {
      message.error('Could not preview this file');
    }
  };

  const openContainingFolder = async (item: LibraryItem) => {
    const target = item.containingFolderId || item.parentId;
    if (target) await openFolder(target, true);
  };

  const downloadItem = async (item: LibraryItem) => {
    if (item.itemType === 'folder') {
      saveBlob(await fetchBlob(`v1/library/items/${item.id}/zip`), `${item.name}.zip`);
      return;
    }
    saveBlob(await fetchBlob(`v1/library/items/${item.id}/download`), item.name);
  };

  const downloadSelected = async () => {
    for (const item of selectedItems) await downloadItem(item);
  };

  const deleteSelected = async (ids: number[]) => {
    if (!ids.length) return;
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items/delete', 'POST', { ids });
    if (res?.code !== 1) {
      message.error(res?.message || 'Delete failed');
      return;
    }
    setSelected([]);
    await refreshCount();
    await refreshView();
  };

  const restoreSelected = async (ids: number[], dest?: number, conflictAction?: string) => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items/restore', 'POST', {
      ids,
      destinationId: dest,
      conflictAction,
    });
    if (res?.code !== 1) {
      if (String(res?.message || '').includes('already exists')) {
        Modal.confirm({
          title: 'Name already exists',
          content: 'Restore with a new name?',
          onOk: () => restoreSelected(ids, dest, 'rename'),
        });
        return;
      }
      if (String(res?.message || '').includes('Choose a folder')) {
        setDestination({ mode: 'restore', ids });
        return;
      }
      message.error(res?.message || 'Restore failed');
      return;
    }
    await refreshCount();
    await loadDeleted();
  };

  const runPermanentDelete = async (ids: number[]) => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items/permanent-delete', 'POST', {
      ids,
      confirm: true,
    });
    if (res?.code !== 1) message.error(res?.message || 'Permanent delete failed');
    setSelected([]);
    await refreshCount();
    await loadUsage();
    await loadDeleted();
  };

  const permanentDelete = (ids: number[]) => {
    Modal.confirm({
      title: 'Permanently delete?',
      content: 'This cannot be undone.',
      okText: 'Delete permanently',
      okButtonProps: { danger: true },
      onOk: async () => {
        await runPermanentDelete(ids);
      },
    });
  };

  const loadPicker = async (id: number) => {
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items', 'GET', {
      parentId: id,
      scope: 'active',
      sort: 'name',
      order: 'asc',
      limit: 200,
    });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not open that folder');
      return;
    }
    setPickerFolderId(id);
    setDestinationId(String(id));
    setPickerCrumb(res.data.breadcrumb || []);
    setPickerFolders((res.data.items || []).filter((item: LibraryItem) => item.itemType === 'folder'));
  };

  useEffect(() => {
    if (!destination || !rootId) return;
    void loadPicker(folderId || rootId);
    // Load the folder browser when a move, copy, or restore dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, rootId]);

  const applyDestination = async () => {
    if (!destination) return;
    const dest = Number(destinationId || pickerFolderId);
    if (!dest) {
      message.error('Choose a destination folder');
      return;
    }
    if (destination.mode === 'restore') {
      await restoreSelected(destination.ids, dest);
    } else {
      const res: any = await callAPIAsync(
        serviceType.COMMON,
        destination.mode === 'move' ? 'v1/library/items/move' : 'v1/library/items/copy',
        'POST',
        { ids: destination.ids, destinationId: dest },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not complete the action');
        return;
      }
      await refreshView();
    }
    setDestination(null);
    setDestinationId('');
  };

  const onDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    event.persist();
    const transfer = event.dataTransfer;
    const fileDrop = dropHasFiles(transfer);
    const snapshot = fileDrop ? snapshotDrop(transfer) : { entries: [], files: [] };
    const draggedIds = fileDrop ? [] : draggedLibraryIds(transfer);
    const targetId = Number((event.target as HTMLElement).closest('[data-folder-id]')?.getAttribute('data-folder-id'));
    setDragOver(false);
    if (fileDrop) {
      const parentId = folderIdRef.current || rootId;
      if (!parentId) {
        message.error('Library is still opening');
        return;
      }
      if (dropBusyRef.current) return;
      if (tabRef.current === 'deleted') {
        tabRef.current = 'active';
        setTab('active');
      }
      dropBusyRef.current = true;
      setDropBusy(true);
      resetUploadOutcome();
      dropProgressKeyRef.current = '';
      setDropProgress({ percent: 0, label: 'Reading dropped folder', detail: 'Please keep this page open.' });
      try {
        const dropped = await collectDropTree(snapshot, (files, folders) => {
          setDropProgress({
            percent: 0,
            label: folders ? 'Reading dropped folder' : 'Reading dropped files',
            detail: `${files} file${files === 1 ? '' : 's'}${folders ? ` · ${folders} folder${folders === 1 ? '' : 's'}` : ''} found`,
          });
        });
        if (!dropped.length) {
          notifyUploadProblem('No files or folders found in that drop');
          return;
        }
        const counts = countDropNodes(dropped);
        const folderName = dropHasFolder(dropped)
          ? (dropped.find((node) => node.kind === 'folder') as { kind: 'folder'; name: string }).name
          : '';
        setDropProgress({
          percent: 0,
          label: folderName ? `Uploading ${folderName}` : 'Uploading dropped files',
          detail: `${counts.files} file${counts.files === 1 ? '' : 's'}${counts.folders ? ` · ${counts.folders} folder${counts.folders === 1 ? '' : 's'}` : ''}`,
        });
        const placed = await placeDroppedNodes(parentId, dropped, {
          files: counts.files,
          folders: counts.folders,
          doneFiles: 0,
          doneFolders: 0,
          folderName,
        });
        if (placed) {
          setDropProgress({
            percent: 100,
            label: folderName ? `${folderName} uploaded` : 'Upload complete',
            detail: `${counts.files} file${counts.files === 1 ? '' : 's'}`,
          });
        }
        await openFolder(parentId, false);
        await loadUsage();
        if (placed) await new Promise((resolve) => window.setTimeout(resolve, 700));
        finishUploadNotice();
      } catch (error) {
        notifyUploadProblem((error as Error)?.message || 'Could not read the dropped folder');
        finishUploadNotice();
      } finally {
        dropBusyRef.current = false;
        setDropBusy(false);
        dropProgressKeyRef.current = '';
        setDropProgress({ percent: 0, label: '', detail: '' });
      }
      return;
    }
    const ids = draggedIds.length ? draggedIds : selected;
    if (targetId && ids.length && !ids.includes(targetId)) {
      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items/move', 'POST', {
        ids,
        destinationId: targetId,
      });
      if (res?.code !== 1) message.error(res?.message || 'Move failed');
      else if (folderIdRef.current) await openFolder(folderIdRef.current, false);
    }
  };

  const startLibraryDrag = (event: React.DragEvent, item: LibraryItem) => {
    if (tab !== 'active') {
      event.preventDefault();
      return;
    }
    const ids = selected.includes(item.id) ? selected : [item.id];
    if (!selected.includes(item.id)) setSelected(ids);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-s360-library', ids.join(','));
    event.dataTransfer.setData('text/plain', ids.join(','));
  };

  const menuActions = (item: LibraryItem): MenuAction[] => {
    if (tab === 'deleted') {
      return [
        { label: 'Restore', run: () => restoreSelected([item.id]) },
        { label: 'Restore to folder', run: () => setDestination({ mode: 'restore', ids: [item.id] }) },
        { label: 'Delete permanently', run: () => permanentDelete([item.id]), separatorBefore: true },
      ];
    }
    return [
      { label: item.itemType === 'folder' ? 'Open' : 'View', run: () => openItem(item) },
      ...(canPreview(item) ? [{ label: 'Preview', run: () => previewItem(item) }] : []),
      ...(searching ? [{ label: 'Open containing folder', run: () => openContainingFolder(item) }] : []),
      { label: 'Download', run: () => downloadItem(item), separatorBefore: true },
      { label: 'Rename', run: () => { setRenameItem(item); setRenameValue(item.name); } },
      { label: 'Move', run: () => setDestination({ mode: 'move', ids: selected.includes(item.id) ? selected : [item.id] }) },
      { label: 'Copy', run: () => setDestination({ mode: 'copy', ids: selected.includes(item.id) ? selected : [item.id] }) },
      ...(item.itemType === 'file' ? [{
        label: 'Versions',
        run: async () => {
          const res: any = await callAPIAsync(serviceType.COMMON, `v1/library/items/${item.id}/versions`, 'GET');
          setVersions(res?.data || []);
        },
      }] : []),
      { label: 'Delete', run: () => deleteSelected(selected.includes(item.id) ? selected : [item.id]), separatorBefore: true },
      {
        label: 'Activity',
        run: async () => {
          const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/activity', 'GET', { itemId: item.id });
          setActivity(res?.data || []);
        },
      },
    ];
  };

  return (
    <Layout>
      <div className="s360-library" onClick={() => setMenu(null)}>
        <div className="s360-library-card">
          <div className="s360-library-head">
            <div className="s360-library-heading">
              <div className="s360-library-mark"><FolderOutlined /></div>
              <div>
                <h1>Library</h1>
                <p>Manage company folders and documents</p>
              </div>
            </div>
            <a className="s360-library-settings-link" href="/library-storage">
              <SettingOutlined />
              Library & Storage
            </a>
          </div>

          <div className="s360-library-toolbar">
            <div className="s360-library-actions">
              <Button type="primary" icon={<PlusOutlined />} onClick={createFolder} disabled={tab === 'deleted'}>New folder</Button>
              <Button icon={<UploadOutlined />} onClick={() => setUploadOpen(true)} disabled={tab === 'deleted'}>Upload</Button>
              {selectedItems.length && tab === 'active' ? (
                <>
                  <Button icon={<DownloadOutlined />} onClick={() => void downloadSelected()}>Download</Button>
                  <Button icon={<ExportOutlined />} onClick={() => setDestination({ mode: 'move', ids: selectedItems.map((item) => item.id) })}>Move</Button>
                  <Button icon={<CopyOutlined />} onClick={() => setDestination({ mode: 'copy', ids: selectedItems.map((item) => item.id) })}>Copy</Button>
                  <Popconfirm
                    title={`Move ${selectedItems.length} selected item${selectedItems.length === 1 ? '' : 's'} to Deleted?`}
                    okText="Move to Deleted"
                    cancelText="Cancel"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => deleteSelected(selectedItems.map((item) => item.id))}
                  >
                    <Button danger icon={<DeleteOutlined />}>Delete</Button>
                  </Popconfirm>
                </>
              ) : null}
              {selectedItems.length && tab === 'deleted' ? (
                <>
                  <Button onClick={() => void restoreSelected(selectedItems.map((item) => item.id))}>Restore</Button>
                  <Button onClick={() => setDestination({ mode: 'restore', ids: selectedItems.map((item) => item.id) })}>Restore to folder</Button>
                  <Popconfirm
                    title={`Permanently delete ${selectedItems.length} selected item${selectedItems.length === 1 ? '' : 's'}?`}
                    okText="Delete permanently"
                    cancelText="Cancel"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => void runPermanentDelete(selectedItems.map((item) => item.id))}
                  >
                    <Button danger icon={<DeleteOutlined />}>Delete</Button>
                  </Popconfirm>
                </>
              ) : null}
              <input
                ref={fileInput}
                id="library-upload"
                name="files"
                type="file"
                multiple
                hidden
                onChange={(event) => {
                  if (event.target.files) void uploadFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>
            <div className="s360-library-view">
              <Button
                className={view === 'list' ? 'is-active' : ''}
                icon={<UnorderedListOutlined />}
                aria-label="List view"
                title="List"
                onClick={() => setView('list')}
              >
                List
              </Button>
              <Button
                className={view === 'grid' ? 'is-active' : ''}
                icon={<AppstoreOutlined />}
                aria-label="Grid view"
                title="Grid"
                onClick={() => setView('grid')}
              >
                Grid
              </Button>
            </div>
          </div>

          <div className="s360-library-tabs">
            <button className={tab === 'active' ? 'is-active' : ''} onClick={() => { tabRef.current = 'active'; setTab('active'); if (folderId) void openFolder(folderId, false); void loadUsage(); }}>Active</button>
            <button className={tab === 'deleted' ? 'is-active' : ''} onClick={() => { tabRef.current = 'deleted'; setTab('deleted'); setItems([]); setSelected([]); setSearching(false); setBreadcrumb([{ id: rootId || 0, name: 'Deleted' }]); void loadDeleted(); void refreshCount(); void loadUsage(); }}><DeleteOutlined /> Deleted ({deletedCount})</button>
          </div>

          <div className="s360-library-nav">
            <button
              type="button"
              className="s360-library-nav-btn"
              aria-label="Back"
              title="Back"
              disabled={historyIndex <= 0}
              onClick={() => {
                const next = historyIndex - 1;
                setHistoryIndex(next);
                void openFolder(history[next], false);
              }}
            >
              <ArrowLeftOutlined />
            </button>
            <button
              type="button"
              className="s360-library-nav-btn"
              aria-label="Forward"
              title="Forward"
              disabled={historyIndex < 0 || historyIndex >= history.length - 1}
              onClick={() => {
                const next = historyIndex + 1;
                setHistoryIndex(next);
                void openFolder(history[next], false);
              }}
            >
              <ArrowRightOutlined />
            </button>
            <button
              type="button"
              className="s360-library-nav-btn"
              aria-label="Up one level"
              title="Up one level"
              disabled={!upFolderId}
              onClick={() => { if (upFolderId) void openFolder(upFolderId, true); }}
            >
              <ArrowUpOutlined />
            </button>
            <button
              type="button"
              className="s360-library-nav-btn"
              aria-label="Refresh"
              title="Refresh"
              onClick={() => void refreshLibrary()}
            >
              <ReloadOutlined />
            </button>
            <div className="s360-library-address">
              <FolderFilled className="s360-library-folder" />
              <div className="s360-library-crumb">
                {breadcrumb.map((crumb, index) => (
                  <React.Fragment key={`${crumb.id}-${index}`}>
                    {index > 0 ? <span className="s360-library-crumb-sep">›</span> : null}
                    <button
                      type="button"
                      className={index === breadcrumb.length - 1 ? 'is-current' : ''}
                      data-folder-id={tab === 'active' ? crumb.id : undefined}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                      onClick={() => tab === 'active' && openFolder(crumb.id, true)}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          <div className="s360-library-searchrow">
            <Input
              value={query}
              allowClear
              prefix={<SearchOutlined />}
              placeholder={tab === 'deleted' ? 'Search Deleted names and file contents...' : 'Search names and file contents...'}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                if (!next) void clearSearch();
              }}
              onPressEnter={() => void runSearch()}
            />
            {tab === 'active' ? (
              <select value={searchScope} onChange={(event) => setSearchScope(event.target.value as 'folder' | 'library')}>
                <option value="library">Entire Library</option>
                <option value="folder">Current Folder</option>
              </select>
            ) : null}
            <Button type="primary" onClick={() => void runSearch()}>Search</Button>
            {query || searching ? <Button onClick={() => void clearSearch()}>Clear</Button> : null}
          </div>

          {searching ? (
            <div className="s360-library-summary">
              <span>{searchTotal} search result{searchTotal === 1 ? '' : 's'}</span>
              <span>File names and contents</span>
            </div>
          ) : null}

          <div
            className={`s360-library-drop${dragOver ? ' is-over' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = dropHasFiles(event.dataTransfer) ? 'copy' : 'move';
              if (!dropBusyRef.current) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => void onDrop(event)}
          >
            {view === 'list' ? (
              <div className="s360-library-table-wrap">
              <table className="s360-library-table">
                <thead>
                  <tr>
                    <th className="s360-library-check">
                      <Checkbox
                        checked={allSelected}
                        indeterminate={selected.length > 0 && !allSelected}
                        disabled={!items.length}
                        onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])}
                        aria-label="Select all"
                      />
                    </th>
                    <th className={`s360-library-sort${sort === 'name' && (!searching || columnSort) ? ' is-active' : ''}`} aria-sort={!searching || columnSort ? (sort === 'name' ? (order === 'asc' ? 'ascending' : 'descending') : 'none') : 'none'} onClick={() => chooseSort('name')}>Name{sortMark('name')}</th>
                    <th className={`s360-library-sort${sort === 'type' && (!searching || columnSort) ? ' is-active' : ''}`} aria-sort={!searching || columnSort ? (sort === 'type' ? (order === 'asc' ? 'ascending' : 'descending') : 'none') : 'none'} onClick={() => chooseSort('type')}>Type{sortMark('type')}</th>
                    <th className={`s360-library-sort${sort === 'size' && (!searching || columnSort) ? ' is-active' : ''}`} aria-sort={!searching || columnSort ? (sort === 'size' ? (order === 'asc' ? 'ascending' : 'descending') : 'none') : 'none'} onClick={() => chooseSort('size')}>Size{sortMark('size')}</th>
                    <th className={`s360-library-sort${sort === 'modified' && (!searching || columnSort) ? ' is-active' : ''}`} aria-sort={!searching || columnSort ? (sort === 'modified' ? (order === 'asc' ? 'ascending' : 'descending') : 'none') : 'none'} onClick={() => chooseSort('modified')}>Modified{sortMark('modified')}</th>
                    <th className="s360-library-actions-head"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className={selected.includes(item.id) ? 'is-selected' : ''}
                      data-folder-id={item.itemType === 'folder' ? item.id : undefined}
                      draggable={tab === 'active'}
                      onDragStart={(event) => startLibraryDrag(event, item)}
                      onDragOver={(event) => {
                        if (item.itemType !== 'folder' || tab !== 'active') return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onClick={(event) => toggleSelect(item, event)}
                      onDoubleClick={() => void openItem(item)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        if (!selected.includes(item.id)) setSelected([item.id]);
                        setMenu({
                          x: Math.min(event.clientX, window.innerWidth - 200),
                          y: Math.min(event.clientY, window.innerHeight - 260),
                          item,
                        });
                      }}
                    >
                      <td className="s360-library-check" onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={selected.includes(item.id)}
                          onChange={(event) => toggleChecked(item.id, event.target.checked)}
                          aria-label={`Select ${item.name}`}
                        />
                      </td>
                      <td>
                        {item.itemType === 'folder' && tab === 'active' ? (
                          <button
                            type="button"
                            className="s360-library-name is-folder"
                            onClick={(event) => {
                              event.stopPropagation();
                              void openFolder(item.id, true);
                            }}
                          >
                            {fileIcon(item)}
                            <Tooltip title={item.name}>
                              <span className="s360-library-filename is-folder">
                                {searching ? <Highlight text={item.name} query={query} /> : item.name}
                              </span>
                            </Tooltip>
                          </button>
                        ) : (
                          <div className="s360-library-name">
                            {fileIcon(item)}
                            <Tooltip title={item.name}>
                              <span className="s360-library-filename">
                                {searching ? <Highlight text={item.name} query={query} /> : item.name}
                              </span>
                            </Tooltip>
                          </div>
                        )}
                        {searching ? (
                          <button
                            type="button"
                            className="s360-library-path"
                            onClick={(event) => {
                              event.stopPropagation();
                              void openContainingFolder(item);
                            }}
                          >
                            {item.folderPath || 'Library'}
                          </button>
                        ) : null}
                        {searching && item.matchSnippet ? (
                          <div className="s360-library-snippet">
                            <Highlight text={cleanDisplaySnippet(item.matchSnippet, query)} query={query} />
                          </div>
                        ) : null}
                      </td>
                      <td>{fileTypeLabel(item)}</td>
                      <td>{formatItemSize(item)}</td>
                      <td>{formatDate(item.updatedAt)}</td>
                      <td className="s360-library-actions-cell">
                        {tab === 'active' && item.itemType === 'file' ? (
                          <button
                            className="s360-library-more"
                            type="button"
                            aria-label={`View ${item.name}`}
                            title="View"
                            onClick={(event) => {
                              event.stopPropagation();
                              void openItem(item);
                            }}
                          >
                            <EyeOutlined />
                          </button>
                        ) : null}
                        {searching && item.containingFolderId ? (
                          <button
                            className="s360-library-more"
                            type="button"
                            aria-label={`Open containing folder for ${item.name}`}
                            title="Open containing folder"
                            onClick={(event) => {
                              event.stopPropagation();
                              void openContainingFolder(item);
                            }}
                          >
                            <FolderOpenOutlined />
                          </button>
                        ) : null}
                        {item.itemType === 'file' ? (
                          <button
                            className="s360-library-more"
                            type="button"
                            aria-label={`Download ${item.name}`}
                            title="Download"
                            onClick={(event) => {
                              event.stopPropagation();
                              void downloadItem(item);
                            }}
                          >
                            <DownloadOutlined />
                          </button>
                        ) : null}
                        <button
                          className="s360-library-more"
                          type="button"
                          aria-label={`Actions for ${item.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected([item.id]);
                            setMenu({
                              x: Math.min(event.clientX, window.innerWidth - 200),
                              y: Math.min(event.clientY, window.innerHeight - 260),
                              item,
                            });
                          }}
                        >
                          <MoreOutlined />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            ) : (
              <div className="s360-library-grid">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`s360-library-tile${selected.includes(item.id) ? ' is-selected' : ''}`}
                    data-folder-id={item.itemType === 'folder' ? item.id : undefined}
                    draggable={tab === 'active'}
                    onDragStart={(event) => startLibraryDrag(event, item)}
                    onDragOver={(event) => {
                      if (item.itemType !== 'folder' || tab !== 'active') return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                    }}
                    onClick={(event) => {
                      if (item.itemType === 'folder' && tab === 'active') void openFolder(item.id, true);
                      else toggleSelect(item, event);
                    }}
                    onDoubleClick={() => void openItem(item)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      if (!selected.includes(item.id)) setSelected([item.id]);
                      setMenu({
                        x: Math.min(event.clientX, window.innerWidth - 200),
                        y: Math.min(event.clientY, window.innerHeight - 260),
                        item,
                      });
                    }}
                  >
                    <div className="s360-library-tile-check" onClick={(event) => event.stopPropagation()}>
                      <Checkbox
                        checked={selected.includes(item.id)}
                        onChange={(event) => toggleChecked(item.id, event.target.checked)}
                        aria-label={`Select ${item.name}`}
                      />
                    </div>
                    <div style={{ fontSize: 28 }}>{fileIcon(item)}</div>
                    <Tooltip title={item.name}>
                      <div className={`label${item.itemType === 'folder' ? ' is-folder' : ''}`}>{searching ? <Highlight text={item.name} query={query} /> : item.name}</div>
                    </Tooltip>
                    {searching ? (
                      <button
                        type="button"
                        className="s360-library-path"
                        onClick={(event) => {
                          event.stopPropagation();
                          void openContainingFolder(item);
                        }}
                      >
                        {item.folderPath || 'Library'}
                      </button>
                    ) : null}
                    {searching && item.matchSnippet ? (
                      <div className="s360-library-snippet"><Highlight text={cleanDisplaySnippet(item.matchSnippet, query)} query={query} /></div>
                    ) : null}
                    <div className="s360-library-tile-actions">
                      {tab === 'active' && item.itemType === 'file' ? (
                        <button
                          className="s360-library-more"
                          type="button"
                          aria-label={`View ${item.name}`}
                          title="View"
                          onClick={(event) => {
                            event.stopPropagation();
                            void openItem(item);
                          }}
                        >
                          <EyeOutlined />
                        </button>
                      ) : null}
                      {searching && item.containingFolderId ? (
                        <button
                          className="s360-library-more"
                          type="button"
                          aria-label={`Open containing folder for ${item.name}`}
                          title="Open containing folder"
                          onClick={(event) => {
                            event.stopPropagation();
                            void openContainingFolder(item);
                          }}
                        >
                          <FolderOpenOutlined />
                        </button>
                      ) : null}
                      {item.itemType === 'file' ? (
                        <button
                          className="s360-library-more"
                          type="button"
                          aria-label={`Download ${item.name}`}
                          title="Download"
                          onClick={(event) => {
                            event.stopPropagation();
                            void downloadItem(item);
                          }}
                        >
                          <DownloadOutlined />
                        </button>
                      ) : null}
                      <button
                        className="s360-library-more"
                        type="button"
                        aria-label={`Actions for ${item.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setMenu({
                            x: Math.min(event.clientX, window.innerWidth - 200),
                            y: Math.min(event.clientY, window.innerHeight - 260),
                            item,
                          });
                        }}
                      >
                        <MoreOutlined />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="s360-library-cards">
              {items.map((item) => (
                <article
                  key={`card-${item.id}`}
                  className={`s360-library-cardrow${selected.includes(item.id) ? ' is-selected' : ''}`}
                  data-folder-id={item.itemType === 'folder' ? item.id : undefined}
                  draggable={tab === 'active'}
                  onDragStart={(event) => startLibraryDrag(event, item)}
                  onDragOver={(event) => {
                    if (item.itemType !== 'folder' || tab !== 'active') return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                >
                  <Checkbox
                    checked={selected.includes(item.id)}
                    onChange={(event) => toggleChecked(item.id, event.target.checked)}
                    aria-label={`Select ${item.name}`}
                  />
                  <div className="s360-library-cardbody">
                    <button
                      type="button"
                      className="s360-library-name"
                      onClick={() => {
                        if (item.itemType === 'folder' && tab === 'active') void openFolder(item.id, true);
                        else void openItem(item);
                      }}
                    >
                      {fileIcon(item)}
                      <span className={`s360-library-filename${item.itemType === 'folder' ? ' is-folder' : ''}`}>
                        {searching ? <Highlight text={item.name} query={query} /> : item.name}
                      </span>
                    </button>
                    <div className="s360-library-cardmeta">
                      {fileTypeLabel(item)} · {formatItemSize(item)} · <span className="s360-library-stamp">{formatDate(item.updatedAt)}</span>
                    </div>
                    {searching ? (
                      <button type="button" className="s360-library-path" onClick={() => void openContainingFolder(item)}>
                        {item.folderPath || 'Library'}
                      </button>
                    ) : null}
                    {searching && item.matchSnippet ? (
                      <div className="s360-library-snippet"><Highlight text={cleanDisplaySnippet(item.matchSnippet, query)} query={query} /></div>
                    ) : null}
                  </div>
                  <button
                    className="s360-library-more"
                    type="button"
                    aria-label={`Actions for ${item.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      const rect = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
                      setMenu({ x: Math.min(rect.left, window.innerWidth - 200), y: rect.bottom + 4, item });
                    }}
                  >
                    <MoreOutlined />
                  </button>
                </article>
              ))}
            </div>
            {!items.length ? (
              <p style={{ padding: 16, color: '#5d7268' }}>
                {searching ? 'No files or folders match that search.' : tab === 'deleted' ? 'Deleted is empty.' : 'This folder is empty.'}
              </p>
            ) : null}
          </div>

          <div className="s360-library-foot">
            <span className="s360-library-item-count">
              {searching
                ? `${searchTotal} result${searchTotal === 1 ? '' : 's'}`
                : `${folderCount} folder${folderCount === 1 ? '' : 's'} · ${fileCount} file${fileCount === 1 ? '' : 's'} (${formatSize(currentBytes)})`}
              {selectedItems.length ? ` · ${selectedItems.length} selected` : ''}
            </span>
            <div className="s360-library-storage">
              <span className="s360-library-storage-label"><DatabaseOutlined /> Storage</span>
              <div className="s360-library-storage-track" aria-hidden="true">
                <div
                  className={`s360-library-storage-fill${storageLevel ? ` ${storageLevel}` : ''}`}
                  style={{ width: `${storagePercent == null ? 0 : Math.min(100, storagePercent)}%` }}
                />
              </div>
              <span className="s360-library-storage-value">
                {usedBytes == null || quotaBytes == null
                  ? '—'
                  : `${formatStorage(usedBytes)} of ${formatStorage(quotaBytes)} (${storagePercent == null ? '0.0' : storagePercent.toFixed(1)}%)`}
              </span>
            </div>
            <span className="s360-library-upload-limit">
              <InfoCircleOutlined />
              Max upload size: {maxFileMb} MB per file
            </span>
          </div>
        </div>

        {menu ? (
          <div className="s360-library-menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
            {menuActions(menu.item).map((action) => (
              <React.Fragment key={action.label}>
                {action.separatorBefore ? <div className="s360-library-menu-sep" /> : null}
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    void action.run();
                  }}
                >
                  {action.label}
                </button>
              </React.Fragment>
            ))}
          </div>
        ) : null}

        <Modal open={!!preview} title={preview?.name || 'Preview'} footer={null} width={860} onCancel={closePreview}>
          {preview?.kind === 'pdf' && preview.url ? <iframe className="s360-library-docx" title={preview.name} src={preview.url} /> : null}
          {preview?.kind === 'image' && preview.url ? <img className="s360-library-preview-image" alt={preview.name} src={preview.url} /> : null}
          {preview?.kind === 'docx' ? <div className="s360-library-preview-doc" dangerouslySetInnerHTML={{ __html: preview.html || '' }} /> : null}
        </Modal>

        <Modal
          open={!!uploadNotice}
          title={uploadStopped ? 'Upload stopped' : 'Some files were not uploaded'}
          onOk={() => setUploadNotice('')}
          onCancel={() => setUploadNotice('')}
          okText="OK"
          cancelButtonProps={{ style: { display: 'none' } }}
        >
          <p className="s360-library-upload-notice">{uploadNotice}</p>
          <p>{uploadStopped ? 'The rest of this upload was not saved.' : 'The other files were saved.'}</p>
        </Modal>

        <Modal
          open={dropBusy}
          title={dropProgress.label || 'Uploading'}
          footer={null}
          closable={false}
          maskClosable={false}
          keyboard={false}
          centered
          width={520}
          wrapClassName="s360-library-upload-modal"
          transitionName=""
          maskTransitionName=""
        >
          <div className="s360-library-progress">
            <Progress
              percent={dropProgress.percent}
              status={dropProgress.percent >= 100 ? 'success' : 'normal'}
              strokeColor="#146438"
            />
            <p title={dropProgress.detail || 'Please keep this page open until finished.'}>
              {dropProgress.detail || 'Please keep this page open until finished.'}
            </p>
          </div>
        </Modal>

        <Modal
          open={uploadOpen}
          title="Upload"
          onCancel={() => setUploadOpen(false)}
          footer={null}
        >
          <p>Maximum file size: {maxFileMb} MB</p>
          <p>{usage || 'Storage usage is loading.'}</p>
          <Button type="primary" icon={<UploadOutlined />} onClick={() => fileInput.current?.click()}>Choose files</Button>
        </Modal>

        <Modal open={!!renameItem} title="Rename" onCancel={() => setRenameItem(null)} onOk={async () => {
          if (!renameItem) return;
          const res: any = await callAPIAsync(serviceType.COMMON, `v1/library/items/${renameItem.id}`, 'PATCH', { name: renameValue });
          if (res?.code !== 1) {
            message.error(res?.message || 'Rename failed');
            return;
          }
          setRenameItem(null);
          await refreshView();
        }}>
          <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
        </Modal>

        <Modal open={!!destination} title={destination?.mode === 'restore' ? 'Restore to folder' : destination?.mode === 'copy' ? 'Copy to folder' : 'Move to folder'} onCancel={() => setDestination(null)} onOk={() => void applyDestination()} okText="Use this folder">
          <div className="s360-library-crumb">
            {pickerCrumb.map((crumb, index) => (
              <React.Fragment key={crumb.id}>
                {index > 0 ? <span>/</span> : null}
                <button type="button" onClick={() => void loadPicker(crumb.id)}>{crumb.name}</button>
              </React.Fragment>
            ))}
          </div>
          <p>Destination: {pickerCrumb.map((crumb) => crumb.name).join(' / ') || 'Library'}</p>
          {pickerFolders.map((folder) => (
            <Button key={folder.id} style={{ display: 'block', marginBottom: 6 }} onClick={() => void loadPicker(folder.id)}>
              {folder.name}
            </Button>
          ))}
          {!pickerFolders.length ? <p>No folders inside this folder.</p> : null}
        </Modal>

        <Modal open={!!versions} title="Version history" footer={null} onCancel={() => setVersions(null)}>
          {(versions || []).map((row) => (
            <div key={row.id} style={{ marginBottom: 8 }}>
              Version {row.version_no} · {formatSize(Number(row.size_bytes))} · {formatDate(row.created_at)}
            </div>
          ))}
          {!versions?.length ? <p>No versions yet.</p> : null}
        </Modal>

        <Modal open={!!activity} title="Activity" footer={null} onCancel={() => setActivity(null)}>
          {(activity || []).map((row) => (
            <div key={row.id} style={{ marginBottom: 8 }}>
              {row.action} · user {row.user_id} · {formatDate(row.created_at)}
            </div>
          ))}
          {!activity?.length ? <p>No activity yet.</p> : null}
        </Modal>
      </div>
    </Layout>
  );
};

export default LibraryPage;
