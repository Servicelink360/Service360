import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';
import { PpeAllocation } from './entities/ppe-allocation.entity';
import { PpeInspection } from './entities/ppe-inspection.entity';
import { PpeItem } from './entities/ppe-item.entity';
import { PpeMovement } from './entities/ppe-movement.entity';
import { PpeService } from './ppe.service';

type Filters = {
  companyId?: number;
  category?: string;
  condition?: string;
  status?: string;
  employee?: string;
  fromDate?: string;
  toDate?: string;
  reportType?: string;
};

@Injectable()
export class PpeAnalyticsService {
  constructor(
    @InjectRepository(PpeItem)
    private readonly itemsRepo: Repository<PpeItem>,
    @InjectRepository(PpeAllocation)
    private readonly allocRepo: Repository<PpeAllocation>,
    @InjectRepository(PpeInspection)
    private readonly inspectRepo: Repository<PpeInspection>,
    @InjectRepository(PpeMovement)
    private readonly moveRepo: Repository<PpeMovement>,
    @Inject(forwardRef(() => PpeService))
    private readonly ppeService: PpeService,
    @Inject('winston') private readonly logger: Logger,
  ) {}

  private isAdmin(user: IUserInfo) {
    return +user.type === userType.ADMIN;
  }

  /** PPE analytics are for subscriber workforce — admin only for now. */
  private canView(user: IUserInfo) {
    return this.isAdmin(user);
  }

  private canViewFinancials(user: IUserInfo) {
    return this.isAdmin(user);
  }

  private today() {
    return new Date().toISOString().slice(0, 10);
  }

  private num(v: any) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  private available(item: PpeItem) {
    return Math.max(0, this.num(item.total) - this.num(item.issued));
  }

  private stockStatus(item: PpeItem) {
    const avail = this.available(item);
    if (avail <= 0) return 'Out of Stock';
    if (avail < this.num(item.min)) return 'Low Stock';
    return 'In Stock';
  }

  private applyItemFilters(qb: any, filters: Filters) {
    qb.andWhere('items.deleted_at IS NULL');
    if (filters.companyId) {
      qb.andWhere('items.company_id = :companyId', { companyId: +filters.companyId });
    }
    if (filters.category) {
      qb.andWhere('items.category ILIKE :category', {
        category: `%${String(filters.category).trim()}%`,
      });
    }
    if (filters.condition) {
      qb.andWhere('LOWER(items.condition) = :condition', {
        condition: String(filters.condition).trim().toLowerCase(),
      });
    }
    return qb;
  }

  private inPeriod(dateStr: string | null | undefined, filters: Filters) {
    if (!dateStr) return !filters.fromDate && !filters.toDate;
    const d = String(dateStr).slice(0, 10);
    if (filters.fromDate && d < String(filters.fromDate).slice(0, 10)) return false;
    if (filters.toDate && d > String(filters.toDate).slice(0, 10)) return false;
    return true;
  }

