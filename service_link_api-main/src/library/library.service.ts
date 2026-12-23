import { ForbiddenException, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { DataSource, EntityManager } from 'typeorm';
import { getPrivateRoot, getPublicRoot } from '../paths';
import { UserTasksService } from '../user-tasks/user-tasks.service';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IErrorData } from '../interfaces/IErrorData';
import { IUserInfo } from '../interfaces/IUserInfo';
import { OrganisationContextService } from '../organisations/organisation-context.service';
import { validateLibraryFile } from './library-file-validation';
import { LibraryStorageService } from './library-storage.service';
import { ActivityAuditService } from '../activity-audit/activity-audit.service';
import { contentSnippet, extractLibraryText, queryTokens } from './library-text-extract';
import {
  LIBRARY_RETENTION_OPTIONS,
  LIBRARY_TYPE_GROUP_IDS,
  LibraryOrgSettings,
  LibraryRetention,
  LibraryTypeGroup,
  compareLibraryItems,
  defaultLibrarySettings,
  extensionsForTypes,
  permittedFileSizeOptionsMb,
  platformMaxFileMb,
  retentionDays,
} from './library-settings';

const CONTENT_INDEX_VERSION = 4;
import { buildZip } from './library-zip';

type Actor = { userId: number; organisationId: number };
type ItemRow = {
  id: number;
  organisation_id: number;
  parent_id: number | null;
  name: string;
  item_type: 'folder' | 'file';
  mime_type: string | null;
  size_bytes: string | number | null;
  storage_key: string | null;
  created_by: number;
  updated_by: number;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  deleted_by: number | null;
  original_parent_id: number | null;
  deletion_batch_id: string | null;
  content_text?: string | null;
};

