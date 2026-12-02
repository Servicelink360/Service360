import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';
import { CustomerCompany } from '../../users/entities/customer-company.entity';

@Entity('assets')
export class Asset extends BaseEntity {
  @Column()
  name: string;

  @Column({ name: 'asset_tag', type: 'varchar', length: 120, nullable: true })
  assetTag?: string | null;

  /** Free-text category (kept for display / migration; prefer category_id). */
  @Column({ type: 'varchar', length: 255, nullable: true })
  category?: string | null;

  @Column({ name: 'category_id', type: 'int', nullable: true })
  categoryId?: number | null;

  /**
   * Ownership: internal | client | leased | hired | third_party
   * internal = subscriber/operator-owned; client = customer company asset.
   */
  @Column({ name: 'ownership_type', type: 'varchar', length: 40, default: 'client' })
  ownershipType: string;

  /** When true, customers of company_id may view this asset (read-only by default). */
  @Column({ name: 'client_visible', type: 'boolean', default: true })
  clientVisible: boolean;

  /** Legal owner company (optional; defaults to company_id for client assets). */
  @Column({ name: 'owner_company_id', type: 'int', nullable: true })
  ownerCompanyId?: number | null;

  /** Managing service provider company (optional). */
  @Column({ name: 'managing_company_id', type: 'int', nullable: true })
  managingCompanyId?: number | null;

  /** active | maintenance | retired | disposed */
  @Column({ type: 'varchar', length: 40, default: 'active' })
  status: string;

  /** Associated client / customer company (customer_companies.id). */
  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'company_name' })
  companyName: string;

  @JoinColumn({ name: 'company_id' })
  @ManyToOne(() => CustomerCompany, { orphanedRowAction: 'delete' })
  company?: CustomerCompany;

  @Column({ name: 'site_id', type: 'int', nullable: true })
  siteId?: number | null;

  @Column({ name: 'site_name', type: 'varchar', length: 255, nullable: true })
  siteName?: string | null;

  @Column({ name: 'location_detail', type: 'varchar', length: 500, nullable: true })
  locationDetail?: string | null;

  /** Optional "lat,lng" from browser geolocation capture. */
  @Column({ name: 'gps_location', type: 'varchar', length: 64, nullable: true })
  gpsLocation?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  manufacturer?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  model?: string | null;

  @Column({ name: 'serial_number', type: 'varchar', length: 255, nullable: true })
  serialNumber?: string | null;

  @Column({ name: 'install_date', type: 'date', nullable: true })
  installDate?: string | null;

  @Column({ name: 'warranty_expiry', type: 'date', nullable: true })
  warrantyExpiry?: string | null;

  /** good | fair | poor | critical */
  @Column({ type: 'varchar', length: 40, nullable: true })
  condition?: string | null;

  @Column({ type: 'text', nullable: true })
  notes?: string | null;

  /** JSON array of file URLs */
  @Column({ name: 'attach_files', default: '[]' })
  attachFiles: string;

  /** Soft-delete for admin Active/Deleted tabs (same pattern as invoices). */
  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
