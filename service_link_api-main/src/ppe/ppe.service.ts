import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { allowSampleSeed } from '../helpers/sample-seed';
import { IUserInfo } from '../interfaces/IUserInfo';
import { PpeAllocation } from './entities/ppe-allocation.entity';
import { PpeCategory } from './entities/ppe-category.entity';
import { PpeInspection } from './entities/ppe-inspection.entity';
import { PpeItem } from './entities/ppe-item.entity';
import { PpeMovement } from './entities/ppe-movement.entity';

const DEFAULT_CATEGORIES = [
  'Head Protection',
  'Eye Protection',
  'Face Protection',
  'Hearing Protection',
  'Respiratory Protection',
  'Hand Protection',
  'Foot Protection',
  'Body Protection',
  'Fall Protection',
  'Chemical Protection',
  'Electrical Protection',
  'Sun Protection',
  'Tree Work Protection',
  'Weather Protection',
  'Knee Protection',
];

function mergeCategories(fromItems: string[]) {
  const set = new Set<string>(DEFAULT_CATEGORIES);
  for (const name of fromItems) {
    const trimmed = String(name || '').trim();
    if (trimmed) set.add(trimmed);
  }
  return Array.from(set);
}

@Injectable()
export class PpeService {
  constructor(
    @InjectRepository(PpeItem)
    private readonly itemsRepo: Repository<PpeItem>,
    @InjectRepository(PpeCategory)
    private readonly categoryRepo: Repository<PpeCategory>,
    @InjectRepository(PpeAllocation)
    private readonly allocRepo: Repository<PpeAllocation>,
    @InjectRepository(PpeInspection)
    private readonly inspectRepo: Repository<PpeInspection>,
    @InjectRepository(PpeMovement)
    private readonly moveRepo: Repository<PpeMovement>,
    @Inject('winston') private readonly logger: Logger,
  ) {}

  private assertAdmin(user: IUserInfo) {
    return +user.type === userType.ADMIN;
  }

  /** Live customer company + its job sites + assigned staff (same idea as Assets). */
  private async resolveCustomerContext() {
    const companies: { id: number; name: string }[] = await this.allocRepo.manager.query(
      `SELECT id, name FROM customer_companies ORDER BY id ASC LIMIT 1`,
    );
    const company = companies?.[0];
    if (!company?.id) return null;
    const companyId = +company.id;
    const companyName = String(company.name || '').trim();
    if (!companyName) return null;

    const siteRows: { name: string }[] = await this.allocRepo.manager.query(
      `SELECT DISTINCT TRIM(s.name) AS name
       FROM sites s
       INNER JOIN site_items si ON si.site_id = s.id
       LEFT JOIN customers cc ON cc.user_id = si.customer_id
       WHERE (si.company_id = $1 OR cc.company_id = $1)
         AND s.deleted_at IS NULL
         AND TRIM(s.name) <> ''
       ORDER BY 1 ASC
       LIMIT 50`,
      [companyId],
    );
    const sites = (siteRows || []).map((r) => String(r.name || '').trim()).filter(Boolean);

    const staffRows: { id: number; name: string }[] = await this.allocRepo.manager.query(
      `SELECT DISTINCT u.id,
              COALESCE(NULLIF(TRIM(u.full_name), ''), u.username, u.email) AS name
       FROM site_item_staffs sis
       INNER JOIN site_items si ON si.id = sis.site_item_id
       INNER JOIN users u ON u.id = sis.staff_id AND u.status <> 4
       LEFT JOIN customers cc ON cc.user_id = si.customer_id
       WHERE (si.company_id = $1 OR cc.company_id = $1)
       ORDER BY 2 ASC
       LIMIT 50`,
      [companyId],
    );
    const staff = (staffRows || [])
      .map((r) => ({ id: String(r.id), name: String(r.name || '').trim() }))
      .filter((r) => r.id && r.name);

    return {
      companyId,
      companyName,
      sites,
      staff,
      primarySite: sites[0] || '',
      secondarySite: sites[1] || sites[0] || '',
      primaryStaff: staff[0] || null,
      secondaryStaff: staff[1] || staff[0] || null,
    };
  }

  async staffOptions(user: IUserInfo, query: any = {}) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const companyId = Number(query.companyId) || 0;
      const companyName = String(query.companyName || query.customer || '').trim();
      const siteName = String(query.siteName || query.jobSite || '').trim();
      if (!companyId && !companyName) return { ...errorCode.SUCCESS, data: [] };

      const run = async (withSite: boolean) => {
        const params: any[] = [];
        let where = 'u.status <> 4';
        if (companyId > 0) {
          params.push(companyId);
          where += ` AND (si.company_id = $${params.length} OR cc.company_id = $${params.length})`;
        } else {
          params.push(companyName);
          where += ` AND LOWER(COALESCE(NULLIF(TRIM(co.name), ''), NULLIF(TRIM(co2.name), ''), '')) = LOWER($${params.length})`;
        }
        if (withSite && siteName) {
          params.push(siteName);
          where += ` AND LOWER(TRIM(s.name)) = LOWER($${params.length})`;
        }
        const rows: { id: number; name: string }[] = await this.allocRepo.manager.query(
          `SELECT DISTINCT u.id, COALESCE(NULLIF(TRIM(u.full_name), ''), u.username, u.email) AS name
           FROM site_item_staffs sis
           INNER JOIN site_items si ON si.id = sis.site_item_id
           INNER JOIN sites s ON s.id = si.site_id
           INNER JOIN users u ON u.id = sis.staff_id
           LEFT JOIN customer_companies co ON co.id = si.company_id
           LEFT JOIN customers cc ON cc.user_id = si.customer_id
           LEFT JOIN customer_companies co2 ON co2.id = cc.company_id
           WHERE ${where}
           ORDER BY 2 ASC
           LIMIT 500`,
          params,
        );
        return (rows || [])
          .map((row) => ({ id: String(row.id), name: String(row.name || '').trim() }))
          .filter((row) => row.id && row.name);
      };

