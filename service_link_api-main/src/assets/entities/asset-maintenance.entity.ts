import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_maintenance')
export class AssetMaintenance extends BaseEntity {
  @Column({ name: 'maintenance_code', length: 32 })
  maintenanceCode: string;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', length: 64, nullable: true })
  assetCode: string | null;

  @Column({ name: 'asset_name', length: 255 })
  assetName: string;

  @Column({ length: 64, default: 'Preventive' })
  type: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'scheduled_date', type: 'date', nullable: true })
  scheduledDate: string | null;

  @Column({ name: 'completed_date', type: 'date', nullable: true })
  completedDate: string | null;

  @Column({ length: 255, nullable: true })
  technician: string | null;

  @Column({ length: 255, nullable: true })
  provider: string | null;

  @Column({ name: 'labour_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  labourCost: string | null;

  @Column({ name: 'parts_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  partsCost: string | null;

  @Column({ name: 'total_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  totalCost: string | null;

  @Column({ type: 'text', nullable: true })
  checklist: string | null;

  @Column({ type: 'text', nullable: true })
  photos: string | null;

  @Column({ type: 'text', nullable: true })
  documents: string | null;

  @Column({ name: 'next_date', type: 'date', nullable: true })
  nextDate: string | null;

  @Column({ length: 32, default: 'Scheduled' })
  status: string;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
