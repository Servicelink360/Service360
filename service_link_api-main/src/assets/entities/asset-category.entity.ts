import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_categories')
export class AssetCategory extends BaseEntity {
  /** Reserved for multi-tenant isolation (nullable until org model is wired). */
  @Column({ name: 'organisation_id', type: 'int', nullable: true })
  organisationId?: number | null;

  /** Null = shared subscriber-wide category. */
  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId?: number | null;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ name: 'icon_key', type: 'varchar', length: 64, nullable: true })
  iconKey?: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
