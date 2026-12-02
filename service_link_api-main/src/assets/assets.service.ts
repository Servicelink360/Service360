import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository, SelectQueryBuilder } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';
import { CustomerCompany } from '../users/entities/customer-company.entity';
import { Asset } from './entities/asset.entity';
import { AssetCategory } from './entities/asset-category.entity';
import { CreateAssetDto } from './dto/create-asset.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import { GetAssetsDto } from './dto/get-assets.dto';

const ASSET_STATUSES = new Set(['active', 'maintenance', 'retired', 'disposed']);
const CONDITIONS = new Set(['good', 'fair', 'poor', 'critical', 'excellent', 'unserviceable']);
const OWNERSHIP_TYPES = new Set(['internal', 'client', 'leased', 'hired', 'third_party']);

@Injectable()
export class AssetsService {
  constructor(
    @InjectRepository(Asset)
    private readonly assetsRepository: Repository<Asset>,
    @InjectRepository(AssetCategory)
    private readonly categoryRepository: Repository<AssetCategory>,
    @InjectRepository(CustomerCompany)
    private readonly companyRepository: Repository<CustomerCompany>,
    @Inject('winston') private readonly logger: Logger,
  ) {}

  private isAdmin(user: IUserInfo) {
    return +user.type === userType.ADMIN;
  }

  private isCustomer(user: IUserInfo) {
    return +user.type === userType.CUSTOMER;
  }

  /** Staff are intentionally excluded from Asset Management. */
  private canViewAssets(user: IUserInfo) {
    return this.isAdmin(user) || this.isCustomer(user);
  }

  private canMutateAssets(user: IUserInfo) {
    return this.isAdmin(user);
  }

  private customerCompanyId(user: IUserInfo): number {
    return Number(user.companyId) || 0;
  }

  private listDeletedTab(body: GetAssetsDto): boolean {
    return String(body.status || '').trim().toLowerCase() === 'deleted';
  }

  private normalizeStatus(raw?: string | null): string {
    const s = String(raw || 'active').trim().toLowerCase();
    return ASSET_STATUSES.has(s) ? s : 'active';
  }

  private normalizeCondition(raw?: string | null): string | null {
    if (raw == null || String(raw).trim() === '') return null;
    const s = String(raw).trim().toLowerCase();
    return CONDITIONS.has(s) ? s : String(raw).trim();
  }

  private normalizeOwnership(raw?: string | null): string {
    const s = String(raw || 'client').trim().toLowerCase().replace(/\s+/g, '_');
    if (s === 'third-party') return 'third_party';
    return OWNERSHIP_TYPES.has(s) ? s : 'client';
  }

  private async resolveCompany(companyId: number, fallbackName?: string) {
    const company = await this.companyRepository.findOne({ where: { id: +companyId } });
    if (!company) return null;
    return {
      companyId: +company.id,
      companyName: String(fallbackName || company.name || '').trim() || company.name,
    };
  }

  /** Customer may only see client-visible assets for their company. */
  private applyAccessScope(query: SelectQueryBuilder<Asset>, user: IUserInfo) {
    if (this.isAdmin(user)) return;
    const companyId = this.customerCompanyId(user);
    query.andWhere('assets.company_id = :customerCompanyId', { customerCompanyId: companyId });
    query.andWhere('assets.client_visible = true');
    query.andWhere('assets.deleted_at IS NULL');
  }

  private async assertCanReadAsset(user: IUserInfo, asset: Asset | null) {
    if (!asset) return errorCode.NOT_FOUND;
    if (this.isAdmin(user)) return null;
    if (!this.isCustomer(user)) return errorCode.FORBIDDEN;
    if (asset.deletedAt) return errorCode.NOT_FOUND;
    if (!asset.clientVisible) return errorCode.FORBIDDEN;
    if (+asset.companyId !== this.customerCompanyId(user)) return errorCode.FORBIDDEN;
    return null;
  }

