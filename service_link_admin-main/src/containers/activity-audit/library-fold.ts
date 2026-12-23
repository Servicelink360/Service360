export function isLibraryUpload(row: any) {
  const summary = String(row?.summary || '');
  const action = String(row?.action || '');
  return action === 'file_upload'
    || /uploaded a file to the library|uploaded a library item|file upload a library item/i.test(summary);
}

export function foldLibraryUploads(rows: any[]) {
  const folded: Array<{ key: string; kind: 'row' | 'library-uploads'; row?: any; items?: any[] }> = [];
  for (const row of rows || []) {
    if (!isLibraryUpload(row)) {
      folded.push({ key: `row-${row.id}`, kind: 'row', row });
      continue;
    }
    const last = folded[folded.length - 1];
    if (last?.kind === 'library-uploads' && last.items) {
      last.items.push(row);
      continue;
    }
    folded.push({ key: `library-${row.id}`, kind: 'library-uploads', items: [row] });
  }
  return folded;
}

export function libraryUploadLabel(items: any[]) {
  if (items.length === 1) return 'Uploaded a file to the Library';
  return `Uploaded ${items.length} files to the Library`;
}

export function libraryFoldHasMore(items: any[]) {
  if ((items || []).length > 1) return true;
  const row = items?.[0];
  return Boolean(row?.recordName || row?.record_name);
}
