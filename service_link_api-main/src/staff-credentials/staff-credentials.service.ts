import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { join } from 'path';
import { IsNull, Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userStatus, userType } from '../constants/user';
import { isMailConfigured, SendMail } from '../helpers/sendEmail';
import { IUserInfo } from '../interfaces/IUserInfo';
import {
  shouldStoreUploadsOnS3,
  uploadBufferToS3,
} from '../upload/s3-upload.helper';
import config from '../config';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SOFT_DELETE_RETENTION_DAYS = 90;
const EXPIRING_SOON_DAYS = 30;

function statusFromExpiry(
  status: string,
  expiryDate?: string | null,
): string {
  if (
    status === 'pending_verification' ||
    status === 'declined' ||
    status === 'missing'
  ) {
    return status;
  }
  if (!expiryDate) return status === 'expiring_soon' ? 'valid' : status;
  const expiry = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(expiry.getTime())) return status;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  if (expiry < now) return 'expired';
  const soon = new Date(now);
  soon.setDate(soon.getDate() + EXPIRING_SOON_DAYS);
  if (expiry <= soon) return 'expiring_soon';
  if (status === 'expired' || status === 'expiring_soon') return 'valid';
  return status;
}
import { StaffCredentialCategory } from './entities/staff-credential-category.entity';
import { StaffCredentialDoc } from './entities/staff-credential-doc.entity';
import { StaffCredentialRegister } from './entities/staff-credential-register.entity';
import { StaffCredentialRole } from './entities/staff-credential-role.entity';
import {
  DEFAULT_CREDENTIAL_CATEGORIES,
  DEFAULT_CREDENTIAL_ROLES,
} from './staff-credentials.defaults';

const LOCAL_UPLOAD_DIR = join(process.cwd(), 'public', 'upload', 'files');

@Injectable()
export class StaffCredentialsService {
  private readonly logger = new Logger(StaffCredentialsService.name);

  constructor(
    @InjectRepository(StaffCredentialCategory)
    private readonly categoryRepo: Repository<StaffCredentialCategory>,
    @InjectRepository(StaffCredentialRole)
    private readonly roleRepo: Repository<StaffCredentialRole>,
    @InjectRepository(StaffCredentialRegister)
    private readonly registerRepo: Repository<StaffCredentialRegister>,
    @InjectRepository(StaffCredentialDoc)
    private readonly docRepo: Repository<StaffCredentialDoc>,
  ) {}

  private assertAdmin(user: IUserInfo) {
    return +user.type === userType.ADMIN;
  }

  private async ensureDefaults(userId: number) {
    const now = new Date();
    // Upsert standard categories (add missing; restore if soft-deleted)
    for (const c of DEFAULT_CREDENTIAL_CATEGORIES) {
      let row = await this.categoryRepo.findOne({ where: { slug: c.slug } });
      if (!row) {
        await this.categoryRepo.save(
          this.categoryRepo.create({
            slug: c.slug,
            name: c.name,
            documents: c.documents,
            createdAt: now,
            updatedAt: now,
            createdBy: userId,
            updatedBy: userId,
          }),
        );
        continue;
      }
      if (row.deletedAt) {
        row.deletedAt = null;
        row.name = c.name;
        row.documents = c.documents;
        row.updatedAt = now;
        row.updatedBy = userId;
        await this.categoryRepo.save(row);
      }
    }
    // Seed standard roles only when the catalogue is empty.
    // Never re-add missing defaults — admin may have renamed or removed them.
    const roleCount = await this.roleRepo.count();
    if (roleCount === 0) {
      for (const r of DEFAULT_CREDENTIAL_ROLES) {
        await this.roleRepo.save(
          this.roleRepo.create({
            role: r.role,
            categoryIds: r.categoryIds,
            enforced: r.enforced,
            createdAt: now,
            updatedAt: now,
            createdBy: userId,
            updatedBy: userId,
          }),
        );
      }
    }
  }

  private mapCategory(row: StaffCredentialCategory) {
    return {
      id: row.slug,
      name: row.name,
      documents: row.documents || '',
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      updatedAt: row.updatedAt?.toISOString?.() || row.updatedAt,
    };
  }

  private mapRole(row: StaffCredentialRole) {
    const ids = Array.isArray(row.categoryIds) ? row.categoryIds : [];
    return {
      role: row.role,
      categoryIds: ids,
      enforced: row.enforced !== false,
    };
  }

  private normalizeRoleNames(input: unknown): string[] {
    if (Array.isArray(input)) {
      return [
        ...new Set(
          input
            .map((v) => String(v || '').trim())
            .filter(Boolean),
        ),
      ];
    }
    const single = String(input || '').trim();
    return single ? [single] : [];
  }

  private staffRoleNames(row: StaffCredentialRegister): string[] {
    // Empty roles[] is authoritative (cleared). Only fall back to legacy
    // `role` when roles was never set (null/undefined — pre-multi-role rows).
    if (Array.isArray(row.roles)) {
      return this.normalizeRoleNames(row.roles);
    }
    return this.normalizeRoleNames(row.role);
  }

