import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';
import { Asset } from './entities/asset.entity';
import { AssetAllocation } from './entities/asset-allocation.entity';
import { AssetInspection } from './entities/asset-inspection.entity';
import { AssetLifecycle } from './entities/asset-lifecycle.entity';
import { AssetMaintenance } from './entities/asset-maintenance.entity';
import { AssetMovement } from './entities/asset-movement.entity';

@Injectable()
export class AssetsOpsService {
  constructor(
    @InjectRepository(Asset)
    private readonly assetsRepo: Repository<Asset>,
    @InjectRepository(AssetMaintenance)
    private readonly maintenanceRepo: Repository<AssetMaintenance>,
    @InjectRepository(AssetInspection)
    private readonly inspectionRepo: Repository<AssetInspection>,
    @InjectRepository(AssetAllocation)
    private readonly allocationRepo: Repository<AssetAllocation>,
    @InjectRepository(AssetMovement)
    private readonly movementRepo: Repository<AssetMovement>,
    @InjectRepository(AssetLifecycle)
    private readonly lifecycleRepo: Repository<AssetLifecycle>,
    @Inject('winston') private readonly logger: Logger,
  ) {}

  private isAdmin(user: IUserInfo) {
    return +user.type === userType.ADMIN;
  }

  private isCustomer(user: IUserInfo) {
    return +user.type === userType.CUSTOMER;
  }

  /** Staff intentionally excluded from Asset Management. */
  private canView(user: IUserInfo) {
    return this.isAdmin(user) || this.isCustomer(user);
  }

  private canMutate(user: IUserInfo) {
    return this.isAdmin(user);
  }

  private customerCompanyId(user: IUserInfo): number {
    return Number(user.companyId) || 0;
  }

  private async visibleAssetIdsForCustomer(user: IUserInfo): Promise<number[]> {
    const companyId = this.customerCompanyId(user);
    if (!companyId) return [];
    const rows = await this.assetsRepo.find({
      where: {
        companyId,
        clientVisible: true,
        deletedAt: IsNull(),
      },
      select: ['id'],
    });
    return rows.map((row) => +row.id!).filter((id) => Number.isFinite(id) && id > 0);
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
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }

  private async resolveAsset(body: any, user: IUserInfo): Promise<Asset | null> {
    const rawId = body.assetDbId || body.assetId || body.dbId;
    let asset: Asset | null = null;
    if (rawId && Number.isFinite(+rawId) && +rawId > 0) {
      asset = await this.assetsRepo.findOne({ where: { id: +rawId, deletedAt: IsNull() } });
    }
    if (!asset) {
      const code = String(body.assetCode || body.assetTag || body.assetId || '').trim();
      if (code) {
        asset = await this.assetsRepo.findOne({
          where: { assetTag: code, deletedAt: IsNull() },
        });
      }
    }
    if (!asset) {
      const name = String(body.assetName || '').trim();
      if (name) {
        asset = await this.assetsRepo.findOne({ where: { name, deletedAt: IsNull() } });
      }
    }
    if (!asset) return null;
    if (this.isAdmin(user)) return asset;
    if (!this.isCustomer(user)) return null;
    if (!asset.clientVisible) return null;
    if (+asset.companyId !== this.customerCompanyId(user)) return null;
    return asset;
  }

  private stripCosts<T extends Record<string, any>>(row: T, forCustomer: boolean): T {
    if (!forCustomer) return row;
    const copy = { ...row };
    delete copy.labourCost;
    delete copy.partsCost;
    delete copy.totalCost;
    delete copy.purchaseCost;
    delete copy.bookValue;
    delete copy.replacementCost;
    delete copy.annualMaintenance;
    delete copy.totalLifecycle;
    delete copy.capitalBudget;
    delete copy.residualValue;
    return copy;
  }

  private async findOpsByCode<T extends { id?: number }>(
    repo: Repository<T>,
    codeField: string,
    key: string,
  ): Promise<T | null> {
    const code = String(key || '').trim();
    if (!code) return null;
    const where: any[] = [{ [codeField]: code, deletedAt: IsNull() }];
    if (Number.isFinite(+code) && +code > 0) {
      where.push({ id: +code, deletedAt: IsNull() });
    }
    return repo.findOne({ where });
  }

