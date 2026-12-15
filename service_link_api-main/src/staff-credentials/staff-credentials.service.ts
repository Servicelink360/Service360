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

  private mapStaff(row: StaffCredentialRegister) {
    return {
      staffId: row.staffUserId,
      staffName: row.staffName,
      role: row.role || undefined,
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

  async snapshot(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      await this.ensureDefaults(user.userId);
      await this.purgeExpiredSoftDeletes();
      await this.recomputeAndPersistStatuses();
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
      if (!row) {
        row = this.registerRepo.create({
          staffUserId,
          staffName,
          role: body?.role ? String(body.role).trim() : null,
          createdAt: now,
          createdBy: user.userId,
        });
      } else {
        row.staffName = staffName;
        if (body?.role !== undefined)
          row.role = body.role ? String(body.role).trim() : null;
      }
      row.deletedAt = null;
      row.updatedAt = now;
      row.updatedBy = user.userId;
      const saved = await this.registerRepo.save(row);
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

  async hardDeleteDoc(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.docRepo.findOne({ where: { id: Number(id) } });
      if (!row) return errorCode.NOT_FOUND;
      await this.docRepo.remove(row);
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

  /** Add all active Directory staff users to the credentials register (skip existing). */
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
      for (const r of rows || []) {
        const staffUserId = +r.id;
        if (!staffUserId) continue;
        const exists = await this.registerRepo.findOne({
          where: { staffUserId },
        });
        // Soft-deleted stay deleted until restored from Deleted tab
        if (exists) continue;
        await this.registerRepo.save(
          this.registerRepo.create({
            staffUserId,
            staffName: String(r.name || `Staff #${staffUserId}`).trim(),
            role: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
            createdBy: user.userId,
            updatedBy: user.userId,
          }),
        );
        added += 1;
      }
      const staffList = await this.registerRepo.find({
        order: { staffName: 'ASC' },
      });
      return {
        ...errorCode.SUCCESS,
        data: {
          added,
          totalDirectory: (rows || []).length,
          staffList: staffList.map((s) => this.mapStaff(s)),
        },
        message: added
          ? `Added ${added} staff from Directory`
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
      const roles = await this.roleRepo.find();
      const roleMap = new Map(roles.map((r) => [r.role, r]));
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
        const role = staff.role ? roleMap.get(staff.role) : null;
        const required =
          role && role.enforced !== false ? role.categoryIds || [] : [];
        const staffDocs = byStaff.get(staff.staffUserId) || [];
        const held = new Set(staffDocs.map((d) => d.categorySlug));
        const missing = required.filter((id) => !held.has(id));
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
          : 'No reminder emails sent',
      };
    } catch (e) {
      this.logger.error(`sendReminders: ${(e as Error).message}`);
      return errorCode.EXCEPTION;
    }
  }
}