  /** True when Directory sync created the row and no compliance role was ever saved. */
  private registerRolesUnset(row: StaffCredentialRegister): boolean {
    return row.roles == null && !String(row.role || '').trim();
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Map a Directory job position onto credential roles.
   * Exact names win; otherwise a role name may appear as a whole word
   * (e.g. "A1 Arborist Tree Services" → Arborist).
   */
  private credentialRolesFromDirectoryPosition(
    position: string,
    roles: StaffCredentialRole[],
  ): string[] {
    const raw = String(position || '').trim();
    if (!raw) return [];
    const catalogue = roles
      .map((r) => String(r.role || '').trim())
      .filter(Boolean);
    if (!catalogue.length) return [];

    const found = new Set<string>();
    const matchText = (text: string) => {
      const key = text.trim().toLowerCase();
      if (!key) return;
      const exact = catalogue.find((name) => name.toLowerCase() === key);
      if (exact) {
        found.add(exact);
        return;
      }
      for (const name of catalogue) {
        const re = new RegExp(`\\b${this.escapeRegExp(name)}\\b`, 'i');
        if (re.test(text)) found.add(name);
      }
    };

    const parts = raw
      .split(/[,/|]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    for (const part of parts) matchText(part);
    if (!found.size) matchText(raw);
    return [...found];
  }

  /** Fill never-assigned register roles from Directory position when it matches. */
  private async backfillUnsetRegisterRolesFromDirectory(
    actorUserId?: number | null,
  ): Promise<number> {
    const register = (await this.registerRepo.find()).filter(
      (row) => !row.deletedAt && this.registerRolesUnset(row),
    );
    if (!register.length) return 0;

    const roles = await this.roleRepo.find();
    const ids = register.map((row) => row.staffUserId);
    const users: { id: number; position: string }[] =
      await this.registerRepo.manager.query(
        `SELECT id, position FROM users WHERE id = ANY($1::int[])`,
        [ids],
      );
    const positionById = new Map(
      (users || []).map((u) => [Number(u.id), String(u.position || '')]),
    );

    let updated = 0;
    const now = new Date();
    for (const row of register) {
      const matched = this.credentialRolesFromDirectoryPosition(
        positionById.get(row.staffUserId) || '',
        roles,
      );
      if (!matched.length) continue;
      row.roles = matched;
      row.role = matched[0] || null;
      row.updatedAt = now;
      row.updatedBy = actorUserId ?? row.updatedBy ?? null;
      await this.registerRepo.save(row);
      updated += 1;
    }
    return updated;
  }

  private findRoleByName(roles: StaffCredentialRole[], name: string) {
    const key = String(name || '')
      .trim()
      .toLowerCase();
    if (!key) return undefined;
    return roles.find(
      (r) =>
        String(r.role || '')
          .trim()
          .toLowerCase() === key,
    );
  }

  private requiredCategoriesForRoles(
    roleNames: string[],
    roles: StaffCredentialRole[],
  ): string[] {
    const required = new Set<string>();
    for (const name of roleNames) {
      const role = this.findRoleByName(roles, name);
      if (!role || role.enforced === false) continue;
      for (const id of Array.isArray(role.categoryIds) ? role.categoryIds : []) {
        const slug = String(id || '').trim();
        if (slug) required.add(slug);
      }
    }
    return [...required];
  }

  private mapStaff(row: StaffCredentialRegister) {
    const roles = this.staffRoleNames(row);
    const dismissed = Array.isArray(row.dismissedCategorySlugs)
      ? [...new Set(row.dismissedCategorySlugs.map(String).filter(Boolean))]
      : [];
    return {
      staffId: row.staffUserId,
      staffName: row.staffName,
      roles,
      /** First role — kept for older UI that still reads a single role. */
      role: roles[0] || undefined,
      /** Categories admin removed as empty missing — do not show as gaps until upload/role change. */
      dismissedCategorySlugs: dismissed,
      deletedAt: row.deletedAt
        ? row.deletedAt instanceof Date
          ? row.deletedAt.toISOString()
          : String(row.deletedAt)
        : null,
    };
  }

  private mapDoc(row: StaffCredentialDoc) {
    return {
      id: String(row.id),
      staffId: row.staffUserId,
      category: row.categorySlug,
      details: row.details || undefined,
      status: statusFromExpiry(row.status, row.expiryDate),
      issueDate: row.issueDate || undefined,
      expiryDate: row.expiryDate || undefined,
      attachmentName: row.attachmentName || undefined,
      attachmentUrl: row.attachmentUrl || undefined,
      attachmentKind: row.attachmentKind || undefined,
      verified: !!row.verified,
      verifiedBy: row.verifiedBy || undefined,
      verifiedAt: row.verifiedAt || undefined,
      verificationNotes: row.verificationNotes || undefined,
      deletedAt: row.deletedAt
        ? row.deletedAt instanceof Date
          ? row.deletedAt.toISOString()
          : String(row.deletedAt)
        : null,
      updatedAt: row.updatedAt
        ? row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : String(row.updatedAt)
        : undefined,
      updatedBy: row.updatedBy || undefined,
    };
  }

  private async purgeExpiredSoftDeletes() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - SOFT_DELETE_RETENTION_DAYS);
    await this.docRepo
      .createQueryBuilder()
      .delete()
      .where('deleted_at IS NOT NULL AND deleted_at < :cutoff', { cutoff })
      .execute();
  }

  private async recomputeAndPersistStatuses() {
    const rows = await this.docRepo.find({ where: { deletedAt: IsNull() } });
    for (const row of rows) {
      const next = statusFromExpiry(row.status, row.expiryDate);
      if (next !== row.status) {
        row.status = next;
        row.updatedAt = new Date();
        await this.docRepo.save(row);
      }
    }
  }

