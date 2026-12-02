import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_lifecycle')
export class AssetLifecycle extends BaseEntity {
  @Column({ name: 'lifecycle_code', length: 32 })
  lifecycleCode: string;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', length: 64, nullable: true })
  assetCode: string | null;

  @Column({ name: 'asset_name', length: 255 })
  assetName: string;

  @Column({ name: 'purchase_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  purchaseCost: string | null;

  @Column({ name: 'book_value', type: 'decimal', precision: 12, scale: 2, nullable: true })
  bookValue: string | null;

  @Column({ name: 'replacement_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  replacementCost: string | null;

  @Column({ name: 'useful_life', length: 32, nullable: true })
  usefulLife: string | null;

  @Column({ name: 'remaining_life', length: 32, nullable: true })
  remainingLife: string | null;

  @Column({ name: 'annual_maintenance', type: 'decimal', precision: 12, scale: 2, nullable: true })
  annualMaintenance: string | null;

  @Column({ name: 'total_lifecycle', type: 'decimal', precision: 12, scale: 2, nullable: true })
  totalLifecycle: string | null;

  @Column({ length: 64, nullable: true })
  condition: string | null;

  @Column({ length: 32, nullable: true })
  criticality: string | null;

  @Column({ length: 32, nullable: true })
  priority: string | null;

  @Column({ name: 'planned_year', length: 16, nullable: true })
  plannedYear: string | null;

  @Column({ name: 'capital_budget', type: 'decimal', precision: 12, scale: 2, nullable: true })
  capitalBudget: string | null;

  @Column({ name: 'disposal_date', type: 'date', nullable: true })
  disposalDate: string | null;

  @Column({ name: 'disposal_method', length: 64, nullable: true })
  disposalMethod: string | null;

  @Column({ name: 'residual_value', type: 'decimal', precision: 12, scale: 2, nullable: true })
  residualValue: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