  private buildListQuery(body: GetAssetsDto, user: IUserInfo) {
    const listDeleted = this.isAdmin(user) && this.listDeletedTab(body);
    const query = this.assetsRepository
      .createQueryBuilder('assets')
      .leftJoin('assets.createdUser', 'createdUser')
      .addSelect(['createdUser.fullName', 'createdUser.username']);

    if (listDeleted) {
      query.andWhere('assets.deleted_at IS NOT NULL');
    } else {
      query.andWhere('assets.deleted_at IS NULL');
    }

    this.applyAccessScope(query, user);

    if (body.keyword) {
      query.andWhere(
        `(assets.name ILIKE :keyword
          OR assets.asset_tag ILIKE :keyword
          OR assets.category ILIKE :keyword
          OR assets.company_name ILIKE :keyword
          OR assets.site_name ILIKE :keyword
          OR assets.serial_number ILIKE :keyword
          OR assets.model ILIKE :keyword
          OR assets.manufacturer ILIKE :keyword)`,
        { keyword: `%${body.keyword}%` },
      );
    }

    if (this.isAdmin(user) && body.companyId) {
      query.andWhere('assets.company_id = :companyId', { companyId: +body.companyId });
    }

    if (body.assetStatus) {
      query.andWhere('assets.status = :assetStatus', {
        assetStatus: this.normalizeStatus(body.assetStatus),
      });
    }

    if (body.category) {
      query.andWhere('assets.category ILIKE :category', {
        category: `%${String(body.category).trim()}%`,
      });
    }

    if (body.condition) {
      query.andWhere('LOWER(assets.condition) = :condition', {
        condition: String(body.condition).trim().toLowerCase(),
      });
    }

    if (body.siteId) {
      query.andWhere('assets.site_id = :siteId', { siteId: +body.siteId });
    }

    if (this.isAdmin(user)) {
      const scope = String(body.ownershipScope || 'all').trim().toLowerCase();
      if (scope === 'internal') {
        query.andWhere('assets.ownership_type = :ownershipType', { ownershipType: 'internal' });
      } else if (scope === 'client') {
        query.andWhere('assets.ownership_type <> :ownershipType', { ownershipType: 'internal' });
      }
      if (body.ownershipType) {
        query.andWhere('assets.ownership_type = :ownershipTypeExact', {
          ownershipTypeExact: this.normalizeOwnership(body.ownershipType),
        });
      }
    }

    const orderDir = body.orderValue === 'ASC' ? 'ASC' : 'DESC';
    const orderBy = body.orderBy || 'createdAt';
    const orderMap: Record<string, string> = {
      createdAt: 'assets.createdAt',
      name: 'assets.name',
      assetTag: 'assets.assetTag',
      category: 'assets.category',
      status: 'assets.status',
      companyName: 'assets.companyName',
      siteName: 'assets.siteName',
      condition: 'assets.condition',
      updatedAt: 'assets.updatedAt',
      ownershipType: 'assets.ownershipType',
    };
    query.orderBy(orderMap[orderBy] || orderMap.createdAt, orderDir);
    return query;
  }