      let data = await run(true);
      if (!data.length && siteName) data = await run(false);
      return { ...errorCode.SUCCESS, data };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async siteOptions(user: IUserInfo, query: any = {}) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const companyId = Number(query.companyId) || 0;
      const companyName = String(query.companyName || query.customer || '').trim();
      if (!companyId && !companyName) return { ...errorCode.SUCCESS, data: [] };
      const params: any[] = [];
      let where = '1=1';
      if (companyId > 0) {
        params.push(companyId);
        where += ` AND (si.company_id = $${params.length} OR cc.company_id = $${params.length})`;
      } else {
        params.push(companyName);
        where += ` AND LOWER(COALESCE(NULLIF(TRIM(co.name), ''), NULLIF(TRIM(co2.name), ''), '')) = LOWER($${params.length})`;
      }
      const rows: { name: string }[] = await this.allocRepo.manager.query(
        `SELECT DISTINCT TRIM(s.name) AS name
         FROM sites s
         INNER JOIN site_items si ON si.site_id = s.id
         LEFT JOIN customer_companies co ON co.id = si.company_id
         LEFT JOIN customers cc ON cc.user_id = si.customer_id
         LEFT JOIN customer_companies co2 ON co2.id = cc.company_id
         WHERE ${where} AND s.deleted_at IS NULL AND TRIM(s.name) <> ''
         ORDER BY 1 ASC
         LIMIT 500`,
        params,
      );
      return {
        ...errorCode.SUCCESS,
        data: (rows || []).map((row) => String(row.name || '').trim()).filter(Boolean),
      };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  private async syncDynamicAllocationFields(user: IUserInfo) {
    const ctx = await this.resolveCustomerContext();
    if (!ctx?.primaryStaff || !ctx.primarySite) return;
    const issuer = String(user.fullName || user.username || '').trim() || ctx.primaryStaff.name;
    try {
      await this.allocRepo.manager.query(
        `UPDATE ppe_allocations
         SET employee_name = CASE
               WHEN employee_name IS NULL OR TRIM(employee_name) = ''
                 OR LOWER(TRIM(employee_name)) IN ('alex nguyen', 'jordan lee', 'sam patel', 'taylor kim')
               THEN $1 ELSE employee_name END,
             job_site = CASE
               WHEN job_site IS NULL OR TRIM(job_site) = ''
                 OR LOWER(TRIM(job_site)) IN ('main depot', 'council depot', 'annandale community centre', 'roof works')
               THEN $2 ELSE job_site END,
             company = CASE
               WHEN company IS NULL OR TRIM(company) = ''
                 OR LOWER(TRIM(company)) IN ('servicelink pty ltd', 'sample company')
               THEN $3 ELSE company END,
             company_id = COALESCE(company_id, $6),
             issued_by = CASE
               WHEN issued_by IS NULL OR TRIM(issued_by) = '' OR LOWER(TRIM(issued_by)) = 'admin'
               THEN $4 ELSE issued_by END,
             updated_by = $5,
             updated_at = NOW()
         WHERE deleted_at IS NULL`,
        [ctx.primaryStaff.name, ctx.primarySite, ctx.companyName, issuer, +user.userId, ctx.companyId],
      );
    } catch {
      /* ignore */
    }
  }

  private async nextCode(prefix: string, column: string, repo: Repository<any>) {
    const rows = await repo
      .createQueryBuilder('r')
      .select(`r.${column}`, 'code')
      .orderBy('r.id', 'DESC')
      .limit(50)
      .getRawMany();
    let max = 0;
    for (const row of rows) {
      const num = Number(String(row.code || '').replace(/\D/g, ''));
      if (Number.isFinite(num)) max = Math.max(max, num);
    }
    return `${prefix}-${String(max + 1).padStart(prefix === 'PPE' ? 3 : 4, '0')}`;
  }

  private mapItem(row: PpeItem) {
    return {
      id: row.ppeCode,
      dbId: row.id,
      name: row.name,
      photo: row.photo || '',
      category: row.category,
      manufacturer: row.manufacturer || '',
      model: row.model || '',
      serial: row.serial || '',
      size: row.size || '',
      standard: row.standard || '',
      supplier: row.supplier || '',
      purchaseDate: row.purchaseDate || '',
      unitCost: row.unitCost != null ? String(row.unitCost) : '',
      total: +row.total || 0,
      issued: +row.issued || 0,
      min: +row.min || 0,
      location: row.location || '',
      expiry: row.expiry || '',
      condition: row.condition || 'Good',
      documents: row.documents || '',
      iconKey: row.iconKey || 'general',
    };
  }

  /** Ensure sample PPE items + related report rows exist (admin only; demo flag required). */
  async ensureSamplesForReports(user: IUserInfo) {
    if (!this.assertAdmin(user)) return;
    if (!allowSampleSeed()) return;
    const items = await this.itemsRepo.find({
      where: { deletedAt: IsNull() },
      order: { id: 'ASC' },
    });
    if (!items.length) {
      await this.seedDefaults(+user.userId);
      return;
    }
    await this.seedSampleRelated(+user.userId, items);
  }

