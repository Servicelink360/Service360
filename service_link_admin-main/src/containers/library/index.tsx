import Layout from '@app/components/layout/Layout';
import urlConfig from '@app/config/site.config';
import { callAPIAsync, callAPIUploadAsync } from '@app/library/helpers/api';
import { formatAuDateTime } from '@app/library/helpers/australianDatetime';
import serviceType from '@app/constants/serviceType';
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  DeleteOutlined,
  DownloadOutlined,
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
  MoreOutlined,
  SearchOutlined,
  UnorderedListOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Button, Checkbox, Input, Modal, Popconfirm, Progress, Tooltip, message } from 'antd';
import axios from 'axios';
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

const isMobile = () => typeof window !== 'undefined' && window.innerWidth < 768;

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

async function collectDropTree(transfer: DataTransfer, onFound?: (files: number, folders: number) => void): Promise<DropNode[]> {
  const entries = Array.from(transfer.items || [])
    .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
    .filter(Boolean);
  if (!entries.length) {
    const files = Array.from(transfer.files || []).map((file) => ({ kind: 'file' as const, file }));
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

function formatSize(bytes?: number | null) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  if (name.endsWith('.pdf')) return <FilePdfOutlined style={{ color: '#c0392b' }} />;
  if (name.endsWith('.doc') || name.endsWith('.docx') || name.endsWith('.odt') || name.endsWith('.rtf')) {
    return <FileWordOutlined style={{ color: '#2b579a' }} />;
  }
  if (name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv') || name.endsWith('.ods')) {
    return <FileExcelOutlined style={{ color: '#217346' }} />;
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
  const [searchScope, setSearchScope] = useState<'folder' | 'library'>('library');
  const [searching, setSearching] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; item: LibraryItem } | null>(null);
  const [usage, setUsage] = useState('');
  const [maxFileMb, setMaxFileMb] = useState(25);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dropBusy, setDropBusy] = useState(false);
  const [dropProgress, setDropProgress] = useState({ percent: 0, label: '', detail: '' });
  const [renameItem, setRenameItem] = useState<LibraryItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [destination, setDestination] = useState<{ mode: 'move' | 'copy' | 'restore'; ids: number[] } | null>(null);
  const [destinationId, setDestinationId] = useState('');
  const [pickerFolderId, setPickerFolderId] = useState<number | null>(null);
  const [pickerFolders, setPickerFolders] = useState<LibraryItem[]>([]);
  const [pickerCrumb, setPickerCrumb] = useState<Array<{ id: number; name: string }>>([]);
  const [activity, setActivity] = useState<any[] | null>(null);
  const [versions, setVersions] = useState<any[] | null>(null);

  const selectedItems = useMemo(() => items.filter((item) => selected.includes(item.id)), [items, selected]);
  const allSelected = items.length > 0 && items.every((item) => selected.includes(item.id));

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
      setUsage(`${formatSize(res.data.usedBytes)} used · ${res.data.files} files · limit ${res.data.maxFileMb} MB`);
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
    const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/search', 'GET', {
      q: query.trim(),
      scope: tab === 'deleted' ? 'deleted' : 'active',
      parentId: tab === 'active' && searchScope === 'folder' ? folderId : undefined,
      limit: 50,
      ...(columnSort ? { sort, order } : {}),
    });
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

  const uploadFilesTo = async (
    parentId: number,
    fileList: File[],
    onFileProgress?: (info: { fileName: string; fileIndex: number; fileCount: number; filePercent: number }) => void,
  ) => {
    const ready: File[] = [];
    const maxBytes = maxFileMb * 1024 * 1024;
    for (const file of fileList) {
      try {
        const readyFile = await materializeFile(file);
        if (readyFile.size > maxBytes) {
          message.error(`${file.name} is larger than ${maxFileMb} MB`);
          return false;
        }
        ready.push(readyFile);
      } catch {
        message.error(`Could not read ${file.name}`);
        return false;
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
        fileCount: ready.length,
        filePercent: 0,
      });
      const res: any = await callAPIUploadAsync(serviceType.COMMON, 'v1/library/files', 'POST', form, onFileProgress ? {
        uploadFileSize: batchBytes,
        onUploadProgress: (filePercent: number) => {
          onFileProgress({
            fileName: batch[0]?.name || '',
            fileIndex: index,
            fileCount: ready.length,
            filePercent,
          });
        },
      } : null);
      if (res?.code !== 1) {
        message.error(res?.message || 'Upload failed');
        return false;
      }
      if (res.data?.errors?.length) message.warning(res.data.errors[0].message);
      onFileProgress?.({
        fileName: batch[0]?.name || '',
        fileIndex: index + batch.length,
        fileCount: ready.length,
        filePercent: 100,
      });
    }
    return true;
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (!files.length || !folderId || tab === 'deleted') return;
    const ok = await uploadFilesTo(folderId, files);
    if (!ok) return;
    setUploadOpen(false);
    await openFolder(folderId, false);
    await loadUsage();
  };

  const placeDroppedNodes = async (
    parentId: number,
    nodes: DropNode[],
    tracker?: { files: number; folders: number; doneFiles: number; doneFolders: number; folderName: string },
  ): Promise<boolean> => {
    const report = (detail: string, filePartial = 0) => {
      if (!tracker) return;
      const total = tracker.files + tracker.folders;
      const done = tracker.doneFiles + tracker.doneFolders + filePartial;
      const percent = total ? Math.min(99, Math.round((done / total) * 100)) : 0;
      setDropProgress({
        percent,
        label: tracker.folderName ? `Uploading ${tracker.folderName}` : 'Uploading dropped items',
        detail,
      });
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
      } : undefined);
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
      if (created?.code !== 1 || !created?.data?.id) {
        message.error(created?.message || `Could not create ${node.name}`);
        return false;
      }
      if (tracker) tracker.doneFolders += 1;
      const placed = await placeDroppedNodes(Number(created.data.id), node.children, tracker);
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
    setDragOver(false);
    if (event.dataTransfer.types?.includes('Files')) {
      if (!folderId || tab === 'deleted' || dropBusy) return;
      setDropBusy(true);
      setDropProgress({ percent: 0, label: 'Reading dropped folder', detail: 'Please keep this page open.' });
      try {
        const dropped = await collectDropTree(event.dataTransfer, (files, folders) => {
          setDropProgress({
            percent: 0,
            label: folders ? 'Reading dropped folder' : 'Reading dropped files',
            detail: `${files} file${files === 1 ? '' : 's'}${folders ? ` · ${folders} folder${folders === 1 ? '' : 's'}` : ''} found`,
          });
        });
        if (!dropped.length) {
          message.error('No files or folders found in that drop');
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
        const placed = await placeDroppedNodes(folderId, dropped, {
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
        await openFolder(folderId, false);
        await loadUsage();
        if (placed) await new Promise((resolve) => window.setTimeout(resolve, 700));
      } finally {
        setDropBusy(false);
        setDropProgress({ percent: 0, label: '', detail: '' });
      }
      return;
    }
    const targetId = Number((event.target as HTMLElement).closest('[data-folder-id]')?.getAttribute('data-folder-id'));
    if (targetId && selected.length) {
      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/items/move', 'POST', {
        ids: selected,
        destinationId: targetId,
      });
      if (res?.code !== 1) message.error(res?.message || 'Move failed');
      else if (folderId) await openFolder(folderId, false);
    }
  };

  const menuActions = (item: LibraryItem) => {
    if (tab === 'deleted') {
      return [
        { label: 'Restore', run: () => restoreSelected([item.id]) },
        { label: 'Restore to folder', run: () => setDestination({ mode: 'restore', ids: [item.id] }) },
        { label: 'Delete permanently', run: () => permanentDelete([item.id]) },
      ];
    }
    return [
      { label: 'View', run: () => openItem(item) },
      ...(searching ? [{ label: 'Open containing folder', run: () => openContainingFolder(item) }] : []),
      { label: 'Download', run: () => downloadItem(item) },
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
      { label: 'Delete', run: () => deleteSelected(selected.includes(item.id) ? selected : [item.id]) },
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
            <div className="s360-library-mark"><FolderOutlined /></div>
            <div>
              <h1>Library</h1>
              <p>Manage company folders and documents</p>
            </div>
            <a className="s360-library-settings-link" href="/library-storage">Library & Storage</a>
          </div>

          <div className="s360-library-toolbar">
            <div className="s360-library-actions">
              <Button type="primary" onClick={createFolder} disabled={tab === 'deleted'}>+ New folder</Button>
              <Button icon={<UploadOutlined />} onClick={() => setUploadOpen(true)} disabled={tab === 'deleted'}>Upload</Button>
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
              <Button icon={<UnorderedListOutlined />} type={view === 'list' ? 'primary' : 'default'} onClick={() => setView('list')}>List</Button>
              <Button icon={<AppstoreOutlined />} type={view === 'grid' ? 'primary' : 'default'} onClick={() => setView('grid')}>Grid</Button>
            </div>
          </div>

          <div className="s360-library-tabs">
            <button className={tab === 'active' ? 'is-active' : ''} onClick={() => { setTab('active'); if (folderId) void openFolder(folderId, false); }}>Active</button>
            <button className={tab === 'deleted' ? 'is-active' : ''} onClick={() => { setTab('deleted'); void loadDeleted(); void refreshCount(); }}>Deleted ({deletedCount})</button>
            {tab === 'deleted' ? (
              <Button
                danger
                size="small"
                disabled={deletedCount === 0}
                onClick={() => {
                  if (deletedCount === 0) return;
                  Modal.confirm({
                    title: 'Empty Deleted?',
                    content: 'This permanently deletes every item in Deleted.',
                    okButtonProps: { danger: true },
                    onOk: async () => {
                      if (deletedCount === 0) return;
                      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/deleted/empty', 'POST', { confirm: true });
                      if (res?.code !== 1) message.error(res?.message || 'Could not empty Deleted');
                      await refreshCount();
                      await loadUsage();
                      await loadDeleted();
                    },
                  });
                }}
              >
                Empty Deleted
              </Button>
            ) : null}
          </div>

          <div className="s360-library-nav">
            <Button
              icon={<ArrowLeftOutlined />}
              disabled={historyIndex <= 0}
              onClick={() => {
                const next = historyIndex - 1;
                setHistoryIndex(next);
                void openFolder(history[next], false);
              }}
            />
            <Button
              icon={<ArrowRightOutlined />}
              disabled={historyIndex < 0 || historyIndex >= history.length - 1}
              onClick={() => {
                const next = historyIndex + 1;
                setHistoryIndex(next);
                void openFolder(history[next], false);
              }}
            />
            <div className="s360-library-crumb">
              {breadcrumb.map((crumb, index) => (
                <React.Fragment key={`${crumb.id}-${index}`}>
                  {index > 0 ? <span>/</span> : null}
                  <button type="button" onClick={() => tab === 'active' && openFolder(crumb.id, true)}>{crumb.name}</button>
                </React.Fragment>
              ))}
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
                <option value="folder">This folder</option>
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
            onDragOver={(event) => { event.preventDefault(); if (!dropBusy) setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => void onDrop(event)}
          >
            {view === 'list' ? (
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
                      onDragStart={(event) => {
                        if (!selected.includes(item.id)) setSelected([item.id]);
                        event.dataTransfer.setData('text/plain', String(item.id));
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
                        <div
                          className="s360-library-name"
                          onClick={(event) => {
                            if (isMobile() && item.itemType === 'folder' && tab === 'active') {
                              event.stopPropagation();
                              void openFolder(item.id, true);
                            }
                          }}
                        >
                          {fileIcon(item)}
                          <Tooltip title={item.name}>
                            <span className="s360-library-filename">
                              {searching ? <Highlight text={item.name} query={query} /> : item.name}
                            </span>
                          </Tooltip>
                        </div>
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
                      <td>{formatSize(item.sizeBytes)}</td>
                      <td>{formatDate(item.updatedAt)}</td>
                      <td className="s360-library-actions-cell">
                        {tab === 'active' ? (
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
            ) : (
              <div className="s360-library-grid">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`s360-library-tile${selected.includes(item.id) ? ' is-selected' : ''}`}
                    data-folder-id={item.itemType === 'folder' ? item.id : undefined}
                    onClick={(event) => {
                      if (isMobile() && item.itemType === 'folder' && tab === 'active') void openFolder(item.id, true);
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
                      <div className="label">{searching ? <Highlight text={item.name} query={query} /> : item.name}</div>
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
                      {tab === 'active' ? (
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
                      <span className="s360-library-filename">
                        {searching ? <Highlight text={item.name} query={query} /> : item.name}
                      </span>
                    </button>
                    <div className="s360-library-cardmeta">
                      {fileTypeLabel(item)} · {formatSize(item.sizeBytes)} · <span className="s360-library-stamp">{formatDate(item.updatedAt)}</span>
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
                {searching ? 'No files or folders match that search.' : 'This folder is empty.'}
              </p>
            ) : null}
          </div>

          {selectedItems.length ? (
            <div className="s360-library-bulk">
              <span>{selectedItems.length} selected</span>
              {tab === 'deleted' ? (
                <>
                  <Button
                    disabled={!selectedItems.length}
                    onClick={() => void restoreSelected(selectedItems.map((item) => item.id))}
                  >
                    Restore selected{selectedItems.length ? ` (${selectedItems.length})` : ''}
                  </Button>
                  <Popconfirm
                    title={`Permanently delete ${selectedItems.length} selected item${selectedItems.length === 1 ? '' : 's'}?`}
                    okText="Delete permanently"
                    cancelText="Cancel"
                    okButtonProps={{ danger: true }}
                    disabled={!selectedItems.length}
                    onConfirm={() => void runPermanentDelete(selectedItems.map((item) => item.id))}
                  >
                    <Button danger icon={<DeleteOutlined />} disabled={!selectedItems.length}>
                      Delete permanently{selectedItems.length ? ` (${selectedItems.length})` : ''}
                    </Button>
                  </Popconfirm>
                </>
              ) : (
                <Popconfirm
                  title={`Move ${selectedItems.length} selected item${selectedItems.length === 1 ? '' : 's'} to Deleted?`}
                  okText="Move to Deleted"
                  cancelText="Cancel"
                  okButtonProps={{ danger: true }}
                  disabled={!selectedItems.length}
                  onConfirm={() => deleteSelected(selectedItems.map((item) => item.id))}
                >
                  <Button danger icon={<DeleteOutlined />} disabled={!selectedItems.length}>
                    Delete selected{selectedItems.length ? ` (${selectedItems.length})` : ''}
                  </Button>
                </Popconfirm>
              )}
            </div>
          ) : null}

          <div className="s360-library-foot">
            <span>{searching ? `${searchTotal} result${searchTotal === 1 ? '' : 's'}` : `${items.length} items`}{selectedItems.length ? ` · ${selectedItems.length} selected` : ''}</span>
            <span>{usage}</span>
          </div>
        </div>

        {menu ? (
          <div className="s360-library-menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
            {menuActions(menu.item).map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => {
                  setMenu(null);
                  void action.run();
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}

        <Modal
          open={dropBusy}
          title={dropProgress.label || 'Uploading'}
          footer={null}
          closable={false}
          maskClosable={false}
          keyboard={false}
        >
          <div className="s360-library-progress">
            <Progress
              percent={dropProgress.percent}
              status={dropProgress.percent >= 100 ? 'success' : 'active'}
              strokeColor="#146438"
            />
            <p>{dropProgress.detail || 'Please keep this page open until finished.'}</p>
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
