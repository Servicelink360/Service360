import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { allowSampleSeed } from '../helpers/sample-seed';
import { convertReportLayoutPdf } from '../helpers/util';
import { IUserInfo } from '../interfaces/IUserInfo';
import { Asset } from './entities/asset.entity';
import { AssetAllocation } from './entities/asset-allocation.entity';
import { AssetInspection } from './entities/asset-inspection.entity';
import { AssetLifecycle } from './entities/asset-lifecycle.entity';
import { AssetMaintenance } from './entities/asset-maintenance.entity';
import { AssetMovement } from './entities/asset-movement.entity';

type Filters = {
  companyId?: number;
  siteId?: number;
  ownershipType?: string;
  ownershipScope?: string;
  category?: string;
  condition?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  reportType?: string;
};

@Injectable()
export class AssetsAnalyticsService {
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

  private canView(user: IUserInfo) {
    return this.isAdmin(user) || this.isCustomer(user);
  }

  private canViewFinancials(user: IUserInfo) {
    return this.isAdmin(user);
  }

  private customerCompanyId(user: IUserInfo) {
    return Number(user.companyId) || 0;
  }

  private today() {
    return new Date().toISOString().slice(0, 10);
  }

  private num(v: any) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  private normalizeCondition(raw?: string | null) {
    const c = String(raw || '').trim().toLowerCase();
    if (c === 'excellent' || c === 'new') return 'Excellent';
    if (c === 'good') return 'Good';
    if (c === 'fair') return 'Fair';
    if (c === 'poor' || c === 'critical') return 'Poor';
    if (c === 'unserviceable') return 'Unserviceable';
    return raw ? String(raw) : 'Unknown';
  }

  private applyAssetFilters(qb: any, user: IUserInfo, filters: Filters, alias = 'assets') {
    qb.andWhere(`${alias}.deleted_at IS NULL`);
    if (this.isCustomer(user)) {
      qb.andWhere(`${alias}.company_id = :customerCompanyId`, {
        customerCompanyId: this.customerCompanyId(user),
      });
      qb.andWhere(`${alias}.client_visible = true`);
    } else if (filters.companyId) {
      qb.andWhere(`${alias}.company_id = :companyId`, { companyId: +filters.companyId });
    }
    if (filters.siteId) qb.andWhere(`${alias}.site_id = :siteId`, { siteId: +filters.siteId });
    if (filters.category) {
      qb.andWhere(`${alias}.category ILIKE :category`, {
        category: `%${String(filters.category).trim()}%`,
      });
    }
    if (filters.condition) {
      qb.andWhere(`LOWER(${alias}.condition) = :condition`, {
        condition: String(filters.condition).trim().toLowerCase(),
      });
    }
    if (filters.status) {
      qb.andWhere(`LOWER(${alias}.status) = :status`, {
        status: String(filters.status).trim().toLowerCase(),
      });
    }
    if (this.isAdmin(user)) {
      const scope = String(filters.ownershipScope || 'all').trim().toLowerCase();
      if (scope === 'internal') {
        qb.andWhere(`${alias}.ownership_type = :ownershipType`, { ownershipType: 'internal' });
      } else if (scope === 'client') {
        qb.andWhere(`${alias}.ownership_type <> :ownershipType`, { ownershipType: 'internal' });
      }
      if (filters.ownershipType) {
        qb.andWhere(`${alias}.ownership_type = :ownershipTypeExact`, {
          ownershipTypeExact: String(filters.ownershipType).trim().toLowerCase(),
        });
      }
    }
    return qb;
  }

  private async scopedAssetIds(user: IUserInfo, filters: Filters): Promise<number[]> {
    const qb = this.assetsRepo.createQueryBuilder('assets').select('assets.id', 'id');
    this.applyAssetFilters(qb, user, filters);
    const rows = await qb.getRawMany();
    return rows.map((r) => +r.id).filter((id) => Number.isFinite(id) && id > 0);
  }

  private inPeriod(dateStr: string | null | undefined, filters: Filters) {
    if (!dateStr) return !filters.fromDate && !filters.toDate;
    const d = String(dateStr).slice(0, 10);
    if (filters.fromDate && d < String(filters.fromDate).slice(0, 10)) return false;
    if (filters.toDate && d > String(filters.toDate).slice(0, 10)) return false;
    return true;
  }

  private async nextOpsCode(prefix: string, column: string, repo: Repository<any>) {
    const rows = await repo
      .createQueryBuilder('r')
      .select(`r.${column}`, 'code')
      .orderBy('r.id', 'DESC')
      .limit(20)
      .getRawMany();
    let max = 0;
    for (const row of rows) {
      const num = Number(String(row.code || '').replace(/\D/g, ''));
      if (Number.isFinite(num)) max = Math.max(max, num);
    }
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }

  /** Live customer company + its job sites + assigned staff (no hardcoded names). */
  private async resolveCustomerContext(preferredCompanyId?: number) {
    const companies: { id: number; name: string }[] = preferredCompanyId
      ? await this.assetsRepo.manager.query(
          `SELECT id, name FROM customer_companies WHERE id = $1 LIMIT 1`,
          [preferredCompanyId],
        )
      : await this.assetsRepo.manager.query(
          `SELECT id, name FROM customer_companies ORDER BY id ASC LIMIT 1`,
        );
    const company = companies?.[0];
    if (!company?.id) return null;

    const companyId = +company.id;
    const companyName = String(company.name || '').trim();
    if (!companyName) return null;

    const siteRows: { name: string }[] = await this.assetsRepo.manager.query(
      `SELECT DISTINCT TRIM(s.name) AS name
       FROM sites s
       INNER JOIN site_items si ON si.site_id = s.id
       LEFT JOIN customer_companies co ON co.id = si.company_id
       LEFT JOIN customers cc ON cc.user_id = si.customer_id
       LEFT JOIN customer_companies co2 ON co2.id = cc.company_id
       WHERE (si.company_id = $1 OR cc.company_id = $1)
         AND s.deleted_at IS NULL
         AND TRIM(s.name) <> ''
       ORDER BY 1 ASC
       LIMIT 50`,
      [companyId],
    );
    const sites = (siteRows || []).map((r) => String(r.name || '').trim()).filter(Boolean);

    const staffRows: { id: number; name: string }[] = await this.assetsRepo.manager.query(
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
      primaryStaff: staff[0]?.name || '',
      secondaryStaff: staff[1]?.name || staff[0]?.name || '',
    };
  }

  private addDays(isoDate: string, days: number) {
    const d = new Date(`${isoDate}T00:00:00`);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  /** Rewrite leftover hardcoded sample people/sites onto live customer data. */
  private async syncDynamicAllocationFields(user: IUserInfo) {
    const ctx = await this.resolveCustomerContext();
    if (!ctx?.primaryStaff || !ctx.primarySite) return;
    const issuer = String(user.fullName || user.username || '').trim() || ctx.primaryStaff;
    try {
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
        [ctx.primaryStaff, ctx.primarySite, ctx.companyName, issuer, +user.userId],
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
        [ctx.primarySite, ctx.companyName, +user.userId, ctx.companyId],
      );
    } catch {
      /* ignore */
    }
  }