  async bootstrap(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      await this.ensureSamplesForReports(user);
      await this.syncDynamicAllocationFields(user);
      return this.snapshot(user);
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  private async seedDefaults(userId: number) {
    const seed = [
      { code: 'PPE-001', name: 'Safety Helmet', category: 'Head Protection', iconKey: 'helmet', total: 45, issued: 12, min: 10, serial: 'HH-1001', manufacturer: 'ProSafe', model: 'HS-100', standard: 'AS/NZS 1801', supplier: 'Safety Supply Co', unitCost: '45.00', size: 'M', location: 'Depot store', condition: 'Good' },
      { code: 'PPE-002', name: 'Safety Glasses', category: 'Eye Protection', iconKey: 'glasses', total: 60, issued: 38, min: 10, serial: 'SG-2002', manufacturer: 'ClearView', model: 'CV-20', standard: 'AS/NZS 1337', supplier: 'Safety Supply Co', unitCost: '12.50', size: 'One size', location: 'Depot store', condition: 'Good' },
      { code: 'PPE-003', name: 'Hi-Vis Vest', category: 'High Visibility', iconKey: 'vest', total: 80, issued: 65, min: 10, serial: 'HV-3003', manufacturer: 'BrightWear', model: 'HV-9', standard: 'AS/NZS 4602', supplier: 'WorkWear Direct', unitCost: '18.00', size: 'L', location: 'Depot store', condition: 'Good' },
      { code: 'PPE-004', name: 'Protective Gloves', category: 'Hand Protection', iconKey: 'gloves', total: 100, issued: 92, min: 20, serial: 'GL-4004', manufacturer: 'GripMax', model: 'GM-Cut', standard: 'EN 388', supplier: 'Safety Supply Co', unitCost: '8.75', size: 'M', location: 'Depot store', condition: 'Good' },
      { code: 'PPE-005', name: 'Safety Harness', category: 'Fall Protection', iconKey: 'harness', total: 15, issued: 12, min: 5, serial: 'FH-5005', manufacturer: 'FallStop', model: 'FS-Pro', standard: 'AS/NZS 1891', supplier: 'Height Safety Aust', unitCost: '220.00', size: 'Universal', location: 'Height kit cage', condition: 'Good', expiry: '2027-11-08' },
      { code: 'PPE-006', name: 'Safety Boots', category: 'Foot Protection', iconKey: 'boots', total: 40, issued: 40, min: 10, serial: 'SB-6006', manufacturer: 'SteelStep', model: 'SS-400', standard: 'AS/NZS 2210', supplier: 'WorkWear Direct', unitCost: '95.00', size: '10', location: 'Depot store', condition: 'Fair' },
      { code: 'PPE-007', name: 'Ear Muffs', category: 'Hearing Protection', iconKey: 'general', total: 35, issued: 10, min: 8, serial: 'EM-7007', manufacturer: 'QuietGuard', model: 'QG-30', standard: 'AS/NZS 1270', supplier: 'Safety Supply Co', unitCost: '28.00', size: 'One size', location: 'Depot store', condition: 'Good' },
      { code: 'PPE-008', name: 'Damaged Hard Hat', category: 'Head Protection', iconKey: 'helmet', total: 3, issued: 0, min: 0, serial: 'HH-DAM-008', manufacturer: 'ProSafe', model: 'HS-100', standard: 'AS/NZS 1801', supplier: 'Safety Supply Co', unitCost: '45.00', size: 'M', location: 'Quarantine bin', condition: 'Damaged', expiry: '2025-06-01' },
    ];
    const saved: PpeItem[] = [];
    for (const row of seed) {
      const item = await this.itemsRepo.save(
        this.itemsRepo.create({
          ppeCode: row.code,
          name: row.name,
          category: row.category,
          iconKey: row.iconKey,
          manufacturer: row.manufacturer,
          model: row.model,
          serial: row.serial,
          size: row.size,
          standard: row.standard,
          supplier: row.supplier,
          unitCost: row.unitCost,
          total: row.total,
          issued: row.issued,
          min: row.min,
          location: row.location,
          expiry: row.expiry || null,
          condition: row.condition,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
      saved.push(item);
    }
    await this.seedSampleRelated(userId, saved);
  }

  private async seedSampleRelated(userId: number, items: PpeItem[]) {
    if (!items.length) return;
    const ctx = await this.resolveCustomerContext();
    if (!ctx?.primaryStaff || !ctx.primarySite) return;

    const byCode = (code: string) => items.find((i) => i.ppeCode === code);
    const helmet = byCode('PPE-001') || items[0];
    const gloves = byCode('PPE-004') || items[Math.min(1, items.length - 1)];
    const harness = byCode('PPE-005') || items[0];
    const boots = byCode('PPE-006') || items[Math.min(1, items.length - 1)];
    const today = new Date().toISOString().slice(0, 10);
    const siteA = ctx.primarySite;
    const siteB = ctx.secondarySite || siteA;
    const staffA = ctx.primaryStaff;
    const staffB = ctx.secondaryStaff || staffA;
    const issuer = staffA.name;

    const allocCount = await this.allocRepo.count({ where: { deletedAt: IsNull() } });
    if (!allocCount) {
      const allocSeed = [
        { item: helmet, staff: staffA, qty: 1, site: siteA, ack: 'Signed' },
        { item: gloves, staff: staffB, qty: 2, site: siteB, ack: 'Signed' },
        { item: harness, staff: staffA, qty: 1, site: siteA, ack: 'Pending' },
        { item: boots, staff: staffB, qty: 1, site: siteB, ack: 'Signed' },
      ];
      for (const row of allocSeed) {
        await this.allocRepo.save(
          this.allocRepo.create({
            allocationCode: await this.nextCode('ALL', 'allocationCode', this.allocRepo),
            ppeItemId: row.item.id!,
            itemName: row.item.name,
            employeeId: row.staff.id,
            employeeName: row.staff.name,
            company: ctx.companyName,
            companyId: ctx.companyId,
            jobSite: row.site,
            quantity: row.qty,
            size: row.item.size,
            issueDate: today,
            issuedBy: issuer,
            conditionAtIssue: row.item.condition,
            acknowledgement: row.ack,
            status: 'Issued',
            createdBy: userId,
            updatedBy: userId,
          }),
        );
      }
    }

    const inspectCount = await this.inspectRepo.count({ where: { deletedAt: IsNull() } });
    if (!inspectCount) {
      await this.inspectRepo.save(
        this.inspectRepo.create({
          inspectionCode: await this.nextCode('INS', 'inspectionCode', this.inspectRepo),
          ppeItemId: harness.id!,
          itemName: harness.name,
          serial: harness.serial,
          assignedEmployee: staffA.name,
          jobSite: siteA,
          inspectionDate: today,
          inspectionType: 'Periodic',
          inspector: issuer,
          condition: 'Good',
          checklist: 'Webbing, buckles, lanyard, labels',
          defects: '',
          correctiveActions: '',
          nextDate: today,
          result: 'Passed',
          createdBy: userId,
          updatedBy: userId,
        }),
      );
      await this.inspectRepo.save(
        this.inspectRepo.create({
          inspectionCode: await this.nextCode('INS', 'inspectionCode', this.inspectRepo),
          ppeItemId: boots.id!,
          itemName: boots.name,
          serial: boots.serial,
          assignedEmployee: staffB.name,
          jobSite: siteB,
          inspectionDate: today,
          inspectionType: 'Routine',
          inspector: staffB.name,
          condition: 'Fair',
          checklist: 'Sole wear, steel cap, stitching',
          defects: 'Sole wear approaching limit',
          correctiveActions: 'Schedule replacement',
          nextDate: today,
          result: 'Requires Attention',
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }

    const moveCount = await this.moveRepo.count({ where: { deletedAt: IsNull() } });
    if (!moveCount) {
      await this.moveRepo.save(
        this.moveRepo.create({
          movementCode: await this.nextCode('MOV', 'movementCode', this.moveRepo),
          ppeItemId: gloves.id!,
          itemName: gloves.name,
          movementDate: today,
          type: 'Received',
          quantity: 20,
          previousStock: Math.max(0, gloves.total - 20),
          updatedStock: gloves.total,
          supplier: gloves.supplier,
          location: gloves.location || siteA,
          processedBy: issuer,
          notes: 'Restock delivery',
          createdBy: userId,
          updatedBy: userId,
        }),
      );
      await this.moveRepo.save(
        this.moveRepo.create({
          movementCode: await this.nextCode('MOV', 'movementCode', this.moveRepo),
          ppeItemId: helmet.id!,
          itemName: helmet.name,
          movementDate: today,
          type: 'Issued',
          quantity: 1,
          previousStock: helmet.total,
          updatedStock: Math.max(0, helmet.total - 1),
          location: siteA,
          processedBy: issuer,
          notes: `Issued to ${staffA.name}`,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
  }

  async snapshot(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const [items, allocations, inspections, movements, categoryRows, deletedCount] =
        await Promise.all([
          this.itemsRepo.find({ where: { deletedAt: IsNull() }, order: { id: 'ASC' } }),
          this.allocRepo.find({ where: { deletedAt: IsNull() }, order: { id: 'DESC' } }),
          this.inspectRepo.find({ where: { deletedAt: IsNull() }, order: { id: 'DESC' } }),
          this.moveRepo.find({ where: { deletedAt: IsNull() }, order: { id: 'DESC' } }),
          this.categoryRepo.find({
            where: { deletedAt: IsNull(), isActive: true },
            order: { name: 'ASC' },
          }),
          this.itemsRepo.count({ where: { deletedAt: Not(IsNull()) } }),
        ]);
      const categoryNames = categoryRows.length
        ? categoryRows.map((row) => row.name)
        : mergeCategories(items.map((row) => row.category));
      return {
        ...errorCode.SUCCESS,
        data: {
          categories: categoryNames,
          categoryRows,
          deletedCount,
          items: items.map((row) => this.mapItem(row)),
          allocations: allocations.map((row) => ({
            id: row.allocationCode,
            dbId: row.id,
            ppeItemId: row.ppeItemId,
            employeeId: row.employeeId || '',
            employeeName: row.employeeName,
            company: row.company || '',
            customer: row.company || '',
            jobSite: row.jobSite || '',
            item: row.itemName,
            quantity: +row.quantity,
            size: row.size || '',
            issueDate: row.issueDate || '',
            issuedBy: row.issuedBy || '',
            conditionAtIssue: row.conditionAtIssue || '',
            acknowledgement: row.acknowledgement || '',
            returnDate: row.returnDate || '',
            replacementDue: row.replacementDue || '',
            status: row.status,
          })),
          inspections: inspections.map((row) => ({
            id: row.inspectionCode,
            dbId: row.id,
            ppeItemId: row.ppeItemId,
            item: row.itemName,
            serial: row.serial || '',
            assignedEmployee: row.assignedEmployee || '',
            jobSite: row.jobSite || '',
            date: row.inspectionDate || '',
            type: row.inspectionType || '',
            inspector: row.inspector || '',
            condition: row.condition || '',
            checklist: row.checklist || '',
            defects: row.defects || '',
            correctiveActions: row.correctiveActions || '',
            photos: row.photos || '',
            next: row.nextDate || '',
            result: row.result || '',
          })),
          movements: movements.map((row) => ({
            id: row.movementCode,
            dbId: row.id,
            ppeItemId: row.ppeItemId,
            item: row.itemName,
            date: row.movementDate || '',
            type: row.type,
            quantity: +row.quantity,
            previousStock: +row.previousStock,
            updatedStock: +row.updatedStock,
            supplier: row.supplier || '',
            location: row.location || '',
            processedBy: row.processedBy || '',
            invoice: row.invoice || '',
            notes: row.notes || '',
          })),
        },
      };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async saveItem(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const category = String(body.category || '').trim();
      if (!category) {
        return { ...errorCode.VALIDATION_ERROR, message: 'Category is required' };
      }
      const total = Number(body.total) || 0;
      let row: PpeItem | null = null;
      if (body.dbId) {
        row = await this.itemsRepo.findOne({ where: { id: +body.dbId, deletedAt: IsNull() } });
      } else if (body.id) {
        row = await this.itemsRepo.findOne({ where: { ppeCode: String(body.id), deletedAt: IsNull() } });
      }
      const issued = row ? +row.issued : 0;
      if (total < issued) {
        return { ...errorCode.VALIDATION_ERROR, message: 'Total cannot be less than issued stock' };
      }
      if (!row) {
        row = this.itemsRepo.create({
          ppeCode: await this.nextCode('PPE', 'ppeCode', this.itemsRepo),
          issued: 0,
          createdBy: +user.userId,
        });
      }
      Object.assign(row, {
        name: String(body.name || '').trim(),
        category,
        iconKey: String(body.iconKey || 'general'),
        photo: body.photo || null,
        manufacturer: body.manufacturer || null,
        model: body.model || null,
        serial: body.serial || null,
        size: body.size || null,
        standard: body.standard || null,
        supplier: body.supplier || null,
        purchaseDate: body.purchaseDate || null,
        unitCost: body.unitCost != null && body.unitCost !== '' ? String(body.unitCost) : null,
        total,
        min: Number(body.min) || 0,
        location: body.location || null,
        expiry: body.expiry || null,
        condition: body.condition || 'Good',
        documents: body.documents || null,
        updatedBy: +user.userId,
      });
      const saved = await this.itemsRepo.save(row);
      return { ...errorCode.SUCCESS, data: this.mapItem(saved) };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async listItems(user: IUserInfo, query?: { deleted?: string }) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const deletedTab = String(query?.deleted || '') === '1';
      const rows = await this.itemsRepo.find({
        where: deletedTab ? { deletedAt: Not(IsNull()) } : { deletedAt: IsNull() },
        order: { id: 'ASC' },
      });
      const deletedCount = await this.itemsRepo.count({ where: { deletedAt: Not(IsNull()) } });
      return {
        ...errorCode.SUCCESS,
        data: {
          count: rows.length,
          deletedCount,
          rows: rows.map((row) => this.mapItem(row)),
        },
      };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async countDeletedItems(user: IUserInfo) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const count = await this.itemsRepo.count({ where: { deletedAt: Not(IsNull()) } });
      return { ...errorCode.SUCCESS, data: { count } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteItem(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row =
        (await this.itemsRepo.findOne({ where: { id: +id || -1 } })) ||
        (await this.itemsRepo.findOne({ where: { ppeCode: id } }));
      if (!row) return errorCode.NOT_FOUND;
      if (row.deletedAt) {
        await this.itemsRepo.delete(row.id!);
        return { ...errorCode.SUCCESS, message: 'PPE item permanently deleted' };
      }
      row.deletedAt = new Date();
      row.updatedBy = +user.userId;
      row.updatedAt = new Date();
      await this.itemsRepo.save(row);
      return { ...errorCode.SUCCESS, message: 'PPE item moved to Deleted' };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async restoreItem(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row =
        (await this.itemsRepo.findOne({ where: { id: +id || -1 } })) ||
        (await this.itemsRepo.findOne({ where: { ppeCode: id } }));
      if (!row?.deletedAt) return errorCode.NOT_FOUND;
      row.deletedAt = null;
      row.updatedBy = +user.userId;
      row.updatedAt = new Date();
      await this.itemsRepo.save(row);
      return { ...errorCode.SUCCESS, data: this.mapItem(row), message: 'PPE item restored' };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createAllocation(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const item = await this.findItem(body.ppeItemId || body.itemId || body.item);
      if (!item) return errorCode.NOT_FOUND;
      const qty = Number(body.quantity) || 0;
      if (qty <= 0 || qty > item.total - item.issued) {
        return { ...errorCode.VALIDATION_ERROR, message: 'Insufficient stock' };
      }
      const customer = String(body.customer || body.company || '').trim() || null;
      const allocationCode = await this.nextCode('ALL', 'allocationCode', this.allocRepo);
      const movementCode = await this.nextCode('MOV', 'movementCode', this.moveRepo);

      const allocation = await this.itemsRepo.manager.transaction(async (manager) => {
        const locked = await manager.findOne(PpeItem, {
          where: { id: item.id!, deletedAt: IsNull() },
          lock: { mode: 'pessimistic_write' },
        });
        if (!locked) throw new Error('NOT_FOUND');
        if (qty > locked.total - locked.issued) {
          throw new Error('INSUFFICIENT_STOCK');
        }
        const previous = locked.total - locked.issued;
        locked.issued += qty;
        locked.updatedBy = +user.userId;
        await manager.save(locked);

        const savedAlloc = await manager.save(
          manager.create(PpeAllocation, {
            allocationCode,
            ppeItemId: locked.id!,
            itemName: locked.name,
            employeeId: body.employeeId || null,
            employeeName: String(body.employeeName || '').trim(),
            company: customer,
            companyId: body.companyId ? +body.companyId : null,
            jobSite: body.jobSite || null,
            quantity: qty,
            size: body.size || locked.size,
            issueDate: body.issueDate || null,
            issuedBy: body.issuedBy || null,
            conditionAtIssue: body.conditionAtIssue || null,
            acknowledgement: body.acknowledgement || null,
            returnDate: body.returnDate || null,
            replacementDue: body.replacementDue || null,
            status: body.status || 'Issued',
            createdBy: +user.userId,
            updatedBy: +user.userId,
          }),
        );

        // Ledger only — does not change total (available = total - issued).
        await manager.save(
          manager.create(PpeMovement, {
            movementCode,
            ppeItemId: locked.id!,
            itemName: locked.name,
            movementDate: body.issueDate || new Date().toISOString().slice(0, 10),
            type: 'Issued',
            quantity: qty,
            previousStock: previous,
            updatedStock: previous - qty,
            supplier: locked.supplier,
            location: locked.location,
            processedBy: body.issuedBy || null,
            notes: `Issued to ${body.employeeName || ''}`.trim(),
            createdBy: +user.userId,
            updatedBy: +user.userId,
          }),
        );
        return savedAlloc;
      });

      return { ...errorCode.SUCCESS, data: { id: allocation.allocationCode } };
    } catch (err) {
      if (String((err as Error)?.message) === 'INSUFFICIENT_STOCK') {
        return { ...errorCode.VALIDATION_ERROR, message: 'Insufficient stock' };
      }
      if (String((err as Error)?.message) === 'NOT_FOUND') return errorCode.NOT_FOUND;
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async updateAllocationStatus(user: IUserInfo, id: string, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row =
        (await this.allocRepo.findOne({ where: { id: +id || -1, deletedAt: IsNull() } })) ||
        (await this.allocRepo.findOne({ where: { allocationCode: id, deletedAt: IsNull() } }));
      if (!row) return errorCode.NOT_FOUND;

      // Full field edit (Assets-like) when not only flipping status.
      const hasFieldEdit =
        body.employeeName !== undefined ||
        body.customer !== undefined ||
        body.company !== undefined ||
        body.jobSite !== undefined ||
        body.quantity !== undefined ||
        body.size !== undefined ||
        body.issueDate !== undefined ||
        body.issuedBy !== undefined ||
        body.conditionAtIssue !== undefined ||
        body.acknowledgement !== undefined ||
        body.replacementDue !== undefined;
      if (hasFieldEdit) {
        if (body.employeeName !== undefined) {
          row.employeeName = String(body.employeeName || '').trim() || row.employeeName;
        }
        if (body.employeeId !== undefined) row.employeeId = body.employeeId || null;
        if (body.customer !== undefined || body.company !== undefined) {
          row.company = String(body.customer || body.company || '').trim() || null;
        }
        if (body.jobSite !== undefined) row.jobSite = body.jobSite || null;
        if (body.quantity !== undefined && Number(body.quantity) > 0) {
          row.quantity = Number(body.quantity);
        }
        if (body.size !== undefined) row.size = body.size || null;
        if (body.issueDate !== undefined) row.issueDate = body.issueDate || null;
        if (body.issuedBy !== undefined) row.issuedBy = body.issuedBy || null;
        if (body.conditionAtIssue !== undefined) {
          row.conditionAtIssue = body.conditionAtIssue || null;
        }
        if (body.acknowledgement !== undefined) {
          row.acknowledgement = body.acknowledgement || null;
        }
        if (body.replacementDue !== undefined) {
          row.replacementDue = body.replacementDue || null;
        }
        if (body.returnDate !== undefined) row.returnDate = body.returnDate || null;
        if (body.status !== undefined) row.status = String(body.status || row.status);
        row.updatedBy = +user.userId;
        await this.allocRepo.save(row);
        return { ...errorCode.SUCCESS, data: { id: row.allocationCode, dbId: row.id } };
      }

      const nextStatus = String(body.status || row.status);
      const prev = row.status;
      row.status = nextStatus;
      row.returnDate = body.returnDate || row.returnDate;
      row.updatedBy = +user.userId;
      await this.allocRepo.save(row);

      // Returning stock when moving from Issued -> Returned
      if (prev === 'Issued' && nextStatus === 'Returned') {
        const movementCode = await this.nextCode('MOV', 'movementCode', this.moveRepo);
        await this.itemsRepo.manager.transaction(async (manager) => {
          const locked = await manager.findOne(PpeItem, {
            where: { id: row.ppeItemId, deletedAt: IsNull() },
            lock: { mode: 'pessimistic_write' },
          });
          if (!locked) return;
          const previous = locked.total - locked.issued;
          locked.issued = Math.max(0, locked.issued - row.quantity);
          locked.updatedBy = +user.userId;
          await manager.save(locked);
          await manager.save(
            manager.create(PpeMovement, {
              movementCode,
              ppeItemId: locked.id!,
              itemName: locked.name,
              movementDate: body.returnDate || new Date().toISOString().slice(0, 10),
              type: 'Returned',
              quantity: row.quantity,
              previousStock: previous,
              updatedStock: locked.total - locked.issued,
              location: locked.location,
              processedBy: body.processedBy || row.issuedBy,
              notes: `Returned from ${row.employeeName}`,
              createdBy: +user.userId,
              updatedBy: +user.userId,
            }),
          );
        });
      }
      // Lost / Damaged: reduce issued and total (write-off)
      if (prev === 'Issued' && (nextStatus === 'Lost' || nextStatus === 'Damaged')) {
        const movementCode = await this.nextCode('MOV', 'movementCode', this.moveRepo);
        await this.itemsRepo.manager.transaction(async (manager) => {
          const locked = await manager.findOne(PpeItem, {
            where: { id: row.ppeItemId, deletedAt: IsNull() },
            lock: { mode: 'pessimistic_write' },
          });
          if (!locked) return;
          const previous = locked.total;
          locked.issued = Math.max(0, locked.issued - row.quantity);
          locked.total = Math.max(locked.issued, locked.total - row.quantity);
          if (nextStatus === 'Damaged') locked.condition = 'Damaged';
          locked.updatedBy = +user.userId;
          await manager.save(locked);
          await manager.save(
            manager.create(PpeMovement, {
              movementCode,
              ppeItemId: locked.id!,
              itemName: locked.name,
              movementDate: new Date().toISOString().slice(0, 10),
              type: 'Disposed',
              quantity: row.quantity,
              previousStock: previous,
              updatedStock: locked.total,
              location: locked.location,
              processedBy: body.processedBy || row.issuedBy,
              notes: `${nextStatus}: ${row.employeeName}`,
              createdBy: +user.userId,
              updatedBy: +user.userId,
            }),
          );
        });
      }
      return errorCode.SUCCESS;
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteAllocation(user: IUserInfo, id: string) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row =
        (await this.allocRepo.findOne({ where: { id: +id || -1, deletedAt: IsNull() } })) ||
        (await this.allocRepo.findOne({ where: { allocationCode: id, deletedAt: IsNull() } }));
      if (!row) return errorCode.NOT_FOUND;
      await this.itemsRepo.manager.transaction(async (manager) => {
        if (row.status === 'Issued') {
          const locked = await manager.findOne(PpeItem, {
            where: { id: row.ppeItemId, deletedAt: IsNull() },
            lock: { mode: 'pessimistic_write' },
          });
          if (locked) {
            locked.issued = Math.max(0, locked.issued - row.quantity);
            locked.updatedBy = +user.userId;
            await manager.save(locked);
          }
        }
        row.deletedAt = new Date();
        row.updatedBy = +user.userId;
        await manager.save(row);
      });
      return { ...errorCode.SUCCESS, data: { id: row.allocationCode, dbId: row.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createInspection(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const item = await this.findItem(body.ppeItemId || body.itemId || body.item);
      if (!item) return errorCode.NOT_FOUND;
      const inspection = await this.inspectRepo.save(
        this.inspectRepo.create({
          inspectionCode: await this.nextCode('INS', 'inspectionCode', this.inspectRepo),
          ppeItemId: item.id!,
          itemName: item.name,
          serial: body.serial || item.serial,
          assignedEmployee: body.assignedEmployee || null,
          jobSite: body.jobSite || null,
          inspectionDate: body.date || null,
          inspectionType: body.type || 'Routine',
          inspector: body.inspector || null,
          condition: body.condition || item.condition,
          checklist: body.checklist || null,
          defects: body.defects || null,
          correctiveActions: body.correctiveActions || null,
          photos: body.photos || null,
          nextDate: body.next || null,
          result: body.result || null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
        }),
      );
      if (body.condition) {
        item.condition = String(body.condition);
        item.updatedBy = +user.userId;
        await this.itemsRepo.save(item);
      }
      return { ...errorCode.SUCCESS, data: { id: inspection.inspectionCode } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createMovement(user: IUserInfo, body: any) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const item = await this.findItem(body.ppeItemId || body.itemId || body.item);
      if (!item) return errorCode.NOT_FOUND;
      const qty = Number(body.quantity) || 0;
      const type = String(body.type || '');
      const direction = String(body.direction || ''); // Increase | Decrease for Adjusted
      const adjustInventoryOnly = Boolean(
        body.adjustInventoryOnly ?? body.inventoryOnly ?? false,
      );
      let delta = 0;
      if (type === 'Received' || type === 'Returned') delta = qty;
      else if (type === 'Issued' || type === 'Disposed' || type === 'Transferred') delta = -qty;
      else if (type === 'Adjusted') delta = direction === 'Decrease' ? -qty : qty;
      else return { ...errorCode.VALIDATION_ERROR, message: 'Invalid movement type' };

      // Block Issued stock movements that would double-count against open allocations.
      // Allocations already increase `issued` (available = total - issued). Cutting `total`
      // for the same physical issue would drop available twice.
      if (type === 'Issued' && !adjustInventoryOnly) {
        const openAllocCount = await this.allocRepo.count({
          where: {
            ppeItemId: item.id!,
            status: 'Issued',
            deletedAt: IsNull(),
          },
        });
        if (openAllocCount > 0 || item.issued > 0) {
          return {
            ...errorCode.VALIDATION_ERROR,
            message:
              'Use Allocations to issue PPE to employees. A Stock Movement of type Issued also reduces inventory and would double-count available stock. Tick “Adjust inventory only” only for warehouse adjustments with no employee allocation.',
          };
        }
      }

      const movementCode = await this.nextCode('MOV', 'movementCode', this.moveRepo);
      const movement = await this.itemsRepo.manager.transaction(async (manager) => {
        const locked = await manager.findOne(PpeItem, {
          where: { id: item.id!, deletedAt: IsNull() },
          lock: { mode: 'pessimistic_write' },
        });
        if (!locked) throw new Error('NOT_FOUND');
        const previous = locked.total;
        const updated = previous + delta;
        if (updated < locked.issued) {
          throw new Error('INSUFFICIENT_AVAILABLE');
        }
        locked.total = updated;
        locked.updatedBy = +user.userId;
        await manager.save(locked);
        return manager.save(
          manager.create(PpeMovement, {
            movementCode,
            ppeItemId: locked.id!,
            itemName: locked.name,
            movementDate: body.date || new Date().toISOString().slice(0, 10),
            type,
            quantity: qty,
            previousStock: previous,
            updatedStock: updated,
            supplier: body.supplier || locked.supplier,
            location: body.location || locked.location,
            processedBy: body.processedBy || null,
            invoice: body.invoice || null,
            notes: body.notes || null,
            createdBy: +user.userId,
            updatedBy: +user.userId,
          }),
        );
      });

      return { ...errorCode.SUCCESS, data: { id: movement.movementCode } };
    } catch (err) {
      if (String((err as Error)?.message) === 'INSUFFICIENT_AVAILABLE') {
        return { ...errorCode.VALIDATION_ERROR, message: 'Insufficient available stock' };
      }
      if (String((err as Error)?.message) === 'NOT_FOUND') return errorCode.NOT_FOUND;
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  private async findItem(ref: any): Promise<PpeItem | null> {
    if (ref == null || ref === '') return null;
    if (typeof ref === 'number' || /^\d+$/.test(String(ref))) {
      return this.itemsRepo.findOne({ where: { id: +ref, deletedAt: IsNull() } });
    }
    const byCode = await this.itemsRepo.findOne({ where: { ppeCode: String(ref), deletedAt: IsNull() } });
    if (byCode) return byCode;
    return this.itemsRepo.findOne({ where: { name: String(ref), deletedAt: IsNull() } });
  }

  async listCategories(user: IUserInfo, query?: { companyId?: string }) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const companyId = Number(query?.companyId) || 0;
      const qb = this.categoryRepo
        .createQueryBuilder('c')
        .where('c.deletedAt IS NULL')
        .andWhere('c.isActive = true')
        .orderBy('c.name', 'ASC');
      if (companyId > 0) {
        qb.andWhere('(c.companyId IS NULL OR c.companyId = :companyId)', { companyId });
      } else {
        qb.andWhere('c.companyId IS NULL');
      }
      const rows = await qb.getMany();
      return {
        ...errorCode.SUCCESS,
        data: { count: rows.length, rows, names: rows.map((row) => row.name) },
      };
    } catch (error) {
      this.logger?.error?.(error);
      return errorCode.EXCEPTION;
    }
  }

  async createCategory(
    user: IUserInfo,
    body: { name?: string; description?: string; iconKey?: string; companyId?: number | null },
  ) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const name = String(body?.name || '').trim();
      if (!name) return errorCode.VALIDATION_ERROR;
      const companyId =
        body?.companyId != null && Number(body.companyId) > 0 ? +body.companyId : null;
      const existing = await this.categoryRepo
        .createQueryBuilder('c')
        .where('c.deletedAt IS NULL')
        .andWhere('LOWER(c.name) = LOWER(:name)', { name })
        .andWhere(
          companyId ? 'c.companyId = :companyId' : 'c.companyId IS NULL',
          companyId ? { companyId } : {},
        )
        .getOne();
      if (existing) return errorCode.NAME_EXIST;
      const saved = await this.categoryRepo.save(
        this.categoryRepo.create({
          name,
          description: String(body?.description || '').trim() || null,
          iconKey: String(body?.iconKey || '').trim() || null,
          companyId,
          organisationId: null,
          isActive: true,
          deletedAt: null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger?.error?.(error);
      return errorCode.EXCEPTION;
    }
  }

  async updateCategory(
    user: IUserInfo,
    id: number,
    body: { name?: string; description?: string; iconKey?: string; isActive?: boolean },
  ) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepo.findOne({ where: { id: +id, deletedAt: IsNull() } });
      if (!row) return errorCode.NOT_FOUND;
      const prevName = row.name;
      if (body?.name != null) {
        const name = String(body.name || '').trim();
        if (!name) return errorCode.VALIDATION_ERROR;
        const clash = await this.categoryRepo
          .createQueryBuilder('c')
          .where('c.deletedAt IS NULL')
          .andWhere('c.id <> :id', { id: +id })
          .andWhere('LOWER(c.name) = LOWER(:name)', { name })
          .andWhere(
            row.companyId != null ? 'c.companyId = :companyId' : 'c.companyId IS NULL',
            row.companyId != null ? { companyId: row.companyId } : {},
          )
          .getOne();
        if (clash) return errorCode.NAME_EXIST;
        row.name = name;
      }
      if (body?.description !== undefined) {
        row.description = String(body.description || '').trim() || null;
      }
      if (body?.iconKey !== undefined) {
        row.iconKey = String(body.iconKey || '').trim() || null;
      }
      if (body?.isActive !== undefined) row.isActive = !!body.isActive;
      row.updatedBy = +user.userId;
      row.updatedAt = new Date();
      const saved = await this.categoryRepo.save(row);
      if (prevName !== saved.name) {
        await this.itemsRepo
          .createQueryBuilder()
          .update(PpeItem)
          .set({ category: saved.name, updatedBy: +user.userId, updatedAt: new Date() })
          .where('category_id = :id OR LOWER(TRIM(category)) = LOWER(:prev)', {
            id: saved.id,
            prev: prevName,
          })
          .execute();
      }
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger?.error?.(error);
      return errorCode.EXCEPTION;
    }
  }

  async removeCategory(user: IUserInfo, id: number) {
    try {
      if (!this.assertAdmin(user)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepo.findOne({ where: { id: +id, deletedAt: IsNull() } });
      if (!row) return errorCode.NOT_FOUND;
      const inUse = await this.itemsRepo
        .createQueryBuilder('p')
        .where('p.deletedAt IS NULL')
        .andWhere('(p.categoryId = :id OR LOWER(TRIM(p.category)) = LOWER(:name))', {
          id: +id,
          name: row.name,
        })
        .getCount();
      if (inUse > 0) return errorCode.CAN_NOT_DELETED;
      row.deletedAt = new Date();
      row.isActive = false;
      row.updatedBy = +user.userId;
      row.updatedAt = new Date();
      await this.categoryRepo.save(row);
      return errorCode.SUCCESS;
    } catch (error) {
      this.logger?.error?.(error);
      return errorCode.EXCEPTION;
    }
  }
}