  private async persistDataUrl(
    dataUrl: string,
    fileName: string,
  ): Promise<{ url: string; kind: string }> {
    const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ''));
    if (!match) throw new Error('Invalid attachment data');
    const mime = match[1] || 'application/octet-stream';
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length) throw new Error('Empty attachment');
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new Error('File must be 10 MB or smaller');
    }
    const lowerName = String(fileName || '').toLowerCase();
    const ok =
      mime.startsWith('image/') ||
      mime.includes('pdf') ||
      mime.includes('msword') ||
      mime.includes('officedocument') ||
      /\.(png|jpe?g|gif|webp|bmp|pdf|docx?)$/i.test(lowerName);
    if (!ok) throw new Error('Use an image, PDF, or Word document');
    const safe =
      String(fileName || 'credential')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120) || 'credential.bin';
    let url: string;
    if (shouldStoreUploadsOnS3()) {
      url = await uploadBufferToS3(
        buffer,
        safe,
        mime,
        `staff-credentials/${new Date().toISOString().slice(0, 10)}/${Date.now()}-${safe}`,
      );
    } else {
      await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
      const diskName = `${Date.now()}-${safe}`;
      const fullPath = join(LOCAL_UPLOAD_DIR, diskName);
      await fs.writeFile(fullPath, buffer);
      url = `/public/upload/files/${diskName}`;
    }
    const lower = safe.toLowerCase();
    let kind = 'other';
    if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(lower))
      kind = 'image';
    else if (mime.includes('pdf') || lower.endsWith('.pdf')) kind = 'pdf';
    return { url, kind };
  }

  private async resolveAttachment(body: any) {
    if (body?.attachmentDataUrl) {
      const saved = await this.persistDataUrl(
        body.attachmentDataUrl,
        body.attachmentName || 'credential.bin',
      );
      return {
        attachmentName: body.attachmentName || 'credential.bin',
        attachmentUrl: saved.url,
        attachmentKind: body.attachmentKind || saved.kind,
      };
    }
    return {
      attachmentName: body?.attachmentName || null,
      attachmentUrl: body?.attachmentUrl || null,
      attachmentKind: body?.attachmentKind || null,
    };
  }

  /**
   * Create status=missing placeholder docs for each enforced role category the
   * staff member does not already hold. Soft-delete unused placeholders when
   * the role no longer requires that category (never touch real uploads).
   */
  private async syncRoleRequiredDocsForStaff(
    staffUserId: number,
    actorUserId?: number | null,
    rolesCache?: StaffCredentialRole[],
  ) {
    const register = await this.registerRepo.findOne({
      where: { staffUserId, deletedAt: IsNull() },
    });
    if (!register) return;

    const roles = rolesCache || (await this.roleRepo.find());
    const roleNames = this.staffRoleNames(register);
    const required = this.requiredCategoriesForRoles(roleNames, roles);
    const requiredSet = new Set(required);

    const docs = await this.docRepo.find({
      where: { staffUserId, deletedAt: IsNull() },
    });
    const heldCategories = new Set(docs.map((d) => d.categorySlug));
    const dismissedCategories = new Set(
      (Array.isArray(register.dismissedCategorySlugs)
        ? register.dismissedCategorySlugs
        : []
      ).map(String),
    );
    const now = new Date();

    for (const slug of required) {
      if (!slug || heldCategories.has(slug)) continue;
      if (dismissedCategories.has(slug)) continue;
      const row = this.docRepo.create({
        staffUserId,
        categorySlug: slug,
        details: null,
        status: 'missing',
        issueDate: null,
        expiryDate: null,
        attachmentName: null,
        attachmentUrl: null,
        attachmentKind: null,
        verified: false,
        verifiedBy: null,
        verifiedAt: null,
        verificationNotes: null,
        createdAt: now,
        updatedAt: now,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      });
      await this.docRepo.save(row);
      heldCategories.add(slug);
    }

    // Permanently drop auto placeholders that are no longer required
    // (empty missing only). Soft-delete would pollute the Deleted tab.
    const obsolete: typeof docs = [];
    for (const doc of docs) {
      if (doc.status !== 'missing') continue;
      if (doc.attachmentUrl) continue;
      if (requiredSet.has(doc.categorySlug)) continue;
      obsolete.push(doc);
    }
    if (obsolete.length) await this.docRepo.remove(obsolete);
  }

  private async syncRoleRequiredDocsForAllStaff(actorUserId?: number | null) {
    const roles = await this.roleRepo.find();
    const register = (await this.registerRepo.find()).filter((r) => !r.deletedAt);
    for (const staff of register) {
      await this.syncRoleRequiredDocsForStaff(
        staff.staffUserId,
        actorUserId,
        roles,
      );
    }
  }

  async snapshot(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      await this.ensureDefaults(user.userId);
      await this.purgeExpiredSoftDeletes();
      await this.recomputeAndPersistStatuses();
      await this.backfillUnsetRegisterRolesFromDirectory(user.userId);
      await this.syncRoleRequiredDocsForAllStaff(user.userId);
      const [categories, roles, staffList, docs] = await Promise.all([
        this.categoryRepo.find({
          where: { deletedAt: IsNull() },
          order: { name: 'ASC' },
        }),
        this.roleRepo.find({ order: { role: 'ASC' } }),
        this.registerRepo.find({ order: { staffName: 'ASC' } }),
        this.docRepo.find({ order: { id: 'DESC' } }),
      ]);
      // Active register only; soft-deleted staff kept for name/restore of Deleted docs
      const activeStaff = staffList.filter((s) => !s.deletedAt);
      return {
        ...errorCode.SUCCESS,
        data: {
          categories: categories.map((c) => this.mapCategory(c)),
          roleRequirements: roles.map((r) => this.mapRole(r)),
          staffList: activeStaff.map((s) => this.mapStaff(s)),
          staffNames: staffList.map((s) => ({
            staffId: s.staffUserId,
            staffName: s.staffName,
          })),
          docs: docs.map((d) => this.mapDoc(d)),
        },
      };
    } catch (e) {
      this.logger.error(`snapshot: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async mySnapshot(user: IUserInfo) {
    try {
      if (+user.type !== userType.STAFF && +user.type !== userType.ADMIN) {
        return errorCode.FORBIDDEN;
      }
      await this.ensureDefaults(user.userId);
      await this.recomputeAndPersistStatuses();
      await this.backfillUnsetRegisterRolesFromDirectory(user.userId);
      const staffId = +user.userId;
      let register = await this.registerRepo.findOne({
        where: { staffUserId: staffId, deletedAt: IsNull() },
      });
      if (!register && user.fullName) {
        register = await this.registerRepo
          .createQueryBuilder('r')
          .where('LOWER(TRIM(r.staff_name)) = LOWER(TRIM(:name))', {
            name: user.fullName,
          })
          .andWhere('r.deleted_at IS NULL')
          .getOne();
      }
      if (register) {
        await this.syncRoleRequiredDocsForStaff(
          register.staffUserId,
          user.userId,
        );
      }
      const [categories, roles, docs] = await Promise.all([
        this.categoryRepo.find({
          where: { deletedAt: IsNull() },
          order: { name: 'ASC' },
        }),
        this.roleRepo.find({ order: { role: 'ASC' } }),
        register
          ? this.docRepo.find({
              where: { staffUserId: register.staffUserId, deletedAt: IsNull() },
              order: { id: 'DESC' },
            })
          : Promise.resolve([]),
      ]);
      return {
        ...errorCode.SUCCESS,
        data: {
          categories: categories.map((c) => this.mapCategory(c)),
          roleRequirements: roles.map((r) => this.mapRole(r)),
          staff: register ? this.mapStaff(register) : null,
          docs: docs.map((d) => this.mapDoc(d)),
        },
      };
    } catch (e) {
      this.logger.error(`mySnapshot: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async createCategory(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const name = String(body?.name || '').trim();
      const slug = String(body?.id || body?.slug || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (!name || !slug)
        return { ...errorCode.VALIDATION_ERROR, message: 'Name is required' };
      const exists = await this.categoryRepo.findOne({ where: { slug } });
      if (exists && !exists.deletedAt)
        return { ...errorCode.NAME_EXIST, message: 'Category already exists' };
      const now = new Date();
      const row =
        exists ||
        this.categoryRepo.create({
          slug,
          createdAt: now,
          createdBy: user.userId,
        });
      row.name = name;
      row.documents = String(body?.documents || '').trim() || null;
      row.updatedAt = now;
      row.updatedBy = user.userId;
      row.deletedAt = null;
      const saved = await this.categoryRepo.save(row);
      return { ...errorCode.SUCCESS, data: this.mapCategory(saved) };
    } catch (e) {
      this.logger.error(`createCategory: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async updateCategory(user: IUserInfo, slug: string, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepo.findOne({
        where: { slug, deletedAt: IsNull() },
      });
      if (!row) return errorCode.NOT_FOUND;
      if (body?.name != null) row.name = String(body.name).trim();
      if (body?.documents != null)
        row.documents = String(body.documents).trim() || null;
      row.updatedAt = new Date();
      row.updatedBy = user.userId;
      const saved = await this.categoryRepo.save(row);
      return { ...errorCode.SUCCESS, data: this.mapCategory(saved) };
    } catch (e) {
      this.logger.error(`updateCategory: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async deleteCategory(user: IUserInfo, slug: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepo.findOne({
        where: { slug, deletedAt: IsNull() },
      });
      if (!row) return errorCode.NOT_FOUND;
      const docInUse = await this.docRepo.count({
        where: { categorySlug: slug, deletedAt: IsNull() },
      });
      if (docInUse) return errorCode.CAN_NOT_DELETED;
      const roles = await this.roleRepo.find();
      if (roles.some((r) => (r.categoryIds || []).includes(slug)))
        return errorCode.CAN_NOT_DELETED;
      row.deletedAt = new Date();
      row.updatedAt = new Date();
      row.updatedBy = user.userId;
      await this.categoryRepo.save(row);
      return { ...errorCode.SUCCESS, message: 'Category removed' };
    } catch (e) {
      this.logger.error(`deleteCategory: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async saveRoles(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const list = Array.isArray(body?.roleRequirements)
        ? body.roleRequirements
        : Array.isArray(body)
          ? body
          : [];
      const existing = await this.roleRepo.find();
      const byName = new Map(existing.map((e) => [e.role, e]));
      const keepIds = new Set<number>();
      const now = new Date();
      /** Old role name → new name (so staff roles[] update before sync). */
      const renames: Array<{ from: string; to: string }> = [];

      for (const item of list) {
        const role = String(item.role || '').trim();
        if (!role) continue;
        const previous = String(item.previousRole || '').trim();
        let row =
          byName.get(role) ||
          (previous && previous !== role ? byName.get(previous) : undefined);
        if (!row) {
          row = this.roleRepo.create({
            role,
            createdAt: now,
            createdBy: user.userId,
          });
        } else {
          if (previous && previous !== role && row.role === previous) {
            renames.push({ from: previous, to: role });
          }
          row.role = role;
          byName.delete(previous && previous !== role ? previous : role);
          byName.set(role, row);
        }
        row.categoryIds = Array.isArray(item.categoryIds)
          ? item.categoryIds.map(String)
          : [];
        row.enforced = item.enforced !== false;
        row.updatedAt = now;
        row.updatedBy = user.userId;
        const saved = await this.roleRepo.save(row);
        keepIds.add(saved.id);
      }

      for (const old of existing) {
        if (!keepIds.has(old.id)) await this.roleRepo.remove(old);
      }

      // Rename must land on staff before sync, or placeholders for the old
      // role name look “no longer required” and get dropped.
      if (renames.length) {
        const register = await this.registerRepo.find();
        for (const staff of register) {
          const current = this.staffRoleNames(staff);
          if (!current.length) continue;
          let changed = false;
          const next = current.map((name) => {
            const hit = renames.find(
              (r) =>
                r.from.trim().toLowerCase() === name.trim().toLowerCase(),
            );
            if (!hit) return name;
            changed = true;
            return hit.to;
          });
          if (!changed) continue;
          const unique = this.normalizeRoleNames(next);
          staff.roles = unique;
          staff.role = unique[0] || null;
          staff.updatedAt = now;
          staff.updatedBy = user.userId;
          await this.registerRepo.save(staff);
        }
      }

      // Push updated role defaults onto every staff member who holds those roles.
      await this.syncRoleRequiredDocsForAllStaff(user.userId);

      const roles = await this.roleRepo.find({ order: { role: 'ASC' } });
      return {
        ...errorCode.SUCCESS,
        data: roles.map((r) => this.mapRole(r)),
      };
    } catch (e) {
      this.logger.error(`saveRoles: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async upsertStaff(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const staffUserId = Number(body?.staffId || body?.staffUserId);
      const staffName = String(body?.staffName || body?.name || '').trim();
      if (!staffUserId || !staffName)
        return {
          ...errorCode.VALIDATION_ERROR,
          message: 'Staff id and name are required',
        };
      let row = await this.registerRepo.findOne({ where: { staffUserId } });
      const now = new Date();
      const nextRoles =
        body?.roles !== undefined
          ? this.normalizeRoleNames(body.roles)
          : body?.role !== undefined
            ? this.normalizeRoleNames(body.role)
            : undefined;
      if (!row) {
        row = this.registerRepo.create({
          staffUserId,
          staffName,
          roles: nextRoles ?? [],
          role: (nextRoles && nextRoles[0]) || null,
          createdAt: now,
          createdBy: user.userId,
        });
      } else {
        row.staffName = staffName;
        if (nextRoles !== undefined) {
          const prevSorted = [...this.staffRoleNames(row)].sort().join('\0');
          const nextSorted = [...nextRoles].sort().join('\0');
          if (prevSorted !== nextSorted) {
            // Role set changed → recreate required placeholders; clear dismissals.
            // Order-only changes must not clear dismissals.
            row.dismissedCategorySlugs = null;
          }
          row.roles = nextRoles;
          row.role = nextRoles[0] || null;
        }
      }
      row.deletedAt = null;
      row.updatedAt = now;
      row.updatedBy = user.userId;
      const saved = await this.registerRepo.save(row);
      await this.syncRoleRequiredDocsForStaff(saved.staffUserId, user.userId);
      return { ...errorCode.SUCCESS, data: this.mapStaff(saved) };
    } catch (e) {
      this.logger.error(`upsertStaff: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async removeStaff(user: IUserInfo, staffUserId: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const id = Number(staffUserId);
      const row = await this.registerRepo.findOne({
        where: { staffUserId: id, deletedAt: IsNull() },
      });
      if (!row) return errorCode.NOT_FOUND;
      // Soft-delete register + docs (like New Reports → Deleted)
      const docs = await this.docRepo.find({
        where: { staffUserId: id, deletedAt: IsNull() },
      });
      const now = new Date();
      for (const doc of docs) {
        doc.deletedAt = now;
        doc.updatedAt = now;
        doc.updatedBy = user.userId;
        await this.docRepo.save(doc);
      }
      row.deletedAt = now;
      row.updatedAt = now;
      row.updatedBy = user.userId;
      await this.registerRepo.save(row);
      return {
        ...errorCode.SUCCESS,
        data: { movedDocs: docs.length },
        message: docs.length
          ? `Staff removed — ${docs.length} document${docs.length === 1 ? '' : 's'} moved to Deleted`
          : 'Staff removed from register',
      };
    } catch (e) {
      this.logger.error(`removeStaff: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async createDoc(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user) && +user.type !== userType.STAFF)
        return errorCode.FORBIDDEN;
      const staffUserId = this.assertAdmin(user)
        ? Number(body?.staffId || body?.staffUserId)
        : +user.userId;
      if (!staffUserId)
        return { ...errorCode.VALIDATION_ERROR, message: 'Staff is required' };
      {
        const onRegister = await this.registerRepo.findOne({
          where: { staffUserId, deletedAt: IsNull() },
        });
        if (!onRegister)
          return {
            ...errorCode.FORBIDDEN,
            message: this.assertAdmin(user)
              ? 'Staff is not on the active credentials register (restore them first)'
              : 'You are not on the active credentials register',
          };
      }
      const categorySlug = String(body?.category || body?.categorySlug || '').trim();
      if (!categorySlug)
        return { ...errorCode.VALIDATION_ERROR, message: 'Category is required' };
      const attach = await this.resolveAttachment(body);
      const isStaffUpload = !this.assertAdmin(user);
      const now = new Date();
      // Prefer filling an existing role-required "missing" placeholder for this category.
      const placeholder = await this.docRepo.findOne({
        where: {
          staffUserId,
          categorySlug,
          status: 'missing',
          deletedAt: IsNull(),
        },
      });
      if (placeholder && !placeholder.attachmentUrl) {
        placeholder.details = String(body?.details || '').trim() || null;
        placeholder.status = isStaffUpload
          ? 'pending_verification'
          : String(body?.status || 'pending_verification');
        placeholder.issueDate = body?.issueDate || null;
        placeholder.expiryDate = body?.expiryDate || null;
        placeholder.attachmentName = attach.attachmentName;
        placeholder.attachmentUrl = attach.attachmentUrl;
        placeholder.attachmentKind = attach.attachmentKind;
        placeholder.verified = isStaffUpload ? false : !!body?.verified;
        placeholder.verifiedBy = isStaffUpload ? null : body?.verifiedBy || null;
        placeholder.verifiedAt = isStaffUpload ? null : body?.verifiedAt || null;
        placeholder.verificationNotes = isStaffUpload
          ? null
          : body?.verificationNotes || null;
        placeholder.status = statusFromExpiry(
          placeholder.status,
          placeholder.expiryDate,
        );
        placeholder.updatedAt = now;
        placeholder.updatedBy = user.userId;
        const saved = await this.docRepo.save(placeholder);
        await this.clearDismissedCategoryForStaff(
          staffUserId,
          categorySlug,
          user.userId,
        );
        if (isStaffUpload && saved.status === 'pending_verification') {
          void this.notifyAdminsOfPendingSubmission(saved, user);
        }
        return { ...errorCode.SUCCESS, data: this.mapDoc(saved) };
      }
      const row = this.docRepo.create({
        staffUserId,
        categorySlug,
        details: String(body?.details || '').trim() || null,
        status: isStaffUpload
          ? 'pending_verification'
          : String(body?.status || 'pending_verification'),
        issueDate: body?.issueDate || null,
        expiryDate: body?.expiryDate || null,
        attachmentName: attach.attachmentName,
        attachmentUrl: attach.attachmentUrl,
        attachmentKind: attach.attachmentKind,
        verified: isStaffUpload ? false : !!body?.verified,
        verifiedBy: isStaffUpload ? null : body?.verifiedBy || null,
        verifiedAt: isStaffUpload ? null : body?.verifiedAt || null,
        verificationNotes: isStaffUpload
          ? null
          : body?.verificationNotes || null,
        createdAt: now,
        updatedAt: now,
        createdBy: user.userId,
        updatedBy: user.userId,
      });
      row.status = statusFromExpiry(row.status, row.expiryDate);
      const saved = await this.docRepo.save(row);
      await this.clearDismissedCategoryForStaff(
        staffUserId,
        categorySlug,
        user.userId,
      );
      if (isStaffUpload && saved.status === 'pending_verification') {
        void this.notifyAdminsOfPendingSubmission(saved, user);
      }
      return { ...errorCode.SUCCESS, data: this.mapDoc(saved) };
    } catch (e) {
      this.logger.error(`createDoc: ${(e as Error).message}`);
      return {
        ...errorCode.EXCEPTION,
        message: (e as Error).message || errorCode.EXCEPTION.message,
      };
    }
  }

  async updateDoc(user: IUserInfo, id: string, body: any) {
    try {
      const docId = Number(id);
      const row = await this.docRepo.findOne({ where: { id: docId } });
      if (!row || row.deletedAt) return errorCode.NOT_FOUND;
      const isAdmin = this.assertAdmin(user);
      const isOwner =
        +user.type === userType.STAFF && row.staffUserId === +user.userId;
      if (!isAdmin && !isOwner) return errorCode.FORBIDDEN;

      if (isOwner && !isAdmin) {
        const onRegister = await this.registerRepo.findOne({
          where: { staffUserId: row.staffUserId, deletedAt: IsNull() },
        });
        if (!onRegister)
          return {
            ...errorCode.FORBIDDEN,
            message: 'You are not on the active credentials register',
          };
        // Staff replace → pending review
        const attach = await this.resolveAttachment(body);
        if (attach.attachmentUrl) {
          row.attachmentName = attach.attachmentName;
          row.attachmentUrl = attach.attachmentUrl;
          row.attachmentKind = attach.attachmentKind;
        }
        if (body?.issueDate !== undefined) row.issueDate = body.issueDate || null;
        if (body?.expiryDate !== undefined)
          row.expiryDate = body.expiryDate || null;
        if (body?.details !== undefined)
          row.details = String(body.details || '').trim() || null;
        if (body?.category) row.categorySlug = String(body.category).trim();
        row.status = 'pending_verification';
        row.verified = false;
        row.verifiedBy = null;
        row.verifiedAt = null;
        row.verificationNotes = null;
      } else {
        if (body?.category) row.categorySlug = String(body.category).trim();
        if (body?.details !== undefined)
          row.details = String(body.details || '').trim() || null;
        if (body?.status) row.status = String(body.status);
        if (body?.issueDate !== undefined) row.issueDate = body.issueDate || null;
        if (body?.expiryDate !== undefined)
          row.expiryDate = body.expiryDate || null;
        if (body?.attachmentDataUrl || body?.attachmentUrl) {
          const attach = await this.resolveAttachment(body);
          row.attachmentName = attach.attachmentName;
          row.attachmentUrl = attach.attachmentUrl;
          row.attachmentKind = attach.attachmentKind;
        }
        if (body?.status === 'declined') {
          row.verified = false;
          row.verifiedBy = null;
          row.verifiedAt = null;
          row.verificationNotes =
            String(body?.verificationNotes || '').trim() || null;
          if (!row.verificationNotes)
            return {
              ...errorCode.VALIDATION_ERROR,
              message: 'Decline notes are required',
            };
        } else {
          if (body?.verified !== undefined) row.verified = !!body.verified;
          if (body?.verifiedBy !== undefined)
            row.verifiedBy = body.verifiedBy || null;
          if (body?.verifiedAt !== undefined)
            row.verifiedAt = body.verifiedAt || null;
          if (body?.verificationNotes !== undefined)
            row.verificationNotes =
              String(body.verificationNotes || '').trim() || null;
        }
        if (body?.staffId) row.staffUserId = Number(body.staffId);
      }
      row.status = statusFromExpiry(row.status, row.expiryDate);
      row.updatedAt = new Date();
      row.updatedBy = user.userId;
      const saved = await this.docRepo.save(row);
      if (saved.status !== 'missing' || saved.attachmentUrl) {
        await this.clearDismissedCategoryForStaff(
          saved.staffUserId,
          saved.categorySlug,
          user.userId,
        );
      }
      if (isOwner && !isAdmin && saved.status === 'pending_verification') {
        void this.notifyAdminsOfPendingSubmission(saved, user);
      }
      return { ...errorCode.SUCCESS, data: this.mapDoc(saved) };
    } catch (e) {
      this.logger.error(`updateDoc: ${(e as Error).message}`);
      return {
        ...errorCode.EXCEPTION,
        message: (e as Error).message || errorCode.EXCEPTION.message,
      };
    }
  }

  async softDeleteDoc(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.docRepo.findOne({ where: { id: Number(id) } });
      if (!row || row.deletedAt) return errorCode.NOT_FOUND;
      row.deletedAt = new Date();
      row.updatedAt = new Date();
      row.updatedBy = user.userId;
      await this.docRepo.save(row);
      return { ...errorCode.SUCCESS, message: 'Document moved to Deleted' };
    } catch (e) {
      this.logger.error(`softDeleteDoc: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  async restoreDoc(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.docRepo.findOne({ where: { id: Number(id) } });
      if (!row) return errorCode.NOT_FOUND;
      const now = new Date();
      row.deletedAt = null;
      row.updatedAt = now;
      row.updatedBy = user.userId;
      await this.docRepo.save(row);

      // Bring staff back onto the active register (soft-deleted or missing)
      let reg = await this.registerRepo.findOne({
        where: { staffUserId: row.staffUserId },
      });
      if (reg) {
        if (reg.deletedAt) {
          reg.deletedAt = null;
          reg.updatedAt = now;
          reg.updatedBy = user.userId;
          await this.registerRepo.save(reg);
        }
      } else {
        const nameRows: { name: string }[] =
          await this.registerRepo.manager.query(
            `SELECT COALESCE(NULLIF(TRIM(u.full_name), ''), u.username, u.email) AS name
             FROM users u WHERE u.id = $1 LIMIT 1`,
            [row.staffUserId],
          );
        const staffName = String(
          nameRows?.[0]?.name || `Staff #${row.staffUserId}`,
        ).trim();
        await this.registerRepo.save(
          this.registerRepo.create({
            staffUserId: row.staffUserId,
            staffName,
            role: null,
            roles: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
            createdBy: user.userId,
            updatedBy: user.userId,
          }),
        );
      }

      return { ...errorCode.SUCCESS, data: this.mapDoc(row) };
    } catch (e) {
      this.logger.error(`restoreDoc: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  private async dismissCategoryForStaff(
    staffUserId: number,
    categorySlug: string,
    actorUserId?: number | null,
  ) {
    const slug = String(categorySlug || '').trim();
    if (!slug) return;
    const reg = await this.registerRepo.findOne({ where: { staffUserId } });
    if (!reg) return;
    const current = Array.isArray(reg.dismissedCategorySlugs)
      ? reg.dismissedCategorySlugs.map(String)
      : [];
    if (current.includes(slug)) return;
    reg.dismissedCategorySlugs = [...current, slug];
    reg.updatedAt = new Date();
    reg.updatedBy = actorUserId ?? null;
    await this.registerRepo.save(reg);
  }

  private async clearDismissedCategoryForStaff(
    staffUserId: number,
    categorySlug: string,
    actorUserId?: number | null,
  ) {
    const slug = String(categorySlug || '').trim();
    const reg = await this.registerRepo.findOne({ where: { staffUserId } });
    if (!reg || !Array.isArray(reg.dismissedCategorySlugs) || !reg.dismissedCategorySlugs.length)
      return;
    const next = reg.dismissedCategorySlugs.map(String).filter((s) => s !== slug);
    if (next.length === (reg.dismissedCategorySlugs || []).length) return;
    reg.dismissedCategorySlugs = next.length ? next : null;
    reg.updatedAt = new Date();
    reg.updatedBy = actorUserId ?? null;
    await this.registerRepo.save(reg);
  }

  async hardDeleteDoc(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.docRepo.findOne({ where: { id: Number(id) } });
      if (!row) return errorCode.NOT_FOUND;
      const wasMissingPlaceholder =
        row.status === 'missing' && !String(row.attachmentUrl || '').trim();
      const staffUserId = row.staffUserId;
      const categorySlug = row.categorySlug;
      await this.docRepo.remove(row);
      if (wasMissingPlaceholder) {
        await this.dismissCategoryForStaff(
          staffUserId,
          categorySlug,
          user.userId,
        );
      }
      return { ...errorCode.SUCCESS, message: 'Document permanently deleted' };
    } catch (e) {
      this.logger.error(`hardDeleteDoc: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  /** Permanently purge all soft-deleted credential documents (admin). */
  async purgeDeletedDocs(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const deleted = await this.docRepo
        .createQueryBuilder('d')
        .where('d.deleted_at IS NOT NULL')
        .getMany();
      const count = deleted.length;
      if (count) await this.docRepo.remove(deleted);
      return {
        ...errorCode.SUCCESS,
        data: { purged: count },
        message: count
          ? `Permanently deleted ${count} document${count === 1 ? '' : 's'}`
          : 'No deleted documents to clear',
      };
    } catch (e) {
      this.logger.error(`purgeDeletedDocs: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  private async notifyAdminsOfPendingSubmission(
    doc: StaffCredentialDoc,
    submitter: IUserInfo,
  ) {
    try {
      if (!isMailConfigured()) return;
      const admins: { email: string; full_name: string }[] =
        await this.registerRepo.manager.query(
          `SELECT email, full_name FROM users
           WHERE type = $1 AND status <> $2
             AND email IS NOT NULL AND TRIM(email) <> ''
           ORDER BY id ASC
           LIMIT 20`,
          [userType.ADMIN, userStatus.DELETE],
        );
      if (!admins.length) return;
      const reg = await this.registerRepo.findOne({
        where: { staffUserId: doc.staffUserId },
      });
      const staffName =
        reg?.staffName ||
        submitter.fullName ||
        `Staff #${doc.staffUserId}`;
      const cat = await this.categoryRepo.findOne({
        where: { slug: doc.categorySlug },
      });
      const categoryName = cat?.name || doc.categorySlug;
      const appUrl = String(config.APP_URL || config.BASE_UPLOAD_URL || '')
        .replace(/\/$/, '');
      const link = appUrl
        ? `${appUrl}/staff-credentials`
        : 'Staff Credentials';
      const html = `
        <p>A staff member submitted a credential for review.</p>
        <p><strong>${staffName}</strong> — ${categoryName}</p>
        <p>Status: Pending review</p>
        <p><a href="${link}">Open Staff Credentials</a> to verify or decline.</p>
      `;
      for (const admin of admins) {
        const email = String(admin.email || '').trim();
        if (!email) continue;
        await SendMail(
          email,
          `Credentials pending review: ${staffName}`,
          html,
        );
      }
    } catch (e) {
      this.logger.warn(
        `notifyAdminsOfPendingSubmission: ${(e as Error).message}`,
      );
    }
  }

  /**
   * Add all Directory staff (type=STAFF, not deleted) to the credentials register.
   * Soft-removed register rows are restored so Sync brings them back onto Staff.
   */
  async syncDirectoryStaff(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const rows: { id: number; name: string }[] =
        await this.registerRepo.manager.query(
          `SELECT u.id,
                  COALESCE(NULLIF(TRIM(u.full_name), ''), u.username, u.email) AS name
           FROM users u
           WHERE u.type = $1 AND u.status <> $2
           ORDER BY 2 ASC`,
          [userType.STAFF, userStatus.DELETE],
        );
      const now = new Date();
      let added = 0;
      let restored = 0;
      for (const r of rows || []) {
        const staffUserId = +r.id;
        if (!staffUserId) continue;
        const staffName = String(r.name || `Staff #${staffUserId}`).trim();
        const exists = await this.registerRepo.findOne({
          where: { staffUserId },
        });
        if (exists) {
          const wasDeleted = Boolean(exists.deletedAt);
          if (wasDeleted) {
            exists.deletedAt = null;
            restored += 1;
          }
          // Keep names in sync with Directory; do not touch roles/dismissals.
          if (exists.staffName !== staffName || wasDeleted) {
            exists.staffName = staffName;
            exists.updatedAt = now;
            exists.updatedBy = user.userId;
            await this.registerRepo.save(exists);
          }
          continue;
        }
        await this.registerRepo.save(
          this.registerRepo.create({
            staffUserId,
            staffName,
            role: null,
            roles: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
            createdBy: user.userId,
            updatedBy: user.userId,
          }),
        );
        added += 1;
      }
      await this.backfillUnsetRegisterRolesFromDirectory(user.userId);
      await this.syncRoleRequiredDocsForAllStaff(user.userId);
      const staffList = (
        await this.registerRepo.find({
          order: { staffName: 'ASC' },
        })
      ).filter((s) => !s.deletedAt);
      const parts: string[] = [];
      if (added) parts.push(`Added ${added}`);
      if (restored) parts.push(`restored ${restored}`);
      return {
        ...errorCode.SUCCESS,
        data: {
          added,
          restored,
          totalDirectory: (rows || []).length,
          staffList: staffList.map((s) => this.mapStaff(s)),
        },
        message: parts.length
          ? `${parts.join(', ')} staff from Directory`
          : 'Register already includes Directory staff',
      };
    } catch (e) {
      this.logger.error(`syncDirectoryStaff: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }

  /** Email staff who have missing / expired / expiring / declined required docs. Admin only. */
  async sendReminders(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) {
        return {
          ...errorCode.FORBIDDEN,
          message: 'Only admins can send credential reminders',
        };
      }
      await this.recomputeAndPersistStatuses();
      await this.backfillUnsetRegisterRolesFromDirectory(user.userId);
      await this.syncRoleRequiredDocsForAllStaff(user.userId);
      const roles = await this.roleRepo.find();
      const register = (
        await this.registerRepo.find()
      ).filter((r) => !r.deletedAt);
      const docs = await this.docRepo.find({ where: { deletedAt: IsNull() } });
      const byStaff = new Map<number, typeof docs>();
      for (const d of docs) {
        const list = byStaff.get(d.staffUserId) || [];
        list.push(d);
        byStaff.set(d.staffUserId, list);
      }

      let emailed = 0;
      let skipped = 0;
      const targets = register;

      for (const staff of targets) {
        const required = this.requiredCategoriesForRoles(
          this.staffRoleNames(staff),
          roles,
        );
        const dismissed = new Set(
          (Array.isArray(staff.dismissedCategorySlugs)
            ? staff.dismissedCategorySlugs
            : []
          ).map(String),
        );
        const staffDocs = byStaff.get(staff.staffUserId) || [];
        // Placeholders (empty missing) still count as missing required docs.
        // A missing row with an attachment counts as held (same as admin UI).
        // Hard-deleted (dismissed) empties are not reminded until re-upload/role change.
        const heldReal = new Set(
          staffDocs
            .filter(
              (d) =>
                d.status !== 'missing' ||
                Boolean(String(d.attachmentUrl || '').trim()),
            )
            .map((d) => d.categorySlug),
        );
        const missing = required.filter(
          (id) => !heldReal.has(id) && !dismissed.has(id),
        );
        const expiring = staffDocs.filter(
          (d) => statusFromExpiry(d.status, d.expiryDate) === 'expiring_soon',
        );
        const expired = staffDocs.filter(
          (d) => statusFromExpiry(d.status, d.expiryDate) === 'expired',
        );
        const declined = staffDocs.filter((d) => d.status === 'declined');
        if (
          !missing.length &&
          !expiring.length &&
          !expired.length &&
          !declined.length
        ) {
          skipped += 1;
          continue;
        }

        const userRows: { email: string; full_name: string }[] =
          await this.registerRepo.manager.query(
            `SELECT email, full_name FROM users WHERE id = $1 LIMIT 1`,
            [staff.staffUserId],
          );
        const email = String(userRows?.[0]?.email || '').trim();
        if (!email) {
          skipped += 1;
          continue;
        }

        const parts: string[] = [];
        if (missing.length) parts.push(`${missing.length} missing required`);
        if (expired.length) parts.push(`${expired.length} expired`);
        if (expiring.length) parts.push(`${expiring.length} expiring soon`);
        if (declined.length) parts.push(`${declined.length} declined`);

        const appUrl = String(config.APP_URL || config.BASE_UPLOAD_URL || '')
          .replace(/\/$/, '');
        const link = appUrl ? `${appUrl}/my-credentials` : 'My credentials';
        const html = `
          <p>Hi ${staff.staffName || 'there'},</p>
          <p>Please update your compliance documents in Service360 (${parts.join(', ')}).</p>
          <p><a href="${link}">Open My credentials</a></p>
          <p>Login and jobs are not blocked — please complete this when you can.</p>
        `;

        if (!isMailConfigured()) {
          this.logger.warn('Credential reminder skipped: mail not configured');
          skipped += 1;
          continue;
        }
        const ok = await SendMail(
          email,
          'Action needed: your credentials',
          html,
        );
        if (ok) emailed += 1;
        else skipped += 1;
      }

      return {
        ...errorCode.SUCCESS,
        data: { emailed, skipped },
        message: emailed
          ? `Sent ${emailed} reminder email(s)`
          : register.length
            ? 'No reminder emails sent. Staff need a compliance role with missing, expired, expiring, or declined documents, and an email address.'
            : 'No reminder emails sent. No staff are on the credentials register.',
      };
    } catch (e) {
      this.logger.error(`sendReminders: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }
}