  /** Seed demo asset + ops rows for admin when the register is empty. */
  private async ensureSampleData(user: IUserInfo) {
    if (!this.isAdmin(user)) return;
    const existing = await this.assetsRepo.count({ where: { deletedAt: IsNull() } });
    if (existing > 0) {
      await this.syncDynamicAllocationFields(user);
      if (allowSampleSeed()) await this.ensureSampleOps(user);
      return;
    }
    if (!allowSampleSeed()) return;

    const ctx = await this.resolveCustomerContext();
    if (!ctx) return;

    const { companyId, companyName, primarySite, secondarySite, primaryStaff, secondaryStaff } =
      ctx;
    if (!primarySite || !primaryStaff) return;

    const userId = +user.userId;
    const today = this.today();
    const issuer = String(user.fullName || user.username || '').trim() || primaryStaff;
    const siteA = primarySite;
    const siteB = secondarySite || primarySite;
    const staffA = primaryStaff;
    const staffB = secondaryStaff || primaryStaff;

    const samples = [
      {
        name: 'Floor Scrubber',
        assetTag: 'AST-SAMPLE-001',
        category: 'Cleaning Equipment',
        ownershipType: 'internal',
        clientVisible: false,
        status: 'active',
        siteName: siteA,
        locationDetail: siteA,
        manufacturer: 'Nilfisk',
        model: 'SC500',
        serialNumber: 'NF-SC500-001',
        condition: 'good',
        installDate: '2023-03-20',
        warrantyExpiry: '2026-03-15',
        purchaseCost: '12500',
        replacementCost: '14000',
        usefulLife: '10',
        remainingLife: '7',
        priority: 'Medium',
        plannedYear: '2029',
      },
      {
        name: 'Ride-on Mower',
        assetTag: 'AST-SAMPLE-002',
        category: 'Grounds Equipment',
        ownershipType: 'internal',
        clientVisible: false,
        status: 'active',
        siteName: siteB,
        locationDetail: siteB,
        manufacturer: 'John Deere',
        model: 'X350',
        serialNumber: 'JD-X350-002',
        condition: 'good',
        installDate: '2022-09-12',
        warrantyExpiry: '2025-09-10',
        purchaseCost: '8900',
        replacementCost: '9500',
        usefulLife: '8',
        remainingLife: '4',
        priority: 'Medium',
        plannedYear: '2028',
      },
      {
        name: 'Air Conditioning Unit',
        assetTag: 'AST-SAMPLE-003',
        category: 'HVAC & Mechanical',
        ownershipType: 'client',
        clientVisible: true,
        status: 'maintenance',
        siteName: siteA,
        locationDetail: siteA,
        manufacturer: 'Daikin',
        model: 'FTXM50',
        serialNumber: 'DK-FTXM-003',
        condition: 'fair',
        installDate: '2019-11-20',
        warrantyExpiry: '2024-11-05',
        purchaseCost: '6200',
        replacementCost: '7500',
        usefulLife: '12',
        remainingLife: '5',
        priority: 'High',
        plannedYear: '2027',
      },
      {
        name: 'Pressure Washer',
        assetTag: 'AST-SAMPLE-004',
        category: 'Cleaning Equipment',
        ownershipType: 'internal',
        clientVisible: false,
        status: 'active',
        siteName: siteA,
        locationDetail: siteA,
        manufacturer: 'Karcher',
        model: 'HD 7/15',
        serialNumber: 'KA-HD715-004',
        condition: 'excellent',
        installDate: '2024-01-22',
        warrantyExpiry: '2027-01-20',
        purchaseCost: '2100',
        replacementCost: '2400',
        usefulLife: '7',
        remainingLife: '6',
        priority: 'Low',
        plannedYear: '2030',
      },
      {
        name: 'Chainsaw',
        assetTag: 'AST-SAMPLE-005',
        category: 'Arboriculture Equipment',
        ownershipType: 'internal',
        clientVisible: false,
        status: 'retired',
        siteName: siteB,
        locationDetail: siteB,
        manufacturer: 'Stihl',
        model: 'MS 261',
        serialNumber: 'ST-MS261-005',
        condition: 'poor',
        installDate: '2021-05-08',
        warrantyExpiry: '2023-05-08',
        purchaseCost: '1450',
        replacementCost: '1600',
        usefulLife: '6',
        remainingLife: '0',
        priority: 'Urgent',
        plannedYear: '2026',
      },
      {
        name: 'Commercial Van',
        assetTag: 'AST-SAMPLE-006',
        category: 'Vehicles & Fleet',
        ownershipType: 'internal',
        clientVisible: false,
        status: 'active',
        siteName: siteA,
        locationDetail: siteA,
        manufacturer: 'Toyota',
        model: 'HiAce',
        serialNumber: 'TY-HA-006',
        condition: 'fair',
        installDate: '2020-02-01',
        warrantyExpiry: '2023-02-01',
        purchaseCost: '42000',
        replacementCost: '65000',
        usefulLife: '10',
        remainingLife: '3',
        priority: 'High',
        plannedYear: '2027',
      },
    ];

    const savedAssets: Asset[] = [];
    for (const sample of samples) {
      const asset = await this.assetsRepo.save(
        this.assetsRepo.create({
          name: sample.name,
          assetTag: sample.assetTag,
          category: sample.category,
          ownershipType: sample.ownershipType,
          clientVisible: sample.clientVisible,
          ownerCompanyId: companyId,
          status: sample.status,
          companyId,
          companyName,
          siteName: sample.siteName,
          locationDetail: sample.locationDetail,
          manufacturer: sample.manufacturer,
          model: sample.model,
          serialNumber: sample.serialNumber,
          installDate: sample.installDate,
          warrantyExpiry: sample.warrantyExpiry,
          condition: sample.condition,
          notes: '',
          attachFiles: '[]',
          createdBy: userId,
          updatedBy: userId,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        }),
      );
      savedAssets.push(asset);

      await this.lifecycleRepo.save(
        this.lifecycleRepo.create({
          lifecycleCode: await this.nextOpsCode('LFC', 'lifecycleCode', this.lifecycleRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          purchaseCost: sample.purchaseCost,
          bookValue: sample.purchaseCost,
          replacementCost: sample.replacementCost,
          usefulLife: sample.usefulLife,
          remainingLife: sample.remainingLife,
          annualMaintenance: '450',
          totalLifecycle: String(this.num(sample.purchaseCost) + 450 * this.num(sample.usefulLife)),
          condition: this.normalizeCondition(sample.condition),
          criticality: sample.priority === 'Urgent' || sample.priority === 'High' ? 'High' : 'Medium',
          priority: sample.priority,
          plannedYear: sample.plannedYear,
          capitalBudget: sample.replacementCost,
          companyId,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }

    const byTag = (tag: string) => savedAssets.find((a) => a.assetTag === tag)!;
    const scrubber = byTag('AST-SAMPLE-001');
    const mower = byTag('AST-SAMPLE-002');
    const hvac = byTag('AST-SAMPLE-003');
    const washer = byTag('AST-SAMPLE-004');
    const saw = byTag('AST-SAMPLE-005');

    const maintenanceSeed = [
      {
        asset: scrubber,
        type: 'Preventive',
        description: 'Routine service',
        scheduledDate: this.addDays(today, -18),
        completedDate: this.addDays(today, -18),
        status: 'Completed',
        labourCost: '180',
        partsCost: '95',
        technician: staffA,
      },
      {
        asset: mower,
        type: 'Preventive',
        description: 'Engine service',
        scheduledDate: this.addDays(today, -12),
        completedDate: this.addDays(today, -12),
        status: 'Completed',
        labourCost: '220',
        partsCost: '140',
        technician: staffB,
      },
      {
        asset: hvac,
        type: 'Reactive',
        description: 'Filter replacement and compressor check',
        scheduledDate: this.addDays(today, -8),
        completedDate: null,
        status: 'In Progress',
        labourCost: '320',
        partsCost: '180',
        technician: staffA,
      },
      {
        asset: washer,
        type: 'Preventive',
        description: 'Pump service',
        scheduledDate: this.addDays(today, -6),
        completedDate: null,
        status: 'Scheduled',
        labourCost: '150',
        partsCost: '80',
        technician: staffA,
      },
      {
        asset: saw,
        type: 'Emergency',
        description: 'Tagged out pending repair',
        scheduledDate: this.addDays(today, -29),
        completedDate: null,
        status: 'Scheduled',
        labourCost: '90',
        partsCost: '60',
        technician: staffB,
      },
    ];

    for (const row of maintenanceSeed) {
      const labour = this.num(row.labourCost);
      const parts = this.num(row.partsCost);
      await this.maintenanceRepo.save(
        this.maintenanceRepo.create({
          maintenanceCode: await this.nextOpsCode('MNT', 'maintenanceCode', this.maintenanceRepo),
          assetId: row.asset.id!,
          assetCode: row.asset.assetTag || null,
          assetName: row.asset.name,
          type: row.type,
          description: row.description,
          scheduledDate: row.scheduledDate,
          completedDate: row.completedDate,
          technician: row.technician,
          provider: companyName,
          labourCost: String(labour),
          partsCost: String(parts),
          totalCost: String(labour + parts),
          status: row.status,
          nextDate: row.status === 'Completed' ? this.addDays(today, 180) : null,
          companyId,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }

    await this.inspectionRepo.save(
      this.inspectionRepo.create({
        inspectionCode: await this.nextOpsCode('INS', 'inspectionCode', this.inspectionRepo),
        assetId: saw.id!,
        assetCode: saw.assetTag || null,
        assetName: saw.name,
        inspectionType: 'Safety',
        inspectionDate: this.addDays(today, -29),
        inspector: staffB,
        condition: 'Poor',
        defects: 'Unsafe for use',
        risk: 'High',
        actions: 'Tag out and repair or replace',
        nextInspection: this.addDays(today, 30),
        result: 'Failed',
        companyId,
        createdBy: userId,
        updatedBy: userId,
      }),
    );

    await this.inspectionRepo.save(
      this.inspectionRepo.create({
        inspectionCode: await this.nextOpsCode('INS', 'inspectionCode', this.inspectionRepo),
        assetId: scrubber.id!,
        assetCode: scrubber.assetTag || null,
        assetName: scrubber.name,
        inspectionType: 'Routine',
        inspectionDate: this.addDays(today, -45),
        inspector: staffA,
        condition: 'Good',
        defects: '',
        risk: 'Low',
        actions: 'Continue scheduled service',
        nextInspection: this.addDays(today, 90),
        result: 'Passed',
        companyId,
        createdBy: userId,
        updatedBy: userId,
      }),
    );

    await this.movementRepo.save(
      this.movementRepo.create({
        movementCode: await this.nextOpsCode('MOV', 'movementCode', this.movementRepo),
        assetId: mower.id!,
        assetCode: mower.assetTag || null,
        assetName: mower.name,
        type: 'Transferred',
        fromLocation: siteA,
        toLocation: siteB,
        fromCustodian: staffA,
        toCustodian: staffB,
        movementDate: this.addDays(today, -60),
        authorisedBy: issuer,
        reason: `Site allocation for ${companyName}`,
        companyId,
        createdBy: userId,
        updatedBy: userId,
      }),
    );

    await this.allocationRepo.save(
      this.allocationRepo.create({
        allocationCode: await this.nextOpsCode('ALC', 'allocationCode', this.allocationRepo),
        assetId: scrubber.id!,
        assetCode: scrubber.assetTag || null,
        assetName: scrubber.name,
        employeeName: staffA,
        company: companyName,
        customer: companyName,
        jobSite: siteA,
        allocationDate: today,
        expectedReturn: this.addDays(today, 15),
        conditionAtIssue: 'Good',
        issuedBy: issuer,
        acknowledgement: 'Signed',
        status: 'Assigned',
        companyId,
        createdBy: userId,
        updatedBy: userId,
      }),
    );
  }

  private async ensureSampleOps(user: IUserInfo) {
    const assets = await this.assetsRepo.find({
      where: { deletedAt: IsNull() },
      order: { id: 'ASC' },
      take: 5,
    });
    if (!assets.length) return;
    const userId = +user.userId;
    const ctx = await this.resolveCustomerContext(+assets[0].companyId! || undefined);
    const staffName = ctx?.primaryStaff || String(user.fullName || user.username || '').trim();
    const staffAlt = ctx?.secondaryStaff || staffName;
    if (!staffName) return;
    const today = this.today();

    const maintCount = await this.maintenanceRepo.count({ where: { deletedAt: IsNull() } });
    if (!maintCount) {
      for (let i = 0; i < Math.min(assets.length, 4); i++) {
        const asset = assets[i];
        const scheduled = this.addDays(today, -(20 - i * 3));
        await this.maintenanceRepo.save(
          this.maintenanceRepo.create({
            maintenanceCode: await this.nextOpsCode('MNT', 'maintenanceCode', this.maintenanceRepo),
            assetId: asset.id!,
            assetCode: asset.assetTag || null,
            assetName: asset.name,
            type: i === 2 ? 'Reactive' : 'Preventive',
            description: i === 2 ? 'Investigate fault' : 'Routine service',
            scheduledDate: scheduled,
            completedDate: i < 2 ? scheduled : null,
            technician: i % 2 === 0 ? staffName : staffAlt,
            labourCost: '150',
            partsCost: '75',
            totalCost: '225',
            status: i < 2 ? 'Completed' : i === 2 ? 'In Progress' : 'Scheduled',
            companyId: asset.companyId,
            createdBy: userId,
            updatedBy: userId,
          }),
        );
      }
    }

    const inspectCount = await this.inspectionRepo.count({ where: { deletedAt: IsNull() } });
    if (!inspectCount) {
      const primary = assets[0];
      const secondary = assets[Math.min(1, assets.length - 1)];
      await this.inspectionRepo.save(
        this.inspectionRepo.create({
          inspectionCode: await this.nextOpsCode('INS', 'inspectionCode', this.inspectionRepo),
          assetId: primary.id!,
          assetCode: primary.assetTag || null,
          assetName: primary.name,
          inspectionType: 'Routine',
          inspectionDate: this.addDays(today, -45),
          inspector: staffName,
          condition: 'Good',
          defects: '',
          risk: 'Low',
          actions: 'Continue scheduled service',
          nextInspection: this.addDays(today, 90),
          result: 'Passed',
          companyId: primary.companyId,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
      if (secondary?.id && secondary.id !== primary.id) {
        await this.inspectionRepo.save(
          this.inspectionRepo.create({
            inspectionCode: await this.nextOpsCode('INS', 'inspectionCode', this.inspectionRepo),
            assetId: secondary.id!,
            assetCode: secondary.assetTag || null,
            assetName: secondary.name,
            inspectionType: 'Safety',
            inspectionDate: this.addDays(today, -29),
            inspector: staffAlt,
            condition: 'Fair',
            defects: 'Wear approaching service limit',
            risk: 'Medium',
            actions: 'Schedule follow-up',
            nextInspection: this.addDays(today, 30),
            result: 'Requires Attention',
            companyId: secondary.companyId,
            createdBy: userId,
            updatedBy: userId,
          }),
        );
      }
    }

    const allocCount = await this.allocationRepo.count({ where: { deletedAt: IsNull() } });
    if (!allocCount && ctx?.primarySite) {
      const asset = assets[0];
      await this.allocationRepo.save(
        this.allocationRepo.create({
          allocationCode: await this.nextOpsCode('ALC', 'allocationCode', this.allocationRepo),
          assetId: asset.id!,
          assetCode: asset.assetTag || null,
          assetName: asset.name,
          employeeName: staffName,
          company: ctx.companyName,
          customer: ctx.companyName,
          jobSite: ctx.primarySite,
          allocationDate: today,
          expectedReturn: this.addDays(today, 15),
          conditionAtIssue: 'Good',
          issuedBy: String(user.fullName || user.username || '').trim() || staffName,
          acknowledgement: 'Signed',
          status: 'Assigned',
          companyId: asset.companyId || ctx.companyId,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
  }

  async overview(user: IUserInfo, filters: Filters = {}) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      await this.ensureSampleData(user);
      const assets = await this.applyAssetFilters(
        this.assetsRepo.createQueryBuilder('assets'),
        user,
        filters,
      ).getMany();
      const assetIds = assets.map((a) => +a.id!).filter(Boolean);
      const today = this.today();

      const [maintenance, inspections, lifecycle] = await Promise.all([
        assetIds.length
          ? this.maintenanceRepo
              .createQueryBuilder('m')
              .where('m.deleted_at IS NULL')
              .andWhere('m.asset_id IN (:...ids)', { ids: assetIds })
              .getMany()
          : Promise.resolve([] as AssetMaintenance[]),
        assetIds.length
          ? this.inspectionRepo
              .createQueryBuilder('i')
              .where('i.deleted_at IS NULL')
              .andWhere('i.asset_id IN (:...ids)', { ids: assetIds })
              .getMany()
          : Promise.resolve([] as AssetInspection[]),
        assetIds.length
          ? this.lifecycleRepo
              .createQueryBuilder('l')
              .where('l.deleted_at IS NULL')
              .andWhere('l.asset_id IN (:...ids)', { ids: assetIds })
              .getMany()
          : Promise.resolve([] as AssetLifecycle[]),
      ]);

      const conditionBuckets: Record<string, number> = {
        Excellent: 0,
        Good: 0,
        Fair: 0,
        Poor: 0,
        Unserviceable: 0,
        Unknown: 0,
      };
      for (const a of assets) {
        const key = this.normalizeCondition(a.condition);
        conditionBuckets[key] = (conditionBuckets[key] || 0) + 1;
      }

      const maintenanceOverdue = maintenance.filter((m) => {
        const status = String(m.status || '').toLowerCase();
        if (status === 'completed' || status === 'cancelled') return false;
        return !!m.scheduledDate && m.scheduledDate < today;
      }).length;

      const inspectionsOverdue = inspections.filter((i) => {
        return !!i.nextInspection && i.nextInspection < today;
      }).length;

      const outOfService = assets.filter((a) => {
        const s = String(a.status || '').toLowerCase();
        return s === 'retired' || s.includes('out');
      }).length;

      let totalAssetValue: number | null = null;
      let replacementBudget: number | null = null;
      const monthlySpend: { month: string; total: number }[] = [];
      const capitalByYear: { year: string; total: number }[] = [];

      if (this.canViewFinancials(user)) {
        totalAssetValue = lifecycle.reduce(
          (sum, row) => sum + (this.num(row.bookValue) || this.num(row.purchaseCost)),
          0,
        );
        replacementBudget = lifecycle.reduce((sum, row) => sum + this.num(row.capitalBudget), 0);

        const monthMap = new Map<string, number>();
        for (const m of maintenance) {
          const d = m.completedDate || m.scheduledDate;
          if (!d || !this.inPeriod(d, filters)) continue;
          const month = String(d).slice(0, 7);
          monthMap.set(month, (monthMap.get(month) || 0) + this.num(m.totalCost));
        }
        for (const [month, total] of Array.from(monthMap.entries()).sort()) {
          monthlySpend.push({ month, total });
        }

        const yearMap = new Map<string, number>();
        for (const l of lifecycle) {
          const year = String(l.plannedYear || '').trim();
          if (!year) continue;
          yearMap.set(year, (yearMap.get(year) || 0) + this.num(l.replacementCost || l.capitalBudget));
        }
        for (const [year, total] of Array.from(yearMap.entries()).sort()) {
          capitalByYear.push({ year, total });
        }
      }

      const scheduled = maintenance.filter((m) =>
        ['scheduled', 'in progress', 'completed'].includes(String(m.status || '').toLowerCase()),
      ).length;
      const completed = maintenance.filter(
        (m) => String(m.status || '').toLowerCase() === 'completed',
      ).length;
      const inProgress = maintenance.filter((m) =>
        String(m.status || '').toLowerCase().includes('progress'),
      ).length;

      return {
        ...errorCode.SUCCESS,
        data: {
          summary: {
            totalAssets: assets.length,
            totalAssetValue,
            maintenanceOverdue,
            inspectionsOverdue,
            outOfService,
            replacementBudget,
            operational: assets.filter((a) => String(a.status || '').toLowerCase() === 'active')
              .length,
          },
          conditionOverview: Object.entries(conditionBuckets)
            .filter(([k, v]) => k !== 'Unknown' || v > 0)
            .map(([label, count]) => ({ label, count })),
          monthlyMaintenanceExpenditure: monthlySpend,
          capitalForecast: capitalByYear,
          maintenancePerformance: {
            scheduled,
            completed,
            inProgress,
            overdue: maintenanceOverdue,
            completionRate: scheduled ? Math.round((completed / scheduled) * 1000) / 10 : null,
          },
          financialsVisible: this.canViewFinancials(user),
        },
      };
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  async report(user: IUserInfo, filters: Filters = {}) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      await this.ensureSampleData(user);
      const type = String(filters.reportType || 'inventory').toLowerCase();
      const financial = this.canViewFinancials(user);
      const assetIds = await this.scopedAssetIds(user, filters);
      const assets = assetIds.length
        ? await this.assetsRepo
            .createQueryBuilder('assets')
            .where('assets.id IN (:...ids)', { ids: assetIds })
            .orderBy('assets.name', 'ASC')
            .getMany()
        : [];
      const today = this.today();

      const loadRelated = async <T>(repo: Repository<T>): Promise<T[]> => {
        if (!assetIds.length) return [];
        return repo
          .createQueryBuilder('r')
          .where('r.deleted_at IS NULL')
          .andWhere('r.asset_id IN (:...ids)', { ids: assetIds })
          .orderBy('r.id', 'DESC')
          .getMany();
      };

      if (type === 'inventory' || type === 'condition') {
        const rows = assets.map((a) => ({
          id: +a.id!,
          assetId: a.assetTag || `AST-${a.id}`,
          name: a.name,
          category: a.category,
          serialNumber: a.serialNumber,
          ownership: a.ownershipType,
          company: a.companyName,
          site: a.siteName,
          location: a.locationDetail,
          condition: this.normalizeCondition(a.condition),
          status: a.status,
          warrantyExpiry: a.warrantyExpiry,
          notes: type === 'condition' ? a.notes : undefined,
        }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: type === 'condition' ? 'Asset Condition Report' : 'Asset Inventory Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns:
              type === 'condition'
                ? ['assetId', 'name', 'condition', 'status', 'site', 'notes']
                : [
                    'assetId',
                    'name',
                    'category',
                    'serialNumber',
                    'ownership',
                    'company',
                    'site',
                    'location',
                    'condition',
                    'status',
                  ],
            rows,
          },
        };
      }

      if (type === 'maintenance' || type === 'fault') {
        const rows = (await loadRelated(this.maintenanceRepo))
          .filter((m) => this.inPeriod(m.scheduledDate || m.completedDate, filters))
          .filter((m) =>
            type === 'fault'
              ? /reactive|emergency|fault/i.test(String(m.type || ''))
              : true,
          )
          .map((m) => ({
            id: +m.assetId!,
            recordId: +m.id!,
            assetId: m.assetCode || String(m.assetId),
            assetName: m.assetName,
            name: m.assetName,
            type: m.type,
            description: m.description,
            dueDate: m.scheduledDate,
            completedDate: m.completedDate,
            status: m.status,
            technician: m.technician,
            labourCost: financial ? m.labourCost : undefined,
            partsCost: financial ? m.partsCost : undefined,
            totalCost: financial ? m.totalCost : undefined,
            overdue:
              m.scheduledDate &&
              m.scheduledDate < today &&
              !/completed|cancelled/i.test(String(m.status || '')),
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: type === 'fault' ? 'Asset Fault Report' : 'Maintenance Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: financial
              ? [
                  'assetName',
                  'type',
                  'description',
                  'dueDate',
                  'completedDate',
                  'status',
                  'technician',
                  'totalCost',
                  'overdue',
                ]
              : [
                  'assetName',
                  'type',
                  'description',
                  'dueDate',
                  'completedDate',
                  'status',
                  'technician',
                  'overdue',
                ],
            rows,
          },
        };
      }

      if (type === 'inspection' || type === 'compliance') {
        const rows = (await loadRelated(this.inspectionRepo))
          .filter((i) => this.inPeriod(i.inspectionDate || i.nextInspection, filters))
          .map((i) => ({
            id: +i.assetId!,
            recordId: +i.id!,
            assetId: i.assetCode || String(i.assetId),
            assetName: i.assetName,
            name: i.assetName,
            type: i.inspectionType,
            date: i.inspectionDate,
            inspector: i.inspector,
            condition: i.condition,
            result: i.result,
            defects: i.defects,
            risk: i.risk,
            actions: i.actions,
            nextInspection: i.nextInspection,
            overdue: !!i.nextInspection && i.nextInspection < today,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: type === 'compliance' ? 'Compliance Report' : 'Inspection Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'assetName',
              'type',
              'date',
              'inspector',
              'condition',
              'result',
              'defects',
              'nextInspection',
              'overdue',
            ],
            rows,
          },
        };
      }

      if (type === 'allocation') {
        if (this.isCustomer(user)) return errorCode.FORBIDDEN;
        const rows = (await loadRelated(this.allocationRepo)).map((a) => ({
          id: +a.assetId!,
          recordId: +a.id!,
          assetId: a.assetCode || String(a.assetId),
          assetName: a.assetName,
          name: a.assetName,
          employeeName: a.employeeName,
          customer: a.customer || a.company,
          jobSite: a.jobSite,
          allocationDate: a.allocationDate,
          expectedReturn: a.expectedReturn,
          actualReturn: a.actualReturn,
          conditionAtIssue: a.conditionAtIssue,
          status: a.status,
        }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'Asset Allocation Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'assetName',
              'employeeName',
              'customer',
              'jobSite',
              'allocationDate',
              'expectedReturn',
              'status',
            ],
            rows,
          },
        };
      }

      if (type === 'movement') {
        if (this.isCustomer(user)) return errorCode.FORBIDDEN;
        const rows = (await loadRelated(this.movementRepo))
          .filter((m) => this.inPeriod(m.movementDate, filters))
          .map((m) => ({
            id: +m.assetId!,
            recordId: +m.id!,
            assetId: m.assetCode || String(m.assetId),
            assetName: m.assetName,
            name: m.assetName,
            type: m.type,
            fromLocation: m.fromLocation,
            toLocation: m.toLocation,
            fromCustodian: m.fromCustodian,
            toCustodian: m.toCustodian,
            date: m.movementDate,
            authorisedBy: m.authorisedBy,
            reason: m.reason,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'Asset Movement Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'assetName',
              'type',
              'fromLocation',
              'toLocation',
              'date',
              'authorisedBy',
              'reason',
            ],
            rows,
          },
        };
      }

      if (type === 'valuation' || type === 'warranty' || type === 'lifecycle' || type === 'capital' || type === 'disposal') {
        if (!financial && (type === 'valuation' || type === 'capital')) {
          return errorCode.FORBIDDEN;
        }
        const life = await loadRelated(this.lifecycleRepo);
        const byAsset = new Map(life.map((l) => [+l.assetId, l]));
        const rows = assets.map((a) => {
          const l = byAsset.get(+a.id!);
          return {
            id: +a.id!,
            assetId: a.assetTag || `AST-${a.id}`,
            name: a.name,
            condition: this.normalizeCondition(a.condition || l?.condition),
            ownership: a.ownershipType,
            company: a.companyName,
            site: a.siteName,
            warrantyExpiry: a.warrantyExpiry,
            warrantyStatus:
              a.warrantyExpiry == null
                ? 'Unknown'
                : a.warrantyExpiry < today
                  ? 'Expired'
                  : 'Active',
            purchaseCost: financial ? l?.purchaseCost ?? null : undefined,
            bookValue: financial ? l?.bookValue ?? null : undefined,
            replacementCost: financial ? l?.replacementCost ?? null : undefined,
            usefulLife: l?.usefulLife,
            remainingLife: l?.remainingLife,
            priority: l?.priority,
            plannedYear: l?.plannedYear,
            capitalBudget: financial ? l?.capitalBudget ?? null : undefined,
            disposalDate: l?.disposalDate,
            disposalMethod: l?.disposalMethod,
            residualValue: financial ? l?.residualValue ?? null : undefined,
          };
        });
        const filtered =
          type === 'disposal'
            ? rows.filter(
                (r) =>
                  !!r.disposalDate ||
                  assets.some(
                    (a) =>
                      (a.assetTag || `AST-${a.id}`) === r.assetId &&
                      String(a.status || '').toLowerCase() === 'disposed',
                  ),
              )
            : type === 'warranty'
              ? rows.filter((r) => r.warrantyExpiry)
              : type === 'capital'
                ? rows.filter((r) => r.plannedYear || r.replacementCost)
                : rows;

        const titleMap: Record<string, string> = {
          valuation: 'Asset Valuation Report',
          warranty: 'Warranty Report',
          lifecycle: 'Lifecycle Report',
          capital: 'Capital Planning Report',
          disposal: 'Disposal Report',
        };
        return {
          ...errorCode.SUCCESS,
          data: {
            title: titleMap[type] || 'Asset Report',
            reportId: `AST-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns:
              type === 'warranty'
                ? ['assetId', 'name', 'company', 'site', 'warrantyExpiry', 'warrantyStatus']
                : type === 'capital'
                  ? [
                      'assetId',
                      'name',
                      'condition',
                      'replacementCost',
                      'priority',
                      'plannedYear',
                      'capitalBudget',
                    ]
                  : type === 'disposal'
                    ? [
                        'name',
                        'disposalDate',
                        'disposalMethod',
                        'residualValue',
                        'company',
                        'site',
                      ]
                    : type === 'valuation'
                      ? [
                          'assetId',
                          'name',
                          'ownership',
                          'purchaseCost',
                          'bookValue',
                          'replacementCost',
                          'condition',
                        ]
                      : [
                          'assetId',
                          'name',
                          'condition',
                          'usefulLife',
                          'remainingLife',
                          'priority',
                          'plannedYear',
                        ],
            rows: filtered,
          },
        };
      }

      return this.report(user, { ...filters, reportType: 'inventory' });
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }

  /** Same New Reports PDF chrome (logo + green title bar); returns a downloadable PDF URL. */
  async generatePdf(
    user: IUserInfo,
    body: {
      title?: string;
      subtitle?: string;
      columns?: string[];
      rows?: Record<string, any>[];
      generatedBy?: string;
    } = {},
  ) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      const title = String(body.title || 'Asset Report').trim() || 'Asset Report';
      const subtitle = String(body.subtitle || '').trim();
      const columns = Array.isArray(body.columns) ? body.columns.map(String) : [];
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (!columns.length || !rows.length) {
        return { ...errorCode.EXCEPTION, message: 'Nothing to put in the PDF' };
      }

      const contentHtml =
        rows.length === 1
          ? columns
              .map((col) => {
                const raw = rows[0]?.[col];
                const value = raw == null || raw === '' ? '—' : String(raw);
                return `<div class="field-row">
                  <div class="field-label">${this.escapeHtml(this.labelize(col))}</div>
                  <div class="field-value"><span class="value-text">${this.escapeHtml(value)}</span></div>
                </div>`;
              })
              .join('')
          : (() => {
              const head = columns
                .map((c) => `<th>${this.escapeHtml(this.labelize(c))}</th>`)
                .join('');
              const bodyRows = rows
                .map(
                  (row) =>
                    `<tr>${columns
                      .map((c) => {
                        const raw = row?.[c];
                        const value = raw == null || raw === '' ? '—' : String(raw);
                        return `<td>${this.escapeHtml(value)}</td>`;
                      })
                      .join('')}</tr>`,
                )
                .join('');
              return `<table style="width:100%;border-collapse:collapse;font-size:12px">
                <thead><tr>${head}</tr></thead>
                <tbody>${bodyRows}</tbody>
              </table>`;
            })();

      const dateLabel = new Intl.DateTimeFormat('en-AU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Australia/Sydney',
      }).format(new Date());

      const url = await convertReportLayoutPdf({
        title,
        subtitle,
        dateLabel,
        contentHtml,
        submittedBy: String(body.generatedBy || 'ServiceLink'),
        rowNumber: rows[0]?.assetId || rows[0]?.id || title,
      });
      if (!url) {
        return { ...errorCode.EXCEPTION, message: 'Could not create the PDF' };
      }
      return { ...errorCode.SUCCESS, data: { url } };
    } catch (err) {
      this.logger?.error?.(err);
      return {
        ...errorCode.EXCEPTION,
        message: (err as Error)?.message || 'Could not create the PDF',
      };
    }
  }

  private labelize(key: string) {
    return String(key || '')
      .replace(/([A-Z])/g, ' $1')
      .replace(/[_-]+/g, ' ')
      .replace(/^\w/, (c) => c.toUpperCase())
      .trim();
  }

  private escapeHtml(value: unknown) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