  private async softDeleteOps(
    user: IUserInfo,
    repo: Repository<any>,
    codeField: string,
    key: string,
  ) {
    if (!this.canMutate(user)) return errorCode.FORBIDDEN;
    const existing = await this.findOpsByCode(repo, codeField, key);
    if (!existing) return errorCode.NOT_FOUND;
    existing.deletedAt = new Date();
    existing.updatedBy = +user.userId;
    await repo.save(existing);
    return { ...errorCode.SUCCESS, data: { id: existing[codeField], dbId: existing.id } };
  }

  /** Staff assigned to the customer company sites (optionally one job site). */
  async staffOptions(user: IUserInfo, query: any = {}) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      if (this.isCustomer(user)) return errorCode.FORBIDDEN;
      const companyId = Number(query.companyId) || 0;
      const companyName = String(query.companyName || query.customer || '').trim();
      const siteName = String(query.siteName || query.jobSite || '').trim();
      if (!companyId && !companyName) {
        return { ...errorCode.SUCCESS, data: [] };
      }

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
        const rows: { id: number; name: string }[] = await this.allocationRepo.manager.query(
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
          .map((row) => ({
            id: String(row.id),
            name: String(row.name || '').trim(),
          }))
          .filter((row) => row.id && row.name);
      };

      let data = await run(true);
      // Sample / free-text job sites (e.g. "Main depot") are not real sites — fall back to all staff on the customer.
      if (!data.length && siteName) {
        data = await run(false);
      }