  async overview(user: IUserInfo, filters: Filters = {}) {
    try {
      if (!this.canView(user)) return errorCode.FORBIDDEN;
      await this.ppeService.ensureSamplesForReports(user);
      const items = await this.applyItemFilters(
        this.itemsRepo.createQueryBuilder('items'),
        filters,
      ).getMany();
      const today = this.today();

      const [alloc, inspections] = await Promise.all([
        this.allocRepo
          .createQueryBuilder('a')
          .where('a.deleted_at IS NULL')
          .orderBy('a.id', 'DESC')
          .getMany(),
        this.inspectRepo
          .createQueryBuilder('i')
          .where('i.deleted_at IS NULL')
          .orderBy('i.id', 'DESC')
          .getMany(),
      ]);

      const totalUnits = items.reduce((s, i) => s + this.num(i.total), 0);
      const allocated = items.reduce((s, i) => s + this.num(i.issued), 0);
      const available = Math.max(0, totalUnits - allocated);
      const lowStockItems = items.filter((i) => this.stockStatus(i) === 'Low Stock').length;
      const expiredUnits = items.filter((i) => i.expiry && i.expiry < today).length;
      const inspectionsOverdue = inspections.filter(
        (i) => i.nextDate && i.nextDate < today,
      ).length;

      const byCategoryMap = new Map<string, number>();
      for (const item of items) {
        const cat = String(item.category || 'Other').trim() || 'Other';
        byCategoryMap.set(cat, (byCategoryMap.get(cat) || 0) + this.num(item.total));
      }
      const stockByCategory = Array.from(byCategoryMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));

      return {
        ...errorCode.SUCCESS,
        data: {
          summary: {
            totalActiveUnits: totalUnits,
            allocated,
            availableStock: available,
            lowStockItems,
            expiredUnits,
            inspectionsOverdue,
            allocationRate: totalUnits
              ? Math.round((allocated / totalUnits) * 1000) / 10
              : null,
          },
          stockDistribution: {
            allocated,
            available,
          },
          stockByCategory,
          financialsVisible: this.canViewFinancials(user),
          activeAllocations: alloc.filter((a) =>
            /assigned|issued|active/i.test(String(a.status || 'Assigned')),
          ).length,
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
      await this.ppeService.ensureSamplesForReports(user);
      const type = String(filters.reportType || 'inventory').toLowerCase();
      const financial = this.canViewFinancials(user);
      const today = this.today();
      const items = await this.applyItemFilters(
        this.itemsRepo.createQueryBuilder('items'),
        filters,
      )
        .orderBy('items.name', 'ASC')
        .getMany();

      const [alloc, inspections, moves] = await Promise.all([
        this.allocRepo
          .createQueryBuilder('a')
          .where('a.deleted_at IS NULL')
          .orderBy('a.id', 'DESC')
          .getMany(),
        this.inspectRepo
          .createQueryBuilder('i')
          .where('i.deleted_at IS NULL')
          .orderBy('i.id', 'DESC')
          .getMany(),
        this.moveRepo
          .createQueryBuilder('m')
          .where('m.deleted_at IS NULL')
          .orderBy('m.id', 'DESC')
          .getMany(),
      ]);

      if (type === 'inventory') {
        const rows = items.map((i) => ({
          ppeId: i.ppeCode,
          item: i.name,
          category: i.category,
          size: i.size,
          total: i.total,
          allocated: i.issued,
          available: this.available(i),
          min: i.min,
          condition: i.condition,
          status: this.stockStatus(i),
          expiry: i.expiry,
        }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'PPE Inventory Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'ppeId',
              'item',
              'category',
              'size',
              'total',
              'allocated',
              'available',
              'min',
              'condition',
              'status',
            ],
            rows,
          },
        };
      }

      if (type === 'allocation' || type === 'employee' || type === 'acknowledgement') {
        const rows = alloc
          .filter((a) => this.inPeriod(a.issueDate || a.returnDate, filters))
          .filter((a) =>
            filters.employee
              ? String(a.employeeName || '')
                  .toLowerCase()
                  .includes(String(filters.employee).toLowerCase())
              : true,
          )
          .map((a) => ({
            employeeId: a.employeeId,
            employeeName: a.employeeName,
            customer: a.company,
            jobSite: a.jobSite,
            item: a.itemName,
            quantity: a.quantity,
            issueDate: a.issueDate,
            returnDate: a.returnDate,
            acknowledgement: a.acknowledgement,
            status: a.status,
            condition: a.conditionAtIssue,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title:
              type === 'employee'
                ? 'Employee PPE Report'
                : type === 'acknowledgement'
                  ? 'PPE Acknowledgement Report'
                  : 'PPE Allocation Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'employeeName',
              'customer',
              'jobSite',
              'item',
              'quantity',
              'issueDate',
              'acknowledgement',
              'status',
            ],
            rows,
          },
        };
      }

      if (type === 'inspection' || type === 'compliance') {
        const rows = inspections
          .filter((i) => this.inPeriod(i.inspectionDate || i.nextDate, filters))
          .map((i) => ({
            item: i.itemName,
            date: i.inspectionDate,
            inspector: i.inspector,
            condition: i.condition,
            result: i.result,
            defects: i.defects,
            actions: i.correctiveActions,
            nextInspection: i.nextDate,
            overdue: !!i.nextDate && i.nextDate < today,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: type === 'compliance' ? 'PPE Compliance Report' : 'PPE Inspection Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'item',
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

      if (type === 'low-stock' || type === 'out-of-stock') {
        const rows = items
          .filter((i) =>
            type === 'out-of-stock'
              ? this.stockStatus(i) === 'Out of Stock'
              : this.stockStatus(i) !== 'In Stock',
          )
          .map((i) => {
            const available = this.available(i);
            const shortage = Math.max(0, this.num(i.min) - available);
            return {
              item: i.name,
              category: i.category,
              available,
              minimum: i.min,
              suggestedReorder: shortage,
              status: this.stockStatus(i),
              supplier: i.supplier,
            };
          });
        return {
          ...errorCode.SUCCESS,
          data: {
            title: type === 'out-of-stock' ? 'Out of Stock Report' : 'Low Stock Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'item',
              'category',
              'available',
              'minimum',
              'suggestedReorder',
              'status',
              'supplier',
            ],
            rows,
          },
        };
      }

      if (type === 'expiry' || type === 'damaged' || type === 'replacement') {
        const rows = items
          .filter((i) => {
            if (type === 'expiry') return !!i.expiry;
            if (type === 'damaged') return /damaged|poor|unserviceable/i.test(String(i.condition || ''));
            return (
              !!i.expiry && i.expiry <= today ||
              /damaged|poor|unserviceable/i.test(String(i.condition || '')) ||
              this.stockStatus(i) !== 'In Stock'
            );
          })
          .map((i) => ({
            ppeId: i.ppeCode,
            item: i.name,
            category: i.category,
            condition: i.condition,
            expiry: i.expiry,
            expiryStatus:
              !i.expiry ? 'Unknown' : i.expiry < today ? 'Expired' : 'Upcoming',
            available: this.available(i),
            unitCost: financial ? i.unitCost : undefined,
            estimatedReplacementCost: financial
              ? this.num(i.unitCost) *
                Math.max(1, Math.max(0, this.num(i.min) - this.available(i)))
              : undefined,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title:
              type === 'expiry'
                ? 'Expiry Report'
                : type === 'damaged'
                  ? 'Damaged PPE Report'
                  : 'PPE Replacement Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: financial
              ? [
                  'ppeId',
                  'item',
                  'category',
                  'condition',
                  'expiry',
                  'expiryStatus',
                  'estimatedReplacementCost',
                ]
              : ['ppeId', 'item', 'category', 'condition', 'expiry', 'expiryStatus'],
            rows,
          },
        };
      }

      if (type === 'movement') {
        const rows = moves
          .filter((m) => this.inPeriod(m.movementDate, filters))
          .map((m) => ({
            item: m.itemName,
            type: m.type,
            quantity: m.quantity,
            previousStock: m.previousStock,
            updatedStock: m.updatedStock,
            location: m.location,
            date: m.movementDate,
            processedBy: m.processedBy,
            notes: m.notes,
          }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'Stock Movement Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'item',
              'type',
              'quantity',
              'previousStock',
              'updatedStock',
              'location',
              'date',
              'processedBy',
            ],
            rows,
          },
        };
      }

      if (type === 'expenditure') {
        if (!financial) return errorCode.FORBIDDEN;
        const rows = items.map((i) => ({
          item: i.name,
          category: i.category,
          unitCost: i.unitCost,
          totalUnits: i.total,
          spend: this.num(i.unitCost) * this.num(i.total),
          supplier: i.supplier,
          purchaseDate: i.purchaseDate,
        }));
        return {
          ...errorCode.SUCCESS,
          data: {
            title: 'PPE Expenditure Report',
            reportId: `PPE-RPT-${Date.now()}`,
            generatedAt: new Date().toISOString(),
            columns: [
              'item',
              'category',
              'unitCost',
              'totalUnits',
              'spend',
              'supplier',
              'purchaseDate',
            ],
            rows,
          },
        };
      }

      return this.report(user, { ...filters, reportType: 'inventory' });
    } catch (err) {
      this.logger?.error?.(err);
      return errorCode.EXCEPTION;
    }
  }
}