function likePattern(value: string): string {
  return `%${value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
}

const SORTS: Record<string, string> = {
  name: 'LOWER(name)',
  type: 'item_type',
  size: 'size_bytes',
  modified: 'updated_at',
};

@Injectable()
export class LibraryService {
  private readonly uploadHits = new Map<number, number[]>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly organisations: OrganisationContextService,
    private readonly storage: LibraryStorageService,
    private readonly activityAudit: ActivityAuditService,
    private readonly userTasks: UserTasksService,
  ) {}

  async root(user: IUserInfo): Promise<IErrorData> {
    const actor = await this.actor(user);
    const root = await this.ensureRoot(actor);
    return { ...errorCode.SUCCESS, data: await this.present(actor, root) };
  }

  async list(user: IUserInfo, query: Record<string, string>): Promise<IErrorData> {
    const actor = await this.actor(user);
    const root = await this.ensureRoot(actor);
    const scope = query.scope === 'deleted' ? 'deleted' : 'active';
    const parentId = query.parentId ? Number(query.parentId) : root.id;
    const sort = SORTS[query.sort] ? query.sort : 'name';
    const order = String(query.order || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 100));
    const offset = (page - 1) * limit;

    if (scope === 'active') {
      const parent = await this.getItem(actor, parentId, false);
      if (!parent || parent.item_type !== 'folder') {
        return { ...errorCode.NOT_FOUND, message: 'Folder not found' };
      }
    }

    const where = scope === 'deleted'
      ? `organisation_id = $1 AND deleted_at IS NOT NULL AND (
           deletion_batch_id IS NULL OR id IN (
             SELECT MIN(i2.id) FROM library_items i2
             WHERE i2.organisation_id = $1 AND i2.deleted_at IS NOT NULL
             GROUP BY i2.deletion_batch_id
           )
         )`
      : `organisation_id = $1 AND parent_id = $2 AND deleted_at IS NULL`;
    const params = scope === 'deleted' ? [actor.organisationId] : [actor.organisationId, parentId];
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM library_items WHERE ${where}`,
      params,
    );
    const rows: ItemRow[] = await this.dataSource.query(
      `SELECT * FROM library_items
       WHERE ${where}`,
      params,
    );
    const items = [];
    for (const row of rows) items.push(await this.present(actor, row, scope === 'deleted'));
    items.sort((left, right) => compareLibraryItems(left, right, sort, order === 'DESC' ? 'desc' : 'asc'));
    const pageItems = items.slice(offset, offset + limit);
    const folder = scope === 'active' ? await this.present(actor, await this.getItem(actor, parentId, false)) : null;
    return {
      ...errorCode.SUCCESS,
      data: {
        folder,
        breadcrumb: scope === 'active' ? await this.breadcrumb(actor, parentId) : [{ id: root.id, name: 'Library' }],
        items: pageItems,
        page,
        limit,
        total: countRows[0]?.n || 0,
      },
    };
  }

  async getOne(user: IUserInfo, id: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    const item = await this.getItem(actor, id, null);
    if (!item) return { ...errorCode.NOT_FOUND, message: 'Item not found' };
    return { ...errorCode.SUCCESS, data: await this.present(actor, item, !!item.deleted_at) };
  }

  async createFolder(user: IUserInfo, body: { parentId?: number; name?: string }): Promise<IErrorData> {
    const actor = await this.actor(user);
    const root = await this.ensureRoot(actor);
    const parentId = body.parentId ? Number(body.parentId) : root.id;
    try {
      const created = await this.dataSource.transaction(async (manager) => {
        const parent = await this.lockItem(manager, actor, parentId, false);
        if (!parent || parent.item_type !== 'folder') throw new Error('Folder not found');
        const name = await this.nextFolderName(manager, actor, parentId, body.name);
        const rows = await manager.query(
          `INSERT INTO library_items
            (organisation_id, parent_id, name, item_type, created_by, updated_by)
           VALUES ($1, $2, $3, 'folder', $4, $4)
           RETURNING *`,
          [actor.organisationId, parentId, name, actor.userId],
        );
        await this.audit(manager, actor, rows[0].id, 'folder_create', { name, parentId });
        return rows[0];
      });
      return { ...errorCode.SUCCESS, data: await this.present(actor, created) };
    } catch (error) {
      return this.fail(error);
    }
  }

  async uploadFiles(
    user: IUserInfo,
    parentIdRaw: number,
    files: Array<{ originalname: string; mimetype: string; buffer: Buffer }>,
  ): Promise<IErrorData> {
    const actor = await this.actor(user);
    this.assertUploadRate(actor.userId);
    if (!files?.length) return { ...errorCode.VALIDATION_ERROR, message: 'Choose at least one file' };
    const root = await this.ensureRoot(actor);
    const parentId = parentIdRaw || root.id;
    const settings = await this.orgSettings(actor);
    const maxBytes = settings.maxFileMb * 1024 * 1024;
    const allowedExtensions = extensionsForTypes(settings.allowedTypes);
    const uploaded = [];
    const errors = [];

    for (const file of files) {
      try {
        if (!file?.buffer?.length) throw new Error('The file is empty');
        if (file.buffer.length > maxBytes) throw new Error(`Each file must be ${settings.maxFileMb} MB or smaller`);
        const checked = validateLibraryFile(file.originalname, file.mimetype, file.buffer, allowedExtensions);
        await this.assertQuota(actor, file.buffer.length);
        const displayName = this.safeName(file.originalname);
        const storageKey = `library/${actor.organisationId}/${randomUUID()}`;
        await this.storage.put(storageKey, file.buffer, checked.mimeType);
        try {
          const row = await this.dataSource.transaction(async (manager) => {
            const parent = await this.lockItem(manager, actor, parentId, false);
            if (!parent || parent.item_type !== 'folder') throw new Error('Folder not found');
            await this.assertNameFree(manager, actor, parentId, displayName);
            const inserted = await manager.query(
              `INSERT INTO library_items
                (organisation_id, parent_id, name, item_type, mime_type, size_bytes, storage_key, created_by, updated_by)
               VALUES ($1, $2, $3, 'file', $4, $5, $6, $7, $7)
               RETURNING *`,
              [actor.organisationId, parentId, displayName, checked.mimeType, file.buffer.length, storageKey, actor.userId],
            );
            await manager.query(
              `INSERT INTO library_file_versions
                (organisation_id, item_id, version_no, storage_key, mime_type, size_bytes, checksum_sha256, created_by)
               VALUES ($1, $2, 1, $3, $4, $5, $6, $7)`,
              [
                actor.organisationId,
                inserted[0].id,
                storageKey,
                checked.mimeType,
                file.buffer.length,
                this.storage.checksum(file.buffer),
                actor.userId,
              ],
            );
            await this.audit(manager, actor, inserted[0].id, 'file_upload', { name: displayName, parentId });
            return inserted[0];
          });
          await this.indexFile(Number(row.id), displayName, file.buffer);
          uploaded.push(await this.present(actor, row));
        } catch (error) {
          await this.storage.delete(storageKey).catch(() => undefined);
          throw error;
        }
      } catch (error) {
        errors.push({ name: file?.originalname || 'file', message: (error as Error).message });
        await this.activityAudit.recordSecurity({
          organisationId: actor.organisationId,
          userId: actor.userId,
          eventType: 'rejected_file_upload',
          severity: 'medium',
          summary: 'Library upload rejected',
          details: { name: file?.originalname || 'file', reason: (error as Error).message },
        }).catch(() => undefined);
      }
    }

    if (!uploaded.length) {
      const first = errors[0];
      const message = first?.name && first?.message
        ? `${first.name}: ${first.message}`
        : (first?.message || 'Upload failed');
      return { ...errorCode.VALIDATION_ERROR, message, data: { errors } };
    }
    return { ...errorCode.SUCCESS, data: { uploaded, errors } };
  }

  async copyFieldPhoto(user: IUserInfo, photoIdRaw: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    const photoId = Number(photoIdRaw);
    if (!Number.isInteger(photoId) || photoId < 1) {
      return { ...errorCode.VALIDATION_ERROR, message: 'Choose a photo' };
    }
    try {
      const rows = await this.dataSource.query(
        `SELECT id, file_url AS url, created_at AS "createdAt"
         FROM public.field_photos
         WHERE id = $1
         LIMIT 1`,
        [photoId],
      );
      const photo = rows?.[0];
      if (!photo?.url) return { ...errorCode.NOT_FOUND, message: 'Photo not found' };
      const buffer = await this.downloadRemoteFile(String(photo.url));
      const root = await this.ensureRoot(actor);
      const folderId = await this.ensureNamedFolder(user, root.id, 'Camera');
      const original = String(photo.url).split(/[?#]/)[0].split('/').pop() || `camera-${photoId}.jpg`;
      const ext = (original.split('.').pop() || 'jpg').toLowerCase();
      const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? (ext === 'jpeg' ? 'jpg' : ext) : 'jpg';
      const stamp = photo.createdAt ? new Date(photo.createdAt).toISOString().slice(0, 19).replace(/[:T]/g, '-') : String(photoId);
      const baseName = this.safeName(`Camera ${photoId} ${stamp}.${safeExt}`);
      const fileName = await this.nextAvailableFileName(actor, folderId, baseName);
      return this.uploadFiles(user, folderId, [{
        originalname: fileName,
        mimetype: safeExt === 'png' ? 'image/png' : safeExt === 'webp' ? 'image/webp' : 'image/jpeg',
        buffer,
      }]);
    } catch (error) {
      return this.fail(error);
    }
  }

  async copyUserTaskReport(user: IUserInfo, reportIdRaw: number, fileNameRaw?: string): Promise<IErrorData> {
    const actor = await this.actor(user);
    const reportId = Number(reportIdRaw);
    if (!Number.isInteger(reportId) || reportId < 1) {
      return { ...errorCode.VALIDATION_ERROR, message: 'Choose a report' };
    }
    try {
      const rows = await this.dataSource.query(
        `SELECT ut.id, ut.pdf_file AS "pdfFile", rt.category, rt.name AS "templateName"
         FROM user_tasks ut
         LEFT JOIN report_templates rt ON rt.id = ut.report_template_id
         WHERE ut.id = $1
         LIMIT 1`,
        [reportId],
      );
      const report = rows?.[0];
      if (!report?.id) return { ...errorCode.NOT_FOUND, message: 'Report not found' };

      const incident =
        String(report.category || '').trim().toUpperCase() === 'INCIDENT' ||
        /incident/i.test(String(report.templateName || ''));
      let buffer = incident ? null : await this.readReportPdfBuffer(String(report.pdfFile || ''));
      if (!buffer || buffer.slice(0, 5).toString('latin1') !== '%PDF-') {
        const generated = await this.userTasks.generatePdfFromDatabase(user, reportId);
        const raw = generated?.data?.buffer;
        buffer = raw ? (Buffer.isBuffer(raw) ? raw : Buffer.from(raw)) : null;
      }
      if (!buffer?.length || buffer.slice(0, 5).toString('latin1') !== '%PDF-') {
        return { ...errorCode.EXCEPTION, message: 'Could not read the report PDF' };
      }

      const requested = String(fileNameRaw || '').replace(/[\\/]/g, ' ').trim() || `Report ${reportId}.pdf`;
      const withExt = requested.toLowerCase().endsWith('.pdf') ? requested : `${requested}.pdf`;
      const root = await this.ensureRoot(actor);
      const folderId = await this.ensureNamedFolder(user, root.id, 'Reports');
      const fileName = await this.nextAvailableFileName(actor, folderId, this.safeName(withExt));
      const uploaded = await this.uploadFiles(user, folderId, [{
        originalname: fileName,
        mimetype: 'application/pdf',
        buffer,
      }]);
      if (uploaded?.code !== 1) return uploaded;
      return {
        ...errorCode.SUCCESS,
        data: {
          folderName: 'Reports',
          fileName,
          uploaded: uploaded.data?.uploaded || [],
        },
      };
    } catch (error) {
      return this.fail(error);
    }
  }

  async addVersion(
    user: IUserInfo,
    id: number,
    file: { originalname: string; mimetype: string; buffer: Buffer },
  ): Promise<IErrorData> {
    const actor = await this.actor(user);
    this.assertUploadRate(actor.userId);
    const settings = await this.orgSettings(actor);
    const maxBytes = settings.maxFileMb * 1024 * 1024;
    if (!file?.buffer?.length) return { ...errorCode.VALIDATION_ERROR, message: 'Choose a file' };
    if (file.buffer.length > maxBytes) {
      return { ...errorCode.VALIDATION_ERROR, message: `Each file must be ${settings.maxFileMb} MB or smaller` };
    }
    try {
      const checked = validateLibraryFile(
        file.originalname,
        file.mimetype,
        file.buffer,
        extensionsForTypes(settings.allowedTypes),
      );
      await this.assertQuota(actor, file.buffer.length);
      const storageKey = `library/${actor.organisationId}/${randomUUID()}`;
      await this.storage.put(storageKey, file.buffer, checked.mimeType);
      try {
        const row = await this.dataSource.transaction(async (manager) => {
          const item = await this.lockItem(manager, actor, id, false);
          if (!item || item.item_type !== 'file') throw new Error('File not found');
          const versionRows = await manager.query(
            `SELECT COALESCE(MAX(version_no), 0)::int AS n FROM library_file_versions WHERE item_id = $1`,
            [id],
          );
          const versionNo = Number(versionRows[0].n) + 1;
          await manager.query(
            `INSERT INTO library_file_versions
              (organisation_id, item_id, version_no, storage_key, mime_type, size_bytes, checksum_sha256, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              actor.organisationId,
              id,
              versionNo,
              storageKey,
              checked.mimeType,
              file.buffer.length,
              this.storage.checksum(file.buffer),
              actor.userId,
            ],
          );
          const updated = await manager.query(
            `UPDATE library_items
             SET mime_type = $1, size_bytes = $2, storage_key = $3, updated_by = $4, updated_at = NOW()
             WHERE id = $5 AND organisation_id = $6
             RETURNING *`,
            [checked.mimeType, file.buffer.length, storageKey, actor.userId, id, actor.organisationId],
          );
          await this.audit(manager, actor, id, 'file_upload', { versionNo });
          return updated[0];
        });
        await this.indexFile(id, row.name || file.originalname, file.buffer);
        return { ...errorCode.SUCCESS, data: await this.present(actor, row) };
      } catch (error) {
        await this.storage.delete(storageKey).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      return this.fail(error);
    }
  }

  async rename(user: IUserInfo, id: number, nameRaw: string): Promise<IErrorData> {
    const actor = await this.actor(user);
    try {
      const name = this.safeName(nameRaw);
      const row = await this.dataSource.transaction(async (manager) => {
        const item = await this.lockItem(manager, actor, id, false);
        if (!item) throw new Error('Item not found');
        const root = await this.ensureRoot(actor, manager);
        if (item.id === root.id) throw new Error('The Library folder cannot be renamed');
        await this.assertNameFree(manager, actor, item.parent_id, name, item.id);
        const updated = await manager.query(
          `UPDATE library_items SET name = $1, updated_by = $2, updated_at = NOW()
           WHERE id = $3 AND organisation_id = $4 RETURNING *`,
          [name, actor.userId, id, actor.organisationId],
        );
        await this.audit(manager, actor, id, 'rename', { from: item.name, to: name });
        return updated[0];
      });
      return { ...errorCode.SUCCESS, data: await this.present(actor, row) };
    } catch (error) {
      return this.fail(error);
    }
  }

  async move(user: IUserInfo, ids: number[], destinationId: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    try {
      await this.dataSource.transaction(async (manager) => {
        const destination = await this.lockItem(manager, actor, destinationId, false);
        if (!destination || destination.item_type !== 'folder') throw new Error('Destination folder not found');
        for (const id of ids) {
          const item = await this.lockItem(manager, actor, id, false);
          if (!item) throw new Error('Item not found');
          const root = await this.ensureRoot(actor, manager);
          if (item.id === root.id) throw new Error('The Library folder cannot be moved');
          if (item.item_type === 'folder' && (await this.isSelfOrDescendant(manager, actor, item.id, destinationId))) {
            throw new Error('A folder cannot be moved into itself or one of its folders');
          }
          await this.assertNameFree(manager, actor, destinationId, item.name, item.id);
          await manager.query(
            `UPDATE library_items SET parent_id = $1, updated_by = $2, updated_at = NOW()
             WHERE id = $3 AND organisation_id = $4`,
            [destinationId, actor.userId, id, actor.organisationId],
          );
          await this.audit(manager, actor, id, 'move', { from: item.parent_id, to: destinationId });
        }
      });
      return { ...errorCode.SUCCESS, data: { moved: ids.length } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async copy(user: IUserInfo, ids: number[], destinationId: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    await this.ensureContentColumn();
    try {
      const copied = [];
      await this.dataSource.transaction(async (manager) => {
        const destination = await this.lockItem(manager, actor, destinationId, false);
        if (!destination || destination.item_type !== 'folder') throw new Error('Destination folder not found');
        for (const id of ids) {
          const item = await this.lockItem(manager, actor, id, false);
          if (!item) throw new Error('Item not found');
          if (item.item_type === 'folder' && (await this.isSelfOrDescendant(manager, actor, item.id, destinationId))) {
            throw new Error('A folder cannot be copied into itself or one of its folders');
          }
          const created = await this.copyTree(manager, actor, item, destinationId);
          copied.push(created.id);
          await this.audit(manager, actor, created.id, 'copy', { sourceId: id, destinationId });
        }
      });
      return { ...errorCode.SUCCESS, data: { copied } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async softDelete(user: IUserInfo, ids: number[]): Promise<IErrorData> {
    const actor = await this.actor(user);
    try {
      await this.dataSource.transaction(async (manager) => {
        const root = await this.ensureRoot(actor, manager);
        for (const id of ids) {
          const item = await this.lockItem(manager, actor, id, false);
          if (!item) throw new Error('Item not found');
          if (item.id === root.id) throw new Error('The Library folder cannot be deleted');
          const batchId = randomUUID();
          const tree = await this.collectActiveTree(manager, actor, item.id);
          for (const node of tree) {
            await manager.query(
              `UPDATE library_items
               SET deleted_at = NOW(), deleted_by = $1, original_parent_id = parent_id,
                   deletion_batch_id = $2, updated_by = $1, updated_at = NOW()
               WHERE id = $3 AND organisation_id = $4 AND deleted_at IS NULL`,
              [actor.userId, batchId, node.id, actor.organisationId],
            );
          }
          await this.audit(manager, actor, id, 'delete', { batchId, count: tree.length });
        }
      });
      return { ...errorCode.SUCCESS, data: { deleted: ids.length } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async restore(
    user: IUserInfo,
    ids: number[],
    destinationId?: number,
    conflictAction?: string,
  ): Promise<IErrorData> {
    const actor = await this.actor(user);
    try {
      const restored = [];
      await this.dataSource.transaction(async (manager) => {
        const root = await this.ensureRoot(actor, manager);
        for (const id of ids) {
          const item = await this.lockItem(manager, actor, id, true);
          if (!item?.deleted_at) throw new Error('Deleted item not found');
          const targetParent = destinationId || item.original_parent_id || root.id;
          const parent = await this.lockItem(manager, actor, targetParent, false);
          if (!parent || parent.item_type !== 'folder') {
            throw new Error('Choose a folder to restore this item');
          }
          const batch = item.deletion_batch_id
            ? await manager.query(
                `SELECT * FROM library_items
                 WHERE organisation_id = $1 AND deletion_batch_id = $2 AND deleted_at IS NOT NULL
                 FOR UPDATE`,
                [actor.organisationId, item.deletion_batch_id],
              )
            : [item];
          const batchIds = new Set(batch.map((row: ItemRow) => Number(row.id)));
          for (const node of batch as ItemRow[]) {
            const nextParent = Number(node.id) === Number(item.id)
              ? targetParent
              : batchIds.has(Number(node.original_parent_id))
                ? node.original_parent_id
                : node.parent_id;
            let nextName = node.name;
            if (await this.nameTaken(manager, actor, nextParent, nextName, node.id)) {
              if (conflictAction !== 'rename') {
                throw new Error(`"${nextName}" already exists in the restore folder`);
              }
              nextName = await this.uniqueName(manager, actor, nextParent, nextName);
            }
            await manager.query(
              `UPDATE library_items
               SET parent_id = $1, name = $2, deleted_at = NULL, deleted_by = NULL,
                   original_parent_id = NULL, deletion_batch_id = NULL,
                   updated_by = $3, updated_at = NOW()
               WHERE id = $4 AND organisation_id = $5`,
              [nextParent, nextName, actor.userId, node.id, actor.organisationId],
            );
          }
          restored.push(item.id);
          await this.audit(manager, actor, item.id, 'restore', { destinationId: targetParent, batchId: item.deletion_batch_id });
        }
      });
      return { ...errorCode.SUCCESS, data: { restored } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async permanentDelete(user: IUserInfo, ids: number[], confirm: boolean): Promise<IErrorData> {
    if (!confirm) return { ...errorCode.VALIDATION_ERROR, message: 'Confirm permanent deletion' };
    const actor = await this.actor(user);
    try {
      const keys: string[] = [];
      await this.dataSource.transaction(async (manager) => {
        for (const id of ids) {
          const item = await this.lockItem(manager, actor, id, true);
          if (!item?.deleted_at) {
            const existing = await manager.query(
              `SELECT id FROM library_items WHERE id = $1 AND organisation_id = $2`,
              [id, actor.organisationId],
            );
            // A parent deleted earlier in this same request can already have removed this child.
            if (!existing[0]) continue;
            throw new Error('Deleted item not found');
          }
          const tree = await this.collectPermanentDeleteSet(manager, actor, item);
          for (const node of tree) {
            const versions = await manager.query(
              `SELECT storage_key FROM library_file_versions WHERE item_id = $1 AND organisation_id = $2`,
              [node.id, actor.organisationId],
            );
            for (const version of versions) keys.push(version.storage_key);
            if (node.storage_key) keys.push(node.storage_key);
            await manager.query(`DELETE FROM library_permissions WHERE item_id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
            await manager.query(`DELETE FROM library_file_versions WHERE item_id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
            await manager.query(`DELETE FROM library_items WHERE id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
          }
          await this.audit(manager, actor, id, 'permanent_delete', { count: tree.length });
        }
      });
      await this.releaseStorage(actor.organisationId, keys);
      return { ...errorCode.SUCCESS, data: { deleted: ids.length } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async emptyDeleted(user: IUserInfo, confirm: boolean): Promise<IErrorData> {
    if (!confirm) return { ...errorCode.VALIDATION_ERROR, message: 'Confirm empty Deleted' };
    const actor = await this.actor(user);
    const rows: ItemRow[] = await this.dataSource.query(
      `SELECT id FROM library_items
       WHERE organisation_id = $1 AND deleted_at IS NOT NULL AND (
         deletion_batch_id IS NULL OR id IN (
           SELECT MIN(i2.id) FROM library_items i2
           WHERE i2.organisation_id = $1 AND i2.deleted_at IS NOT NULL
           GROUP BY i2.deletion_batch_id
         )
       )`,
      [actor.organisationId],
    );
    if (!rows.length) {
      return { ...errorCode.VALIDATION_ERROR, message: 'Deleted is empty' };
    }
    const result = await this.permanentDelete(user, rows.map((row) => Number(row.id)), true);
    if (result.code === errorCode.SUCCESS.code) {
      await this.dataSource.query(
        `INSERT INTO library_activity (organisation_id, user_id, item_id, action, details)
         VALUES ($1, $2, NULL, 'empty_deleted', $3::jsonb)`,
        [actor.organisationId, actor.userId, JSON.stringify({ count: rows.length })],
      );
    }
    return result;
  }

  async deletedCount(user: IUserInfo): Promise<IErrorData> {
    const actor = await this.actor(user);
    const rows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM library_items
       WHERE organisation_id = $1 AND deleted_at IS NOT NULL AND (
         deletion_batch_id IS NULL OR id IN (
           SELECT MIN(i2.id) FROM library_items i2
           WHERE i2.organisation_id = $1 AND i2.deleted_at IS NOT NULL
           GROUP BY i2.deletion_batch_id
         )
       )`,
      [actor.organisationId],
    );
    return { ...errorCode.SUCCESS, data: rows[0]?.n || 0 };
  }

  async search(user: IUserInfo, query: Record<string, string>): Promise<IErrorData> {
    try {
      return await this.searchLibrary(user, query);
    } catch (error) {
      return this.fail(error);
    }
  }

  private async searchLibrary(user: IUserInfo, query: Record<string, string>): Promise<IErrorData> {
    const actor = await this.actor(user);
    const root = await this.ensureRoot(actor);
    const q = String(query.q || '').trim();
    if (!q) return { ...errorCode.VALIDATION_ERROR, message: 'Enter a search term' };
    await this.ensureContentColumn();
    await this.indexPending(actor);
    const scope = query.scope === 'deleted' ? 'deleted' : 'active';
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const offset = (page - 1) * limit;
    const tokens = queryTokens(q);
    if (!tokens.length) return { ...errorCode.VALIDATION_ERROR, message: 'Enter a search term' };
    const params: any[] = [actor.organisationId];
    const tokenClauses = tokens.map((token) => {
      params.push(`% ${token} %`);
      const index = params.length;
      return `((' ' || regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g') || ' ') LIKE $${index}
        OR (' ' || regexp_replace(lower(COALESCE(content_text, '')), '[^a-z0-9]+', ' ', 'g') || ' ') LIKE $${index})`;
    });
    let where = `organisation_id = $1 AND (${tokenClauses.join(' AND ')})`;
    where += scope === 'deleted' ? ' AND deleted_at IS NOT NULL' : ' AND deleted_at IS NULL';
    if (scope === 'active' && query.parentId) {
      const parentId = Number(query.parentId);
      const ids = await this.descendantIds(actor, parentId);
      params.push(ids);
      where += ` AND id = ANY($${params.length}::int[])`;
    }
    const countRows = await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM library_items WHERE ${where}`, params);
    const selectParams = [...params, `%${q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`];
    const phraseIndex = selectParams.length;
    const sort = SORTS[query.sort] ? query.sort : '';
    const order = String(query.order || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';
    const rows: ItemRow[] = await this.dataSource.query(
      `SELECT id, organisation_id, parent_id, name, item_type, mime_type, size_bytes, storage_key,
              created_by, updated_by, created_at, updated_at, deleted_at, deleted_by,
              original_parent_id, deletion_batch_id, content_text
       FROM library_items WHERE ${where}
       ORDER BY CASE WHEN name ILIKE $${phraseIndex} ESCAPE '\\' THEN 0 ELSE 1 END,
                CASE WHEN item_type = 'folder' THEN 0 ELSE 1 END,
                LOWER(name)`,
      selectParams,
    );
    const items = [];
    for (const row of rows) {
      const presented = await this.present(actor, row, scope === 'deleted');
      const normalizedName = ` ${row.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
      const nameHit = tokens.every((token) => normalizedName.includes(` ${token} `));
      const snippet = contentSnippet(row.content_text || '', q);
      items.push({
        ...presented,
        path: await this.pathLabel(actor, row),
        folderPath: await this.folderPathLabel(actor, row),
        containingFolderId: row.deleted_at ? row.original_parent_id : row.parent_id || root.id,
        matchIn: snippet && !nameHit ? 'content' : snippet ? 'both' : 'name',
        matchSnippet: snippet || undefined,
      });
    }
    if (sort) items.sort((left, right) => compareLibraryItems(left, right, sort, order));
    return { ...errorCode.SUCCESS, data: { items: items.slice(offset, offset + limit), page, limit, total: countRows[0]?.n || 0 } };
  }

  async versions(user: IUserInfo, id: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    const item = await this.getItem(actor, id, null);
    if (!item || item.item_type !== 'file') return { ...errorCode.NOT_FOUND, message: 'File not found' };
    const rows = await this.dataSource.query(
      `SELECT id, version_no, mime_type, size_bytes, created_by, created_at
       FROM library_file_versions
       WHERE item_id = $1 AND organisation_id = $2
       ORDER BY version_no DESC`,
      [id, actor.organisationId],
    );
    return { ...errorCode.SUCCESS, data: rows };
  }

  async activity(user: IUserInfo, itemId?: number): Promise<IErrorData> {
    const actor = await this.actor(user);
    const params: any[] = [actor.organisationId];
    let where = 'organisation_id = $1';
    if (itemId) {
      params.push(itemId);
      where += ' AND item_id = $2';
    }
    const rows = await this.dataSource.query(
      `SELECT id, user_id, item_id, action, details, created_at
       FROM library_activity WHERE ${where}
       ORDER BY created_at DESC LIMIT 200`,
      params,
    );
    return { ...errorCode.SUCCESS, data: rows };
  }

  async storageUsage(user: IUserInfo): Promise<IErrorData> {
    const actor = await this.actor(user);
    const rows = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(size_bytes) FILTER (WHERE item_type = 'file'), 0)::bigint AS used_bytes,
         COUNT(*) FILTER (WHERE item_type = 'file' AND deleted_at IS NULL)::int AS files,
         COUNT(*) FILTER (WHERE item_type = 'folder' AND deleted_at IS NULL)::int AS folders,
         COUNT(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted
       FROM library_items WHERE organisation_id = $1`,
      [actor.organisationId],
    );
    return {
      ...errorCode.SUCCESS,
      data: {
        usedBytes: Number(rows[0]?.used_bytes || 0),
        files: rows[0]?.files || 0,
        folders: rows[0]?.folders || 0,
        deleted: rows[0]?.deleted || 0,
        maxFileMb: (await this.orgSettings(actor)).maxFileMb,
        storageQuotaBytes: (await this.orgSettings(actor)).storageQuotaBytes,
      },
    };
  }

  async settings(user: IUserInfo): Promise<IErrorData> {
    const actor = await this.actor(user);
    return { ...errorCode.SUCCESS, data: await this.settingsPayload(actor) };
  }

  async updateSettings(
    user: IUserInfo,
    body: {
      maxFileMb?: number;
      storageQuotaBytes?: number;
      allowedTypes?: string[];
      deletedRetention?: string;
      reset?: boolean;
    },
  ): Promise<IErrorData> {
    const actor = await this.actor(user);
    try {
      const previous = await this.orgSettings(actor);
      const next = body?.reset ? defaultLibrarySettings() : this.normalizeSettings(body || {}, previous);
      if (body?.storageQuotaBytes != null && Number(body.storageQuotaBytes) !== previous.storageQuotaBytes && !body.reset) {
        throw new Error('The Library storage allowance is set by the platform');
      }
      await this.saveSettings(actor, next);
      await this.dataSource.query(
        `INSERT INTO library_settings_audit (organisation_id, user_id, previous_values, new_values)
         VALUES ($1, $2, $3::jsonb, $4::jsonb)`,
        [actor.organisationId, actor.userId, JSON.stringify(previous), JSON.stringify(next)],
      );
      return { ...errorCode.SUCCESS, data: await this.settingsPayload(actor) };
    } catch (error) {
      return this.fail(error);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async purgeExpiredDeletedItems() {
    const rows = await this.dataSource.query(
      `SELECT organisation_id, deleted_retention, updated_by
       FROM library_settings
       WHERE deleted_retention <> 'never'`,
    );
    for (const row of rows) {
      const days = retentionDays(row.deleted_retention);
      if (!days) continue;
      const actor = { userId: Number(row.updated_by) || 0, organisationId: Number(row.organisation_id) };
      const expired = await this.dataSource.query(
        `SELECT id FROM library_items
         WHERE organisation_id = $1 AND deleted_at IS NOT NULL AND deleted_at < NOW() - ($2 || ' days')::interval
           AND (
             deletion_batch_id IS NULL OR id IN (
               SELECT MIN(i2.id) FROM library_items i2
               WHERE i2.organisation_id = $1 AND i2.deleted_at IS NOT NULL
               GROUP BY i2.deletion_batch_id
             )
           )`,
        [actor.organisationId, String(days)],
      );
      if (!expired.length) continue;
      await this.purgeDeletedIds(actor, expired.map((item) => Number(item.id)));
    }
  }

  async readFile(user: IUserInfo, id: number, preview: boolean): Promise<{ buffer: Buffer; mimeType: string; name: string }> {
    const actor = await this.actor(user);
    const item = await this.getItem(actor, id, null);
    if (!item || item.item_type !== 'file' || !item.storage_key) throw new Error('File not found');
    if (preview) {
      const mime = String(item.mime_type || '');
      const docx = mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        || String(item.name || '').toLowerCase().endsWith('.docx');
      if (mime !== 'application/pdf' && !mime.startsWith('image/') && !docx) {
        throw new Error('Preview is available for PDF, image, and Word files');
      }
    }
    const buffer = await this.storage.get(item.storage_key);
    await this.dataSource.query(
      `INSERT INTO library_activity (organisation_id, user_id, item_id, action, details)
       VALUES ($1, $2, $3, 'file_download', $4::jsonb)`,
      [actor.organisationId, actor.userId, id, JSON.stringify({ preview })],
    );
    return { buffer, mimeType: item.mime_type || 'application/octet-stream', name: item.name };
  }

  async openInDesktop(user: IUserInfo, id: number): Promise<IErrorData> {
    const mode = String(process.env.MODE || '').trim().toUpperCase();
    if (process.platform !== 'win32' || mode !== 'DEV') {
      return { ...errorCode.VALIDATION_ERROR, message: 'View opens this file in its desktop app on this computer' };
    }
    try {
      const actor = await this.actor(user);
      const item = await this.getItem(actor, id, null);
      if (!item || item.item_type !== 'file' || !item.storage_key) {
        return { ...errorCode.NOT_FOUND, message: 'File not found' };
      }
      const name = this.safeName(item.name);
      const buffer = await this.storage.get(item.storage_key);
      const dir = join(getPrivateRoot(), 'library-open', randomUUID());
      await fs.mkdir(dir, { recursive: true });
      const fullPath = join(dir, name);
      await fs.writeFile(fullPath, buffer);
      await this.cleanupOpenedFiles();
      await this.dataSource.query(
        `INSERT INTO library_activity (organisation_id, user_id, item_id, action, details)
         VALUES ($1, $2, $3, 'file_open', $4::jsonb)`,
        [actor.organisationId, actor.userId, id, JSON.stringify({ name })],
      );
      await this.launchWindowsApp(fullPath);
      return { ...errorCode.SUCCESS, data: { opened: true, name } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async zipFolder(user: IUserInfo, id: number): Promise<{ buffer: Buffer; name: string }> {
    const actor = await this.actor(user);
    const folder = await this.getItem(actor, id, false);
    if (!folder || folder.item_type !== 'folder') throw new Error('Folder not found');
    const files: Array<{ name: string; data: Buffer }> = [];
    await this.collectZip(actor, folder.id, folder.name, files);
    const buffer = buildZip(files);
    await this.dataSource.query(
      `INSERT INTO library_activity (organisation_id, user_id, item_id, action, details)
       VALUES ($1, $2, $3, 'file_download', $4::jsonb)`,
      [actor.organisationId, actor.userId, id, JSON.stringify({ zip: true })],
    );
    return { buffer, name: `${folder.name}.zip` };
  }

  private async actor(user: IUserInfo): Promise<Actor> {
    if (Number(user?.type) !== userType.ADMIN) {
      throw new ForbiddenException('Admin only');
    }
    const organisationId = await this.organisations.requireOrganisationId(user);
    return { userId: Number(user.userId), organisationId };
  }

  private async ensureRoot(actor: Actor, manager?: EntityManager): Promise<ItemRow> {
    const db = manager || this.dataSource;
    const existing = await db.query(
      `SELECT * FROM library_items
       WHERE organisation_id = $1 AND parent_id IS NULL AND item_type = 'folder' AND deleted_at IS NULL
       LIMIT 1`,
      [actor.organisationId],
    );
    if (existing[0]) return existing[0];
    const created = await db.query(
      `INSERT INTO library_items (organisation_id, parent_id, name, item_type, created_by, updated_by)
       VALUES ($1, NULL, 'Library', 'folder', $2, $2)
       RETURNING *`,
      [actor.organisationId, actor.userId],
    );
    return created[0];
  }

  private async getItem(actor: Actor, id: number, deleted: boolean | null): Promise<ItemRow | null> {
    if (!Number.isFinite(id) || id <= 0) return null;
    const rows = await this.dataSource.query(
      `SELECT * FROM library_items WHERE id = $1 AND organisation_id = $2`,
      [id, actor.organisationId],
    );
    const row = rows[0] as ItemRow | undefined;
    if (!row) return null;
    if (deleted === true && !row.deleted_at) return null;
    if (deleted === false && row.deleted_at) return null;
    return row;
  }

  private async lockItem(manager: EntityManager, actor: Actor, id: number, deleted: boolean | null): Promise<ItemRow | null> {
    const rows = await manager.query(
      `SELECT * FROM library_items WHERE id = $1 AND organisation_id = $2 FOR UPDATE`,
      [id, actor.organisationId],
    );
    const row = rows[0] as ItemRow | undefined;
    if (!row) return null;
    if (deleted === true && !row.deleted_at) return null;
    if (deleted === false && row.deleted_at) return null;
    return row;
  }

  private contentColumnReady = false;

  private async ensureContentColumn(): Promise<void> {
    if (this.contentColumnReady) return;
    await this.dataSource.query(`ALTER TABLE library_items ADD COLUMN IF NOT EXISTS content_text TEXT NULL`);
    await this.dataSource.query(`ALTER TABLE library_items ADD COLUMN IF NOT EXISTS content_index_version INTEGER NOT NULL DEFAULT 0`);
    this.contentColumnReady = true;
  }

  private async indexFile(id: number, name: string, buffer: Buffer): Promise<void> {
    try {
      await this.ensureContentColumn();
      const text = extractLibraryText(name, buffer);
      await this.dataSource.query(
        `UPDATE library_items SET content_text = $1, content_index_version = $2 WHERE id = $3`,
        [text, CONTENT_INDEX_VERSION, id],
      );
    } catch {
      // Search backfill retries files that are still unindexed.
    }
  }

  private async indexPending(actor: Actor): Promise<void> {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      const pending: Array<{ id: number; name: string; storage_key: string }> = await this.dataSource.query(
        `SELECT id, name, storage_key
         FROM library_items
         WHERE organisation_id = $1
           AND item_type = 'file'
           AND storage_key IS NOT NULL
           AND (content_text IS NULL OR content_index_version < $2)
         ORDER BY id
         LIMIT 40`,
        [actor.organisationId, CONTENT_INDEX_VERSION],
      );
      if (!pending.length) return;
      for (const row of pending) {
        if (Date.now() >= deadline) return;
        try {
          const buffer = await this.storage.get(row.storage_key);
          await this.indexFile(Number(row.id), row.name, buffer);
        } catch {
          await this.dataSource.query(
            `UPDATE library_items SET content_text = '', content_index_version = $2 WHERE id = $1`,
            [row.id, CONTENT_INDEX_VERSION],
          );
        }
        const indexed = await this.dataSource.query(
          `SELECT content_text, content_index_version FROM library_items WHERE id = $1`,
          [row.id],
        );
        if (indexed[0]?.content_text == null || Number(indexed[0]?.content_index_version) < CONTENT_INDEX_VERSION) {
          await this.dataSource.query(
            `UPDATE library_items SET content_text = COALESCE(content_text, ''), content_index_version = $2 WHERE id = $1`,
            [row.id, CONTENT_INDEX_VERSION],
          );
        }
      }
    }
  }

  private async present(actor: Actor, row: ItemRow, includePath = false) {
    const sizeBytes = row.item_type === 'folder'
      ? await this.folderSizeBytes(actor, Number(row.id), !!row.deleted_at)
      : row.size_bytes == null ? null : Number(row.size_bytes);
    return {
      id: Number(row.id),
      parentId: row.parent_id == null ? null : Number(row.parent_id),
      name: row.name,
      itemType: row.item_type,
      mimeType: row.mime_type,
      sizeBytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      originalParentId: row.original_parent_id,
      path: includePath ? await this.pathLabel(actor, row) : undefined,
    };
  }

  private async folderSizeBytes(actor: Actor, folderId: number, deleted: boolean): Promise<number> {
    const rows = await this.dataSource.query(
      `WITH RECURSIVE tree AS (
         SELECT id, item_type, size_bytes, deleted_at
         FROM library_items
         WHERE organisation_id = $1 AND parent_id = $2
         UNION ALL
         SELECT child.id, child.item_type, child.size_bytes, child.deleted_at
         FROM library_items child
         INNER JOIN tree ON child.parent_id = tree.id
         WHERE child.organisation_id = $1
       )
       SELECT COALESCE(SUM(size_bytes), 0)::bigint AS n
       FROM tree
       WHERE item_type = 'file'
         AND (($3::boolean AND deleted_at IS NOT NULL) OR (NOT $3::boolean AND deleted_at IS NULL))`,
      [actor.organisationId, folderId, deleted],
    );
    return Number(rows[0]?.n || 0);
  }

  private async breadcrumb(actor: Actor, id: number) {
    const trail = [];
    let current = await this.getItem(actor, id, false);
    const guard = new Set<number>();
    while (current && !guard.has(current.id)) {
      guard.add(current.id);
      trail.unshift({ id: Number(current.id), name: current.name });
      current = current.parent_id ? await this.getItem(actor, current.parent_id, false) : null;
    }
    return trail;
  }

  private async pathLabel(actor: Actor, row: ItemRow): Promise<string> {
    const names = [row.name];
    let parentId = row.deleted_at ? row.original_parent_id : row.parent_id;
    const guard = new Set<number>([Number(row.id)]);
    while (parentId && !guard.has(parentId)) {
      guard.add(parentId);
      const parent = await this.getItem(actor, parentId, null);
      if (!parent) break;
      names.unshift(parent.name);
      parentId = parent.deleted_at ? parent.original_parent_id : parent.parent_id;
    }
    return names.join(' / ');
  }

  private async folderPathLabel(actor: Actor, row: ItemRow): Promise<string> {
    const full = await this.pathLabel(actor, row);
    const parts = full.split(' / ');
    parts.pop();
    return parts.join(' / ') || 'Library';
  }

  private safeName(raw: string): string {
    const name = String(raw || '').split(/[/\\]/).pop()?.trim() || '';
    if (!name || name === '.' || name === '..') throw new Error('Enter a valid name');
    if (name.length > 180) throw new Error('The name is too long');
    if (/[<>:"|?*\u0000-\u001f]/.test(name)) throw new Error('The name contains invalid characters');
    return name;
  }

  private async nextFolderName(manager: EntityManager, actor: Actor, parentId: number, requested?: string): Promise<string> {
    const base = requested?.trim() ? this.safeName(requested) : 'New folder';
    if (!(await this.nameTaken(manager, actor, parentId, base))) return base;
    if (requested?.trim()) throw new Error('A folder or file with this name already exists');
    for (let i = 2; i < 1000; i++) {
      const candidate = `${base} (${i})`;
      if (!(await this.nameTaken(manager, actor, parentId, candidate))) return candidate;
    }
    throw new Error('Could not create a folder name');
  }

  private async readReportPdfBuffer(pdfFile: string): Promise<Buffer | null> {
    const src = String(pdfFile || '').trim();
    if (!src) return null;
    const fileName = (src.split(/[?#]/)[0].split('/').pop() || '').trim();
    if (/^report_\d{10,}\.pdf$/i.test(fileName)) {
      try {
        const local = await fs.readFile(join(getPublicRoot(), 'pdf', fileName));
        if (local?.length) return local;
      } catch {
        /* stored remotely */
      }
    }
    if (!/^https?:\/\//i.test(src)) return null;
    try {
      const response = await fetch(src);
      if (!response.ok) return null;
      const buffer = Buffer.from(await response.arrayBuffer());
      return buffer.length ? buffer : null;
    } catch {
      return null;
    }
  }

  private async downloadRemoteFile(url: string): Promise<Buffer> {
    const src = String(url || '').trim();
    if (!/^https?:\/\//i.test(src)) throw new Error('Photo could not be read');
    const response = await fetch(src);
    if (!response.ok) throw new Error('Photo could not be read');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length) throw new Error('The file is empty');
    return buffer;
  }

  private async ensureNamedFolder(user: IUserInfo, parentId: number, name: string): Promise<number> {
    const actor = await this.actor(user);
    const existing = await this.dataSource.query(
      `SELECT id FROM library_items
       WHERE organisation_id = $1 AND parent_id = $2 AND item_type = 'folder'
         AND deleted_at IS NULL AND LOWER(name) = LOWER($3)
       LIMIT 1`,
      [actor.organisationId, parentId, name],
    );
    if (existing?.[0]?.id) return Number(existing[0].id);
    const created = await this.createFolder(user, { parentId, name });
    if (created?.code === 1 && created?.data?.id) return Number(created.data.id);
    const again = await this.dataSource.query(
      `SELECT id FROM library_items
       WHERE organisation_id = $1 AND parent_id = $2 AND item_type = 'folder'
         AND deleted_at IS NULL AND LOWER(name) = LOWER($3)
       LIMIT 1`,
      [actor.organisationId, parentId, name],
    );
    if (again?.[0]?.id) return Number(again[0].id);
    throw new Error(created?.message || `Could not create ${name} in Library`);
  }

  private async nextAvailableFileName(actor: Actor, parentId: number, fileName: string): Promise<string> {
    const taken = await this.dataSource.query(
      `SELECT LOWER(name) AS name FROM library_items
       WHERE organisation_id = $1 AND parent_id = $2 AND deleted_at IS NULL`,
      [actor.organisationId, parentId],
    );
    const names = new Set((taken || []).map((row: { name: string }) => String(row.name || '')));
    if (!names.has(fileName.toLowerCase())) return fileName;
    const dot = fileName.lastIndexOf('.');
    const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
    const ext = dot > 0 ? fileName.slice(dot) : '';
    for (let i = 2; i < 1000; i += 1) {
      const candidate = `${stem} (${i})${ext}`;
      if (!names.has(candidate.toLowerCase())) return candidate;
    }
    return `${stem} ${Date.now()}${ext}`;
  }

  private async uniqueName(manager: EntityManager, actor: Actor, parentId: number | null, base: string): Promise<string> {
    for (let i = 1; i < 1000; i++) {
      const candidate = i === 1 ? `${base} (restored)` : `${base} (restored ${i})`;
      if (!(await this.nameTaken(manager, actor, parentId, candidate))) return candidate;
    }
    throw new Error('Could not restore with a unique name');
  }

  private async assertNameFree(
    manager: EntityManager,
    actor: Actor,
    parentId: number | null,
    name: string,
    exceptId?: number,
  ): Promise<void> {
    if (await this.nameTaken(manager, actor, parentId, name, exceptId)) {
      throw new Error('A folder or file with this name already exists');
    }
  }

  private async nameTaken(
    manager: EntityManager,
    actor: Actor,
    parentId: number | null,
    name: string,
    exceptId?: number,
  ): Promise<boolean> {
    const rows = await manager.query(
      `SELECT id FROM library_items
       WHERE organisation_id = $1
         AND COALESCE(parent_id, 0) = COALESCE($2, 0)
         AND LOWER(name) = LOWER($3)
         AND deleted_at IS NULL
         AND ($4::int IS NULL OR id <> $4)
       LIMIT 1`,
      [actor.organisationId, parentId, name, exceptId ?? null],
    );
    return rows.length > 0;
  }

  private async isSelfOrDescendant(
    manager: EntityManager,
    actor: Actor,
    folderId: number,
    destinationId: number,
  ): Promise<boolean> {
    if (folderId === destinationId) return true;
    let current = destinationId;
    const guard = new Set<number>();
    while (current && !guard.has(current)) {
      guard.add(current);
      if (current === folderId) return true;
      const rows = await manager.query(
        `SELECT parent_id FROM library_items WHERE id = $1 AND organisation_id = $2`,
        [current, actor.organisationId],
      );
      current = rows[0]?.parent_id ? Number(rows[0].parent_id) : 0;
    }
    return false;
  }

  private async collectActiveTree(manager: EntityManager, actor: Actor, id: number): Promise<ItemRow[]> {
    const rows = await manager.query(
      `WITH RECURSIVE tree AS (
         SELECT * FROM library_items WHERE id = $1 AND organisation_id = $2 AND deleted_at IS NULL
         UNION ALL
         SELECT child.* FROM library_items child
         INNER JOIN tree ON child.parent_id = tree.id
         WHERE child.organisation_id = $2 AND child.deleted_at IS NULL
       )
       SELECT * FROM tree`,
      [id, actor.organisationId],
    );
    return rows;
  }

  private async collectPermanentDeleteSet(manager: EntityManager, actor: Actor, item: ItemRow): Promise<ItemRow[]> {
    const seed = await this.collectBatchOrTree(manager, actor, item);
    const byId = new Map<number, ItemRow>(seed.map((row) => [Number(row.id), row]));
    let frontier = [...byId.keys()];
    while (frontier.length) {
      const children: ItemRow[] = await manager.query(
        `SELECT * FROM library_items
         WHERE organisation_id = $1 AND parent_id = ANY($2::int[])
         FOR UPDATE`,
        [actor.organisationId, frontier],
      );
      frontier = [];
      for (const child of children) {
        const childId = Number(child.id);
        if (byId.has(childId)) continue;
        byId.set(childId, child);
        frontier.push(childId);
      }
    }
    const rows = [...byId.values()];
    if (rows.some((row) => !row.deleted_at)) {
      throw new Error('This folder still contains items that are not in Deleted');
    }
    return this.childFirst(rows);
  }

  private childFirst(rows: ItemRow[]): ItemRow[] {
    const remaining = [...rows];
    const remainingIds = new Set(remaining.map((row) => Number(row.id)));
    const ordered: ItemRow[] = [];
    while (remaining.length) {
      const parentIds = new Set(
        remaining
          .map((row) => Number(row.parent_id))
          .filter((parentId) => remainingIds.has(parentId)),
      );
      const leaves = remaining.filter((row) => !parentIds.has(Number(row.id)));
      if (!leaves.length) throw new Error('Library folder structure is invalid');
      ordered.push(...leaves);
      for (const leaf of leaves) {
        remainingIds.delete(Number(leaf.id));
        const index = remaining.findIndex((row) => Number(row.id) === Number(leaf.id));
        if (index >= 0) remaining.splice(index, 1);
      }
    }
    return ordered;
  }

  private async collectBatchOrTree(manager: EntityManager, actor: Actor, item: ItemRow): Promise<ItemRow[]> {
    if (item.deletion_batch_id) {
      return manager.query(
        `SELECT * FROM library_items
         WHERE organisation_id = $1 AND deletion_batch_id = $2 AND deleted_at IS NOT NULL
         FOR UPDATE`,
        [actor.organisationId, item.deletion_batch_id],
      );
    }
    return manager.query(
      `WITH RECURSIVE tree AS (
         SELECT * FROM library_items WHERE id = $1 AND organisation_id = $2
         UNION ALL
         SELECT child.* FROM library_items child
         INNER JOIN tree ON child.parent_id = tree.id
         WHERE child.organisation_id = $2
       )
       SELECT * FROM tree`,
      [item.id, actor.organisationId],
    );
  }

  private async copyTree(manager: EntityManager, actor: Actor, item: ItemRow, destinationId: number): Promise<ItemRow> {
    const name = await this.copyName(manager, actor, destinationId, item.name);
    if (item.item_type === 'folder') {
      const created = await manager.query(
        `INSERT INTO library_items (organisation_id, parent_id, name, item_type, created_by, updated_by)
         VALUES ($1, $2, $3, 'folder', $4, $4) RETURNING *`,
        [actor.organisationId, destinationId, name, actor.userId],
      );
      const children = await manager.query(
        `SELECT * FROM library_items
         WHERE organisation_id = $1 AND parent_id = $2 AND deleted_at IS NULL
         FOR UPDATE`,
        [actor.organisationId, item.id],
      );
      for (const child of children) await this.copyTree(manager, actor, child, created[0].id);
      return created[0];
    }
    await this.assertQuota(actor, Number(item.size_bytes || 0));
    const source = await this.storage.get(item.storage_key);
    const storageKey = `library/${actor.organisationId}/${randomUUID()}`;
    await this.storage.put(storageKey, source, item.mime_type || 'application/octet-stream');
    const created = await manager.query(
      `INSERT INTO library_items
        (organisation_id, parent_id, name, item_type, mime_type, size_bytes, storage_key, content_text, created_by, updated_by)
       VALUES ($1, $2, $3, 'file', $4, $5, $6, $7, $8, $8) RETURNING *`,
      [
        actor.organisationId,
        destinationId,
        name,
        item.mime_type,
        item.size_bytes,
        storageKey,
        item.content_text || extractLibraryText(item.name, source),
        actor.userId,
      ],
    );
    await manager.query(
      `INSERT INTO library_file_versions
        (organisation_id, item_id, version_no, storage_key, mime_type, size_bytes, checksum_sha256, created_by)
       VALUES ($1, $2, 1, $3, $4, $5, $6, $7)`,
      [actor.organisationId, created[0].id, storageKey, item.mime_type, item.size_bytes, this.storage.checksum(source), actor.userId],
    );
    return created[0];
  }

  private async copyName(manager: EntityManager, actor: Actor, parentId: number, name: string): Promise<string> {
    if (!(await this.nameTaken(manager, actor, parentId, name))) return name;
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    for (let i = 1; i < 1000; i++) {
      const candidate = i === 1 ? `${stem} copy${ext}` : `${stem} copy ${i}${ext}`;
      if (!(await this.nameTaken(manager, actor, parentId, candidate))) return candidate;
    }
    throw new Error('Could not copy with a unique name');
  }

  private async descendantIds(actor: Actor, parentId: number): Promise<number[]> {
    const rows = await this.dataSource.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM library_items WHERE id = $1 AND organisation_id = $2 AND deleted_at IS NULL
         UNION ALL
         SELECT child.id FROM library_items child
         INNER JOIN tree ON child.parent_id = tree.id
         WHERE child.organisation_id = $2 AND child.deleted_at IS NULL
       )
       SELECT id FROM tree`,
      [parentId, actor.organisationId],
    );
    return rows.map((row: { id: number }) => Number(row.id));
  }

  private async collectZip(actor: Actor, folderId: number, prefix: string, files: Array<{ name: string; data: Buffer }>) {
    const children: ItemRow[] = await this.dataSource.query(
      `SELECT * FROM library_items
       WHERE organisation_id = $1 AND parent_id = $2 AND deleted_at IS NULL
       ORDER BY id`,
      [actor.organisationId, folderId],
    );
    for (const child of children) {
      const path = `${prefix}/${child.name}`;
      if (child.item_type === 'folder') await this.collectZip(actor, child.id, path, files);
      else if (child.storage_key) files.push({ name: path, data: await this.storage.get(child.storage_key) });
    }
  }

  private async releaseStorage(organisationId: number, keys: string[]) {
    const unique = [...new Set(keys.filter(Boolean))];
    for (const key of unique) {
      const refs = await this.dataSource.query(
        `SELECT 1 FROM library_items WHERE storage_key = $1
         UNION ALL
         SELECT 1 FROM library_file_versions WHERE storage_key = $1
         LIMIT 1`,
        [key],
      );
      if (refs.length) continue;
      try {
        await this.storage.delete(key);
      } catch (error) {
        await this.dataSource.query(
          `INSERT INTO library_storage_cleanup (organisation_id, storage_key, last_error, attempts)
           VALUES ($1, $2, $3, 1)`,
          [organisationId, key, (error as Error).message],
        );
      }
    }
  }

  private async audit(
    manager: EntityManager,
    actor: Actor,
    itemId: number | null,
    action: string,
    details: Record<string, unknown>,
  ) {
    await manager.query(
      `INSERT INTO library_activity (organisation_id, user_id, item_id, action, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [actor.organisationId, actor.userId, itemId, action, JSON.stringify(details || {})],
    );
    await this.activityAudit.recordLibraryEvent(actor.organisationId, actor.userId, action, itemId, details || {}).catch(() => undefined);
  }

  private launchWindowsApp(filePath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('cmd.exe', ['/d', '/c', 'start', '', filePath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.on('error', reject);
      child.unref();
      resolve();
    });
  }

  private async cleanupOpenedFiles() {
    const root = join(getPrivateRoot(), 'library-open');
    let entries: string[] = [];
    try {
      entries = await fs.readdir(root);
    } catch {
      return;
    }
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const entry of entries) {
      const dir = join(root, entry);
      try {
        const stat = await fs.stat(dir);
        if (stat.mtimeMs < cutoff) await fs.rm(dir, { recursive: true, force: true });
      } catch {
        // Leave a file that Word still has open.
      }
    }
  }

  private async settingsPayload(actor: Actor) {
    const settings = await this.orgSettings(actor);
    const usage = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(size_bytes) FILTER (WHERE item_type = 'file'), 0)::bigint AS used_bytes,
         COUNT(*) FILTER (WHERE item_type = 'file' AND deleted_at IS NULL)::int AS files
       FROM library_items WHERE organisation_id = $1`,
      [actor.organisationId],
    );
    const deleted = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM library_items
       WHERE organisation_id = $1 AND deleted_at IS NOT NULL AND (
         deletion_batch_id IS NULL OR id IN (
           SELECT MIN(i2.id) FROM library_items i2
           WHERE i2.organisation_id = $1 AND i2.deleted_at IS NOT NULL
           GROUP BY i2.deletion_batch_id
         )
       )`,
      [actor.organisationId],
    );
    const usedBytes = Number(usage[0]?.used_bytes || 0);
    return {
      ...settings,
      usedBytes,
      files: usage[0]?.files || 0,
      deleted: deleted[0]?.n || 0,
      utilisation: settings.storageQuotaBytes > 0 ? usedBytes / settings.storageQuotaBytes : 0,
      fileSizeOptionsMb: permittedFileSizeOptionsMb(),
      platformMaxFileMb: platformMaxFileMb(),
      quotaEditable: false,
      typeOptions: LIBRARY_TYPE_GROUP_IDS,
      retentionOptions: LIBRARY_RETENTION_OPTIONS,
    };
  }

  private async orgSettings(actor: Actor): Promise<LibraryOrgSettings> {
    await this.dataSource.query(
      `INSERT INTO library_settings (organisation_id)
       VALUES ($1)
       ON CONFLICT (organisation_id) DO NOTHING`,
      [actor.organisationId],
    );
    const rows = await this.dataSource.query(
      `SELECT max_file_mb, storage_quota_bytes, allowed_types, deleted_retention
       FROM library_settings WHERE organisation_id = $1`,
      [actor.organisationId],
    );
    const defaults = defaultLibrarySettings();
    const rawTypes = typeof rows[0]?.allowed_types === 'string'
      ? JSON.parse(rows[0].allowed_types)
      : rows[0]?.allowed_types;
    const allowed = Array.isArray(rawTypes)
      ? rawTypes.filter((item: string) => LIBRARY_TYPE_GROUP_IDS.includes(item as LibraryTypeGroup))
      : defaults.allowedTypes;
    const maxFileMb = Number(rows[0]?.max_file_mb);
    const quota = Number(rows[0]?.storage_quota_bytes);
    const retention = LIBRARY_RETENTION_OPTIONS.includes(rows[0]?.deleted_retention)
      ? rows[0].deleted_retention
      : 'never';
    return {
      maxFileMb: permittedFileSizeOptionsMb().includes(maxFileMb) ? maxFileMb : defaults.maxFileMb,
      storageQuotaBytes: Number.isFinite(quota) && quota > 0 ? quota : defaults.storageQuotaBytes,
      allowedTypes: allowed.length ? allowed : defaults.allowedTypes,
      deletedRetention: retention,
    };
  }

  private normalizeSettings(body: {
    maxFileMb?: number;
    allowedTypes?: string[];
    deletedRetention?: string;
  }, previous: LibraryOrgSettings): LibraryOrgSettings {
    const maxFileMb = body.maxFileMb == null ? previous.maxFileMb : Math.round(Number(body.maxFileMb));
    if (!permittedFileSizeOptionsMb().includes(maxFileMb)) {
      throw new Error(`Choose a permitted file size up to ${platformMaxFileMb()} MB`);
    }
    if (maxFileMb > platformMaxFileMb()) {
      throw new Error(`The platform allows files up to ${platformMaxFileMb()} MB`);
    }
    const allowedTypes = (body.allowedTypes == null ? previous.allowedTypes : body.allowedTypes)
      .filter((item) => LIBRARY_TYPE_GROUP_IDS.includes(item as LibraryTypeGroup)) as LibraryTypeGroup[];
    if (!allowedTypes.length) throw new Error('Choose at least one allowed file type');
    const deletedRetention = (body.deletedRetention == null ? previous.deletedRetention : body.deletedRetention) as LibraryRetention;
    if (!LIBRARY_RETENTION_OPTIONS.includes(deletedRetention)) {
      throw new Error('Choose a deleted items policy');
    }
    return {
      maxFileMb,
      storageQuotaBytes: previous.storageQuotaBytes,
      allowedTypes,
      deletedRetention,
    };
  }

  private async saveSettings(actor: Actor, settings: LibraryOrgSettings) {
    await this.dataSource.query(
      `INSERT INTO library_settings
        (organisation_id, max_file_mb, storage_quota_bytes, allowed_types, deleted_retention, updated_by, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, NOW())
       ON CONFLICT (organisation_id) DO UPDATE SET
         max_file_mb = EXCLUDED.max_file_mb,
         storage_quota_bytes = EXCLUDED.storage_quota_bytes,
         allowed_types = EXCLUDED.allowed_types,
         deleted_retention = EXCLUDED.deleted_retention,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [
        actor.organisationId,
        settings.maxFileMb,
        settings.storageQuotaBytes,
        JSON.stringify(settings.allowedTypes),
        settings.deletedRetention,
        actor.userId,
      ],
    );
  }

  private async purgeDeletedIds(actor: Actor, ids: number[]) {
    const keys: string[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const id of ids) {
        const item = await this.lockItem(manager, actor, id, true);
        if (!item?.deleted_at) continue;
        const tree = await this.collectPermanentDeleteSet(manager, actor, item);
        for (const node of tree) {
          const versions = await manager.query(
            `SELECT storage_key FROM library_file_versions WHERE item_id = $1 AND organisation_id = $2`,
            [node.id, actor.organisationId],
          );
          for (const version of versions) keys.push(version.storage_key);
          if (node.storage_key) keys.push(node.storage_key);
          await manager.query(`DELETE FROM library_permissions WHERE item_id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
          await manager.query(`DELETE FROM library_file_versions WHERE item_id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
          await manager.query(`DELETE FROM library_items WHERE id = $1 AND organisation_id = $2`, [node.id, actor.organisationId]);
        }
        if (actor.userId) await this.audit(manager, actor, id, 'retention_delete', { count: tree.length });
      }
    });
    await this.releaseStorage(actor.organisationId, keys);
  }

  private async assertQuota(actor: Actor, incoming: number) {
    const quota = (await this.orgSettings(actor)).storageQuotaBytes;
    if (!Number.isFinite(quota) || quota <= 0) return;
    const used = await this.dataSource.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used
       FROM library_items WHERE organisation_id = $1 AND item_type = 'file'`,
      [actor.organisationId],
    );
    if (Number(used[0].used) + incoming > quota) throw new Error('Library storage quota reached');
  }

  private assertUploadRate(userId: number) {
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const hits = (this.uploadHits.get(userId) || []).filter((time) => now - time < windowMs);
    if (hits.length >= 5000) throw new ForbiddenException('Upload rate limit reached. Try again later.');
    hits.push(now);
    this.uploadHits.set(userId, hits);
  }

  private fail(error: unknown): IErrorData {
    const message = (error as Error)?.message || 'Library operation failed';
    if ((error as any)?.code === '23505') {
      return { ...errorCode.NAME_EXIST, message: 'A folder or file with this name already exists' };
    }
    return { ...errorCode.VALIDATION_ERROR, message };
  }
}