      return { ...errorCode.SUCCESS, data };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  /** Job sites linked to a customer company (for allocation picker). */
  async siteOptions(user: IUserInfo, query: any = {}) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      if (this.isCustomer(user)) return errorCode.FORBIDDEN;
      const companyId = Number(query.companyId) || 0;
      const companyName = String(query.companyName || query.customer || '').trim();
      if (!companyId && !companyName) {
        return { ...errorCode.SUCCESS, data: [] };
      }
      const params: any[] = [];
      let where = '1=1';
      if (companyId > 0) {
        params.push(companyId);
        where += ` AND (si.company_id = $${params.length} OR cc.company_id = $${params.length})`;
      } else {
        params.push(companyName);
        where += ` AND LOWER(COALESCE(NULLIF(TRIM(co.name), ''), NULLIF(TRIM(co2.name), ''), '')) = LOWER($${params.length})`;
      }
      const rows: { name: string }[] = await this.allocationRepo.manager.query(
        `SELECT DISTINCT TRIM(s.name) AS name
         FROM sites s
         INNER JOIN site_items si ON si.site_id = s.id
         LEFT JOIN customer_companies co ON co.id = si.company_id
         LEFT JOIN customers cc ON cc.user_id = si.customer_id
         LEFT JOIN customer_companies co2 ON co2.id = cc.company_id
         WHERE ${where}
           AND s.deleted_at IS NULL
           AND TRIM(s.name) <> ''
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

  private async backfillAllocationCustomers() {
    try {
      await this.allocationRepo.manager.query(
        `UPDATE asset_allocations
         SET customer = company
         WHERE deleted_at IS NULL
           AND company IS NOT NULL
           AND TRIM(company) <> ''
           AND (customer IS NULL OR TRIM(customer) = '')`,
      );
    } catch {
      /* ignore */
    }
  }

  /** Align leftover hardcoded sample people/sites to live customer staff/sites. */
  private async syncDynamicPeopleAndSites(user: IUserInfo) {
    try {
      const companies: { id: number; name: string }[] = await this.allocationRepo.manager.query(
        `SELECT id, name FROM customer_companies ORDER BY id ASC LIMIT 1`,
      );
      const company = companies?.[0];
      if (!company?.id) return;
      const companyId = +company.id;
      const companyName = String(company.name || '').trim();
      if (!companyName) return;

      const siteRows: { name: string }[] = await this.allocationRepo.manager.query(
        `SELECT DISTINCT TRIM(s.name) AS name
         FROM sites s
         INNER JOIN site_items si ON si.site_id = s.id
         LEFT JOIN customers cc ON cc.user_id = si.customer_id
         WHERE (si.company_id = $1 OR cc.company_id = $1)
           AND s.deleted_at IS NULL
           AND TRIM(s.name) <> ''
         ORDER BY 1 ASC
         LIMIT 1`,
        [companyId],
      );
      const primarySite = String(siteRows?.[0]?.name || '').trim();
      const staffRows: { name: string }[] = await this.allocationRepo.manager.query(
        `SELECT DISTINCT COALESCE(NULLIF(TRIM(u.full_name), ''), u.username, u.email) AS name
         FROM site_item_staffs sis
         INNER JOIN site_items si ON si.id = sis.site_item_id
         INNER JOIN users u ON u.id = sis.staff_id AND u.status <> 4
         LEFT JOIN customers cc ON cc.user_id = si.customer_id
         WHERE (si.company_id = $1 OR cc.company_id = $1)
         ORDER BY 1 ASC
         LIMIT 1`,
        [companyId],
      );
      const primaryStaff = String(staffRows?.[0]?.name || '').trim();
      if (!primarySite || !primaryStaff) return;
      const issuer = String(user.fullName || user.username || '').trim() || primaryStaff;

      await this.allocationRepo.manager.query(
        `UPDATE asset_allocations
         SET employee_name = CASE
               WHEN employee_name IS NULL OR TRIM(employee_name) = ''
                 OR LOWER(TRIM(employee_name)) IN ('alex nguyen', 'adam kay', 'sample tech', 'depot tech')
               THEN $1 ELSE employee_name END,
             job_site = CASE
               WHEN job_site IS NULL OR TRIM(job_site) = ''
                 OR LOWER(TRIM(job_site)) IN ('main depot', 'council depot', 'tree services yard')
               THEN $2 ELSE job_site END,
             company = COALESCE(NULLIF(TRIM(company), ''), $3),
             customer = COALESCE(NULLIF(TRIM(customer), ''), $3),
             issued_by = CASE
               WHEN issued_by IS NULL OR TRIM(issued_by) = '' OR LOWER(TRIM(issued_by)) = 'admin'
               THEN $4 ELSE issued_by END,
             updated_by = $5,
             updated_at = NOW()
         WHERE deleted_at IS NULL`,
        [primaryStaff, primarySite, companyName, issuer, +user.userId],
      );
      await this.assetsRepo.manager.query(
        `UPDATE assets
         SET site_name = CASE
               WHEN site_name IS NULL OR TRIM(site_name) = ''
                 OR LOWER(TRIM(site_name)) IN (
                   'main depot', 'council depot', 'tree services yard', 'annandale community centre'
                 )
               THEN $1 ELSE site_name END,
             company_name = COALESCE(NULLIF(TRIM(company_name), ''), $2),
             updated_by = $3,
             updated_at = NOW()
         WHERE deleted_at IS NULL
           AND company_id = $4`,
        [primarySite, companyName, +user.userId, companyId],
      );
    } catch {
      /* ignore */
    }
  }

  async bootstrap(user: IUserInfo) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      if (this.isAdmin(user)) {
        await this.backfillAllocationCustomers();
        await this.syncDynamicPeopleAndSites(user);
      }
      const forCustomer = this.isCustomer(user);
      let assetIds: number[] | null = null;
      if (forCustomer) {
        assetIds = await this.visibleAssetIdsForCustomer(user);
        if (!assetIds.length) {
          return {
            ...errorCode.SUCCESS,
            data: {
              maintenance: [],
              inspections: [],
              allocations: [],
              movements: [],
              lifecycle: [],
            },
          };
        }
      }

      const whereBase = assetIds
        ? { deletedAt: IsNull(), assetId: In(assetIds) }
        : { deletedAt: IsNull() };

      const [maintenance, inspections, allocations, movements, lifecycle] = await Promise.all([
        this.maintenanceRepo.find({ where: whereBase as any, order: { id: 'DESC' } }),
        this.inspectionRepo.find({ where: whereBase as any, order: { id: 'DESC' } }),
        forCustomer
          ? Promise.resolve([])
          : this.allocationRepo.find({ where: whereBase as any, order: { id: 'DESC' } }),
        forCustomer
          ? Promise.resolve([])
          : this.movementRepo.find({ where: whereBase as any, order: { id: 'DESC' } }),
        this.lifecycleRepo.find({ where: whereBase as any, order: { id: 'DESC' } }),
      ]);

      return {
        ...errorCode.SUCCESS,
        data: {
          maintenance: maintenance.map((row) =>
            this.stripCosts(
              {
                id: row.maintenanceCode,
                dbId: row.id,
                assetId: row.assetCode || String(row.assetId),
                assetDbId: row.assetId,
                assetName: row.assetName,
                type: row.type,
                description: row.description || '',
                scheduledDate: row.scheduledDate || '',
                completedDate: row.completedDate || '',
                technician: row.technician || '',
                provider: row.provider || '',
                labourCost: row.labourCost != null ? String(row.labourCost) : '',
                partsCost: row.partsCost != null ? String(row.partsCost) : '',
                totalCost: row.totalCost != null ? String(row.totalCost) : '',
                checklist: row.checklist || '',
                photos: row.photos || '',
                documents: row.documents || '',
                nextDate: row.nextDate || '',
                status: row.status,
              },
              forCustomer,
            ),
          ),
          inspections: inspections.map((row) => ({
            id: row.inspectionCode,
            dbId: row.id,
            assetId: row.assetCode || String(row.assetId),
            assetDbId: row.assetId,
            assetName: row.assetName,
            type: row.inspectionType || '',
            date: row.inspectionDate || '',
            inspector: row.inspector || '',
            checklist: row.checklist || '',
            condition: row.condition || '',
            defects: row.defects || '',
            risk: row.risk || '',
            actions: row.actions || '',
            photos: row.photos || '',
            nextInspection: row.nextInspection || '',
            result: row.result || '',
            signature: row.signature || '',
          })),
          allocations: allocations.map((row) => ({
            id: row.allocationCode,
            dbId: row.id,
            assetId: row.assetCode || String(row.assetId),
            assetDbId: row.assetId,
            assetName: row.assetName,
            employeeName: row.employeeName,
            company: row.company || '',
            customer: row.customer || row.company || '',
            jobSite: row.jobSite || '',
            allocationDate: row.allocationDate || '',
            expectedReturn: row.expectedReturn || '',
            actualReturn: row.actualReturn || '',
            conditionAtIssue: row.conditionAtIssue || '',
            conditionAtReturn: row.conditionAtReturn || '',
            issuedBy: row.issuedBy || '',
            acknowledgement: row.acknowledgement || '',
            status: row.status,
          })),
          movements: movements.map((row) => ({
            id: row.movementCode,
            dbId: row.id,
            assetId: row.assetCode || String(row.assetId),
            assetDbId: row.assetId,
            assetName: row.assetName,
            type: row.type,
            fromLocation: row.fromLocation || '',
            toLocation: row.toLocation || '',
            fromCustodian: row.fromCustodian || '',
            toCustodian: row.toCustodian || '',
            date: row.movementDate || '',
            authorisedBy: row.authorisedBy || '',
            reason: row.reason || '',
            notes: row.notes || '',
          })),
          lifecycle: lifecycle.map((row) =>
            this.stripCosts(
              {
                id: row.lifecycleCode,
                dbId: row.id,
                assetId: row.assetCode || String(row.assetId),
                assetDbId: row.assetId,
                assetName: row.assetName,
                purchaseCost: row.purchaseCost != null ? String(row.purchaseCost) : '',
                bookValue: row.bookValue != null ? String(row.bookValue) : '',
                replacementCost: row.replacementCost != null ? String(row.replacementCost) : '',
                usefulLife: row.usefulLife || '',
                remainingLife: row.remainingLife || '',
                annualMaintenance: row.annualMaintenance != null ? String(row.annualMaintenance) : '',
                totalLifecycle: row.totalLifecycle != null ? String(row.totalLifecycle) : '',
                condition: row.condition || '',
                criticality: row.criticality || '',
                priority: row.priority || '',
                plannedYear: row.plannedYear || '',
                capitalBudget: row.capitalBudget != null ? String(row.capitalBudget) : '',
                disposalDate: row.disposalDate || '',
                disposalMethod: row.disposalMethod || '',
                residualValue: row.residualValue != null ? String(row.residualValue) : '',
              },
              forCustomer,
            ),
          ),
        },
      };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createMaintenance(user: IUserInfo, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const asset = await this.resolveAsset(body, user);
      if (!asset) return errorCode.NOT_FOUND;
      const labour = body.labourCost != null && body.labourCost !== '' ? String(body.labourCost) : null;
      const parts = body.partsCost != null && body.partsCost !== '' ? String(body.partsCost) : null;
      const total =
        body.totalCost != null && body.totalCost !== ''
          ? String(body.totalCost)
          : String((Number(labour || 0) || 0) + (Number(parts || 0) || 0));
      const saved = await this.maintenanceRepo.save(
        this.maintenanceRepo.create({
          maintenanceCode: await this.nextCode('MNT', 'maintenanceCode', this.maintenanceRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          type: body.type || 'Preventive',
          description: body.description || null,
          scheduledDate: body.scheduledDate || null,
          completedDate: body.completedDate || null,
          technician: body.technician || null,
          provider: body.provider || null,
          labourCost: labour,
          partsCost: parts,
          totalCost: total,
          checklist: body.checklist || null,
          photos: body.photos || null,
          documents: body.documents || null,
          nextDate: body.nextDate || null,
          status: body.status || 'Scheduled',
          companyId: asset.companyId || null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
        }),
      );
      return { ...errorCode.SUCCESS, data: { id: saved.maintenanceCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createInspection(user: IUserInfo, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const asset = await this.resolveAsset(body, user);
      if (!asset) return errorCode.NOT_FOUND;
      const saved = await this.inspectionRepo.save(
        this.inspectionRepo.create({
          inspectionCode: await this.nextCode('INS', 'inspectionCode', this.inspectionRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          inspectionType: body.type || null,
          inspectionDate: body.date || null,
          inspector: body.inspector || null,
          checklist: body.checklist || null,
          condition: body.condition || null,
          defects: body.defects || null,
          risk: body.risk || null,
          actions: body.actions || null,
          photos: body.photos || null,
          nextInspection: body.nextInspection || null,
          result: body.result || null,
          signature: body.signature || null,
          companyId: asset.companyId || null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
        }),
      );
      return { ...errorCode.SUCCESS, data: { id: saved.inspectionCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createAllocation(user: IUserInfo, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const asset = await this.resolveAsset(body, user);
      if (!asset) return errorCode.NOT_FOUND;
      const employeeName = String(body.employeeName || '').trim();
      if (!employeeName) {
        return { ...errorCode.VALIDATION_ERROR, message: 'Employee is required' };
      }
      const saved = await this.allocationRepo.save(
        this.allocationRepo.create({
          allocationCode: await this.nextCode('ALC', 'allocationCode', this.allocationRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          employeeName,
          company: body.company || asset.companyName || null,
          customer: body.customer || asset.companyName || null,
          jobSite: body.jobSite || asset.siteName || null,
          allocationDate: body.allocationDate || null,
          expectedReturn: body.expectedReturn || null,
          actualReturn: body.actualReturn || null,
          conditionAtIssue: body.conditionAtIssue || null,
          conditionAtReturn: body.conditionAtReturn || null,
          issuedBy: body.issuedBy || null,
          acknowledgement: body.acknowledgement || null,
          status: body.status || 'Assigned',
          companyId: asset.companyId || null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
        }),
      );
      return { ...errorCode.SUCCESS, data: { id: saved.allocationCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async updateAllocation(user: IUserInfo, code: string, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const existing = await this.findOpsByCode(this.allocationRepo, 'allocationCode', code);
      if (!existing) return errorCode.NOT_FOUND;
      const employeeName = String(body.employeeName ?? existing.employeeName ?? '').trim();
      if (!employeeName) {
        return { ...errorCode.VALIDATION_ERROR, message: 'Employee is required' };
      }
      const asset =
        body.assetDbId || body.assetId || body.assetCode
          ? await this.resolveAsset(body, user)
          : null;
      if (asset) {
        existing.assetId = asset.id!;
        existing.assetCode = asset.assetTag || null;
        existing.assetName = asset.name;
        existing.companyId = asset.companyId || existing.companyId;
        if (!body.customer && !existing.customer) {
          existing.customer = asset.companyName || existing.company || null;
        }
        if (!body.company && !existing.company) {
          existing.company = asset.companyName || null;
        }
      }
      existing.employeeName = employeeName;
      if (body.company !== undefined) existing.company = body.company || null;
      if (body.customer !== undefined) {
        existing.customer = body.customer || existing.company || null;
      } else if (!existing.customer && existing.company) {
        existing.customer = existing.company;
      }
      if (body.jobSite !== undefined) existing.jobSite = body.jobSite || null;
      if (body.allocationDate !== undefined) existing.allocationDate = body.allocationDate || null;
      if (body.expectedReturn !== undefined) existing.expectedReturn = body.expectedReturn || null;
      if (body.actualReturn !== undefined) existing.actualReturn = body.actualReturn || null;
      if (body.conditionAtIssue !== undefined) {
        existing.conditionAtIssue = body.conditionAtIssue || null;
      }
      if (body.conditionAtReturn !== undefined) {
        existing.conditionAtReturn = body.conditionAtReturn || null;
      }
      if (body.issuedBy !== undefined) existing.issuedBy = body.issuedBy || null;
      if (body.acknowledgement !== undefined) {
        existing.acknowledgement = body.acknowledgement || null;
      }
      if (body.status !== undefined) existing.status = body.status || existing.status;
      existing.updatedBy = +user.userId;
      const saved = await this.allocationRepo.save(existing);
      return { ...errorCode.SUCCESS, data: { id: saved.allocationCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteAllocation(user: IUserInfo, code: string) {
    try {
      return await this.softDeleteOps(user, this.allocationRepo, 'allocationCode', code);
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async updateMaintenance(user: IUserInfo, code: string, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const existing = await this.findOpsByCode(this.maintenanceRepo, 'maintenanceCode', code);
      if (!existing) return errorCode.NOT_FOUND;
      const asset =
        body.assetDbId || body.assetId || body.assetCode
          ? await this.resolveAsset(body, user)
          : null;
      if (asset) {
        existing.assetId = asset.id!;
        existing.assetCode = asset.assetTag || null;
        existing.assetName = asset.name;
        existing.companyId = asset.companyId || existing.companyId;
      }
      if (body.type !== undefined) existing.type = body.type || existing.type;
      if (body.description !== undefined) existing.description = body.description || null;
      if (body.scheduledDate !== undefined) existing.scheduledDate = body.scheduledDate || null;
      if (body.completedDate !== undefined) existing.completedDate = body.completedDate || null;
      if (body.technician !== undefined) existing.technician = body.technician || null;
      if (body.provider !== undefined) existing.provider = body.provider || null;
      if (body.labourCost !== undefined) {
        existing.labourCost =
          body.labourCost != null && body.labourCost !== '' ? String(body.labourCost) : null;
      }
      if (body.partsCost !== undefined) {
        existing.partsCost =
          body.partsCost != null && body.partsCost !== '' ? String(body.partsCost) : null;
      }
      if (body.totalCost !== undefined) {
        existing.totalCost =
          body.totalCost != null && body.totalCost !== ''
            ? String(body.totalCost)
            : String((Number(existing.labourCost || 0) || 0) + (Number(existing.partsCost || 0) || 0));
      }
      if (body.checklist !== undefined) existing.checklist = body.checklist || null;
      if (body.photos !== undefined) existing.photos = body.photos || null;
      if (body.documents !== undefined) existing.documents = body.documents || null;
      if (body.nextDate !== undefined) existing.nextDate = body.nextDate || null;
      if (body.status !== undefined) existing.status = body.status || existing.status;
      existing.updatedBy = +user.userId;
      const saved = await this.maintenanceRepo.save(existing);
      return { ...errorCode.SUCCESS, data: { id: saved.maintenanceCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteMaintenance(user: IUserInfo, code: string) {
    try {
      return await this.softDeleteOps(user, this.maintenanceRepo, 'maintenanceCode', code);
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async updateInspection(user: IUserInfo, code: string, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const existing = await this.findOpsByCode(this.inspectionRepo, 'inspectionCode', code);
      if (!existing) return errorCode.NOT_FOUND;
      const asset =
        body.assetDbId || body.assetId || body.assetCode
          ? await this.resolveAsset(body, user)
          : null;
      if (asset) {
        existing.assetId = asset.id!;
        existing.assetCode = asset.assetTag || null;
        existing.assetName = asset.name;
        existing.companyId = asset.companyId || existing.companyId;
      }
      if (body.type !== undefined) existing.inspectionType = body.type || null;
      if (body.date !== undefined) existing.inspectionDate = body.date || null;
      if (body.inspector !== undefined) existing.inspector = body.inspector || null;
      if (body.checklist !== undefined) existing.checklist = body.checklist || null;
      if (body.condition !== undefined) existing.condition = body.condition || null;
      if (body.defects !== undefined) existing.defects = body.defects || null;
      if (body.risk !== undefined) existing.risk = body.risk || null;
      if (body.actions !== undefined) existing.actions = body.actions || null;
      if (body.photos !== undefined) existing.photos = body.photos || null;
      if (body.nextInspection !== undefined) existing.nextInspection = body.nextInspection || null;
      if (body.result !== undefined) existing.result = body.result || null;
      if (body.signature !== undefined) existing.signature = body.signature || null;
      existing.updatedBy = +user.userId;
      const saved = await this.inspectionRepo.save(existing);
      return { ...errorCode.SUCCESS, data: { id: saved.inspectionCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteInspection(user: IUserInfo, code: string) {
    try {
      return await this.softDeleteOps(user, this.inspectionRepo, 'inspectionCode', code);
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async createMovement(user: IUserInfo, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const asset = await this.resolveAsset(body, user);
      if (!asset) return errorCode.NOT_FOUND;
      const saved = await this.movementRepo.save(
        this.movementRepo.create({
          movementCode: await this.nextCode('MOV', 'movementCode', this.movementRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          type: body.type || 'Transferred',
          fromLocation: body.fromLocation || asset.locationDetail || null,
          toLocation: body.toLocation || null,
          fromCustodian: body.fromCustodian || null,
          toCustodian: body.toCustodian || null,
          movementDate: body.date || null,
          authorisedBy: body.authorisedBy || null,
          reason: body.reason || null,
          notes: body.notes || null,
          companyId: asset.companyId || null,
          createdBy: +user.userId,
          updatedBy: +user.userId,
        }),
      );
      if (body.toLocation) {
        asset.locationDetail = String(body.toLocation);
        asset.updatedBy = +user.userId;
        await this.assetsRepo.save(asset);
      }
      return { ...errorCode.SUCCESS, data: { id: saved.movementCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async updateMovement(user: IUserInfo, code: string, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const existing = await this.findOpsByCode(this.movementRepo, 'movementCode', code);
      if (!existing) return errorCode.NOT_FOUND;
      const asset =
        body.assetDbId || body.assetId || body.assetCode
          ? await this.resolveAsset(body, user)
          : null;
      if (asset) {
        existing.assetId = asset.id!;
        existing.assetCode = asset.assetTag || null;
        existing.assetName = asset.name;
        existing.companyId = asset.companyId || existing.companyId;
      }
      if (body.type !== undefined) existing.type = body.type || existing.type;
      if (body.fromLocation !== undefined) existing.fromLocation = body.fromLocation || null;
      if (body.toLocation !== undefined) existing.toLocation = body.toLocation || null;
      if (body.fromCustodian !== undefined) existing.fromCustodian = body.fromCustodian || null;
      if (body.toCustodian !== undefined) existing.toCustodian = body.toCustodian || null;
      if (body.date !== undefined) existing.movementDate = body.date || null;
      if (body.authorisedBy !== undefined) existing.authorisedBy = body.authorisedBy || null;
      if (body.reason !== undefined) existing.reason = body.reason || null;
      if (body.notes !== undefined) existing.notes = body.notes || null;
      existing.updatedBy = +user.userId;
      const saved = await this.movementRepo.save(existing);
      if (body.toLocation && asset) {
        asset.locationDetail = String(body.toLocation);
        asset.updatedBy = +user.userId;
        await this.assetsRepo.save(asset);
      }
      return { ...errorCode.SUCCESS, data: { id: saved.movementCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async deleteMovement(user: IUserInfo, code: string) {
    try {
      return await this.softDeleteOps(user, this.movementRepo, 'movementCode', code);
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async saveLifecycle(user: IUserInfo, body: any) {
    try {
      if (!this.canMutate(user)) return errorCode.FORBIDDEN;
      const asset = await this.resolveAsset(body, user);
      if (!asset) return errorCode.NOT_FOUND;
      let row = await this.lifecycleRepo.findOne({
        where: { assetId: asset.id!, deletedAt: IsNull() },
      });
      if (!row) {
        row = this.lifecycleRepo.create({
          lifecycleCode: await this.nextCode('LFC', 'lifecycleCode', this.lifecycleRepo),
          assetId: asset.id!,
          createdBy: +user.userId,
        });
      }
      Object.assign(row, {
        assetCode: asset.assetTag || null,
        assetName: asset.name,
        purchaseCost: body.purchaseCost != null && body.purchaseCost !== '' ? String(body.purchaseCost) : null,
        bookValue: body.bookValue != null && body.bookValue !== '' ? String(body.bookValue) : null,
        replacementCost:
          body.replacementCost != null && body.replacementCost !== '' ? String(body.replacementCost) : null,
        usefulLife: body.usefulLife || null,
        remainingLife: body.remainingLife || null,
        annualMaintenance:
          body.annualMaintenance != null && body.annualMaintenance !== ''
            ? String(body.annualMaintenance)
            : null,
        totalLifecycle:
          body.totalLifecycle != null && body.totalLifecycle !== '' ? String(body.totalLifecycle) : null,
        condition: body.condition || null,
        criticality: body.criticality || null,
        priority: body.priority || null,
        plannedYear: body.plannedYear || null,
        capitalBudget:
          body.capitalBudget != null && body.capitalBudget !== '' ? String(body.capitalBudget) : null,
        disposalDate: body.disposalDate || null,
        disposalMethod: body.disposalMethod || null,
        residualValue:
          body.residualValue != null && body.residualValue !== '' ? String(body.residualValue) : null,
        companyId: asset.companyId || null,
        updatedBy: +user.userId,
      });
      const saved = await this.lifecycleRepo.save(row);
      return { ...errorCode.SUCCESS, data: { id: saved.lifecycleCode, dbId: saved.id } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async report(user: IUserInfo, reportKey: string) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      const forCustomer = this.isCustomer(user);
      const assetIds = forCustomer ? await this.visibleAssetIdsForCustomer(user) : null;
      if (forCustomer && (!assetIds || !assetIds.length)) {
        return { ...errorCode.SUCCESS, data: { title: 'Asset Report', rows: [] } };
      }

      const scopeWhere = assetIds
        ? { deletedAt: IsNull(), assetId: In(assetIds) }
        : { deletedAt: IsNull() };
      const key = String(reportKey || '').toLowerCase();

      if (key.includes('maintenance')) {
        const rows = await this.maintenanceRepo.find({
          where: scopeWhere as any,
          order: { id: 'DESC' },
        });
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'Maintenance Report',
            rows: forCustomer ? rows.map((r) => this.stripCosts({ ...r }, true)) : rows,
          },
        };
      }
      if (key.includes('inspection')) {
        const rows = await this.inspectionRepo.find({
          where: scopeWhere as any,
          order: { id: 'DESC' },
        });
        return { ...errorCode.SUCCESS, data: { title: 'Inspection Report', rows } };
      }
      if (key.includes('allocation')) {
        if (forCustomer) return errorCode.FORBIDDEN;
        const rows = await this.allocationRepo.find({
          where: scopeWhere as any,
          order: { id: 'DESC' },
        });
        return { ...errorCode.SUCCESS, data: { title: 'Asset Allocation Report', rows } };
      }
      if (key.includes('movement')) {
        if (forCustomer) return errorCode.FORBIDDEN;
        const rows = await this.movementRepo.find({
          where: scopeWhere as any,
          order: { id: 'DESC' },
        });
        return { ...errorCode.SUCCESS, data: { title: 'Asset Movement Report', rows } };
      }
      if (key.includes('lifecycle') || key.includes('replacement') || key.includes('capital')) {
        const rows = await this.lifecycleRepo.find({
          where: scopeWhere as any,
          order: { id: 'DESC' },
        });
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'Asset Lifecycle Report',
            rows: forCustomer ? rows.map((r) => this.stripCosts({ ...r }, true)) : rows,
          },
        };
      }

      const assetWhere = forCustomer
        ? {
            deletedAt: IsNull(),
            companyId: this.customerCompanyId(user),
            clientVisible: true,
          }
        : { deletedAt: IsNull() };
      const rows = await this.assetsRepo.find({ where: assetWhere as any, order: { id: 'ASC' } });
      return { ...errorCode.SUCCESS, data: { title: 'Asset Register Report', rows } };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }
}