  async findAll(userInfo: IUserInfo, body: GetAssetsDto) {
    try {
      if (!this.canViewAssets(userInfo)) return errorCode.FORBIDDEN;
      const query = this.buildListQuery(body, userInfo);
      if (+body.limit) {
        query.take(+body.limit).skip((+body.page - 1) * +body.limit);
      }
      const [rows, count] = await query.getManyAndCount();

      let scopeCounts: { all: number; internal: number; client: number } | undefined;
      if (this.isAdmin(userInfo) && !this.listDeletedTab(body)) {
        const base = this.assetsRepository
          .createQueryBuilder('assets')
          .where('assets.deleted_at IS NULL');
        const all = await base.getCount();
        const internal = await this.assetsRepository
          .createQueryBuilder('assets')
          .where('assets.deleted_at IS NULL')
          .andWhere('assets.ownership_type = :t', { t: 'internal' })
          .getCount();
        scopeCounts = { all, internal, client: Math.max(0, all - internal) };
      }

      return { ...errorCode.SUCCESS, data: { count, rows, scopeCounts } };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async countDeletedTab(userInfo: IUserInfo) {
    try {
      if (!this.isAdmin(userInfo)) return { ...errorCode.SUCCESS, data: 0 };
      const count = await this.assetsRepository.count({
        where: { deletedAt: Not(IsNull()) },
      });
      return { ...errorCode.SUCCESS, data: count };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async findOne(userInfo: IUserInfo, id: number) {
    try {
      if (!this.canViewAssets(userInfo)) return errorCode.FORBIDDEN;
      const asset = await this.assetsRepository.findOne({ where: { id: +id } });
      const denied = await this.assertCanReadAsset(userInfo, asset);
      if (denied) return denied;
      return { ...errorCode.SUCCESS, data: asset };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async create(userInfo: IUserInfo, body: CreateAssetDto) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      if (!body.companyId || !String(body.name || '').trim()) {
        return errorCode.VALIDATION_ERROR;
      }
      const company = await this.resolveCompany(+body.companyId, body.companyName);
      if (!company) return errorCode.NOT_FOUND;

      const ownershipType = this.normalizeOwnership(body.ownershipType);
      // Independent of ownership: only default client-owned assets to visible.
      // Hired / leased / third_party / internal default hidden unless explicitly set.
      const clientVisible =
        body.clientVisible == null ? ownershipType === 'client' : Boolean(body.clientVisible);

      const asset = this.assetsRepository.create({
        name: String(body.name).trim(),
        assetTag: body.assetTag?.trim() || null,
        category: body.category?.trim() || null,
        ownershipType,
        clientVisible,
        ownerCompanyId: body.ownerCompanyId ? +body.ownerCompanyId : company.companyId,
        managingCompanyId: body.managingCompanyId ? +body.managingCompanyId : null,
        status: this.normalizeStatus(body.status),
        companyId: company.companyId,
        companyName: company.companyName,
        siteId: body.siteId ? +body.siteId : null,
        siteName: body.siteName?.trim() || null,
        locationDetail: body.locationDetail?.trim() || null,
        gpsLocation: body.gpsLocation?.trim() || null,
        manufacturer: body.manufacturer?.trim() || null,
        model: body.model?.trim() || null,
        serialNumber: body.serialNumber?.trim() || null,
        installDate: body.installDate || null,
        warrantyExpiry: body.warrantyExpiry || null,
        condition: this.normalizeCondition(body.condition),
        notes: body.notes?.trim() || null,
        attachFiles: body.attachFiles || '[]',
        createdBy: +userInfo.userId,
        updatedBy: +userInfo.userId,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      const saved = await this.assetsRepository.save(asset);
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async update(userInfo: IUserInfo, id: number, body: UpdateAssetDto) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const asset = await this.assetsRepository.findOne({ where: { id: +id } });
      if (!asset || asset.deletedAt) return errorCode.NOT_FOUND;

      if (body.companyId != null) {
        const company = await this.resolveCompany(+body.companyId, body.companyName);
        if (!company) return errorCode.NOT_FOUND;
        asset.companyId = company.companyId;
        asset.companyName = company.companyName;
      } else if (body.companyName !== undefined) {
        asset.companyName = String(body.companyName || '').trim() || asset.companyName;
      }

      if (body.name !== undefined) asset.name = String(body.name).trim();
      if (body.assetTag !== undefined) asset.assetTag = body.assetTag?.trim() || null;
      if (body.category !== undefined) asset.category = body.category?.trim() || null;
      if (body.ownershipType !== undefined) {
        asset.ownershipType = this.normalizeOwnership(body.ownershipType);
      }
      if (body.clientVisible !== undefined) asset.clientVisible = Boolean(body.clientVisible);
      if (body.ownerCompanyId !== undefined) {
        asset.ownerCompanyId = body.ownerCompanyId ? +body.ownerCompanyId : null;
      }
      if (body.managingCompanyId !== undefined) {
        asset.managingCompanyId = body.managingCompanyId ? +body.managingCompanyId : null;
      }
      if (body.status !== undefined) asset.status = this.normalizeStatus(body.status);
      if (body.siteId !== undefined) asset.siteId = body.siteId ? +body.siteId : null;
      if (body.siteName !== undefined) asset.siteName = body.siteName?.trim() || null;
      if (body.locationDetail !== undefined) {
        asset.locationDetail = body.locationDetail?.trim() || null;
      }
      if (body.gpsLocation !== undefined) {
        asset.gpsLocation = body.gpsLocation?.trim() || null;
      }
      if (body.manufacturer !== undefined) {
        asset.manufacturer = body.manufacturer?.trim() || null;
      }
      if (body.model !== undefined) asset.model = body.model?.trim() || null;
      if (body.serialNumber !== undefined) {
        asset.serialNumber = body.serialNumber?.trim() || null;
      }
      if (body.installDate !== undefined) asset.installDate = body.installDate || null;
      if (body.warrantyExpiry !== undefined) {
        asset.warrantyExpiry = body.warrantyExpiry || null;
      }
      if (body.condition !== undefined) {
        asset.condition = this.normalizeCondition(body.condition);
      }
      if (body.notes !== undefined) asset.notes = body.notes?.trim() || null;
      if (body.attachFiles !== undefined) asset.attachFiles = body.attachFiles || '[]';

      asset.updatedBy = +userInfo.userId;
      asset.updatedAt = new Date();
      const saved = await this.assetsRepository.save(asset);
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async remove(userInfo: IUserInfo, id: number) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const asset = await this.assetsRepository.findOne({ where: { id: +id } });
      if (!asset) return errorCode.NOT_FOUND;

      if (asset.deletedAt) {
        await this.assetsRepository.delete(+id);
        return errorCode.SUCCESS;
      }

      asset.deletedAt = new Date();
      asset.updatedBy = +userInfo.userId;
      asset.updatedAt = new Date();
      await this.assetsRepository.save(asset);
      return errorCode.SUCCESS;
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async restore(userInfo: IUserInfo, id: number) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const asset = await this.assetsRepository.findOne({ where: { id: +id } });
      if (!asset?.deletedAt) return errorCode.NOT_FOUND;
      asset.deletedAt = null;
      asset.updatedBy = +userInfo.userId;
      asset.updatedAt = new Date();
      await this.assetsRepository.save(asset);
      return errorCode.SUCCESS;
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async listCategories(userInfo: IUserInfo, query?: { companyId?: string }) {
    try {
      if (!this.canViewAssets(userInfo)) return errorCode.FORBIDDEN;
      const companyId = Number(query?.companyId) || 0;
      const qb = this.categoryRepository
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
        data: {
          count: rows.length,
          rows,
          names: rows.map((row) => row.name),
        },
      };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async createCategory(
    userInfo: IUserInfo,
    body: { name?: string; description?: string; iconKey?: string; companyId?: number | null },
  ) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const name = String(body?.name || '').trim();
      if (!name) return errorCode.VALIDATION_ERROR;
      const companyId =
        body?.companyId != null && Number(body.companyId) > 0 ? +body.companyId : null;
      const existing = await this.categoryRepository
        .createQueryBuilder('c')
        .where('c.deletedAt IS NULL')
        .andWhere('LOWER(c.name) = LOWER(:name)', { name })
        .andWhere(
          companyId ? 'c.companyId = :companyId' : 'c.companyId IS NULL',
          companyId ? { companyId } : {},
        )
        .getOne();
      if (existing) return errorCode.NAME_EXIST;
      const row = this.categoryRepository.create({
        name,
        description: String(body?.description || '').trim() || null,
        iconKey: String(body?.iconKey || '').trim() || null,
        companyId,
        organisationId: null,
        isActive: true,
        deletedAt: null,
        createdBy: +userInfo.userId,
        updatedBy: +userInfo.userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const saved = await this.categoryRepository.save(row);
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async updateCategory(
    userInfo: IUserInfo,
    id: number,
    body: { name?: string; description?: string; iconKey?: string; isActive?: boolean },
  ) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepository.findOne({
        where: { id: +id, deletedAt: IsNull() },
      });
      if (!row) return errorCode.NOT_FOUND;
      const prevName = row.name;
      if (body?.name != null) {
        const name = String(body.name || '').trim();
        if (!name) return errorCode.VALIDATION_ERROR;
        const clash = await this.categoryRepository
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
      row.updatedBy = +userInfo.userId;
      row.updatedAt = new Date();
      const saved = await this.categoryRepository.save(row);
      if (prevName !== saved.name) {
        await this.assetsRepository
          .createQueryBuilder()
          .update(Asset)
          .set({ category: saved.name, updatedBy: +userInfo.userId, updatedAt: new Date() })
          .where('category_id = :id OR LOWER(TRIM(category)) = LOWER(:prev)', {
            id: saved.id,
            prev: prevName,
          })
          .execute();
      }
      return { ...errorCode.SUCCESS, data: saved };
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async removeCategory(userInfo: IUserInfo, id: number) {
    try {
      if (!this.canMutateAssets(userInfo)) return errorCode.FORBIDDEN;
      const row = await this.categoryRepository.findOne({
        where: { id: +id, deletedAt: IsNull() },
      });
      if (!row) return errorCode.NOT_FOUND;
      const inUse = await this.assetsRepository
        .createQueryBuilder('a')
        .where('a.deletedAt IS NULL')
        .andWhere('(a.categoryId = :id OR LOWER(TRIM(a.category)) = LOWER(:name))', {
          id: +id,
          name: row.name,
        })
        .getCount();
      if (inUse > 0) return errorCode.CAN_NOT_DELETED;
      row.deletedAt = new Date();
      row.isActive = false;
      row.updatedBy = +userInfo.userId;
      row.updatedAt = new Date();
      await this.categoryRepository.save(row);
      return errorCode.SUCCESS;
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }
}
