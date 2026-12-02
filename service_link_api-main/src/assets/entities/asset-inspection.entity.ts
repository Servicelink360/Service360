import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_inspections')
export class AssetInspection extends BaseEntity {
  @Column({ name: 'inspection_code', length: 32 })
  inspectionCode: string;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', length: 64, nullable: true })
  assetCode: string | null;

  @Column({ name: 'asset_name', length: 255 })
  assetName: string;

  @Column({ name: 'inspection_type', length: 64, nullable: true })
  inspectionType: string | null;

  @Column({ name: 'inspection_date', type: 'date', nullable: true })
  inspectionDate: string | null;

  @Column({ length: 255, nullable: true })
  inspector: string | null;

  @Column({ type: 'text', nullable: true })
  checklist: string | null;

  @Column({ length: 64, nullable: true })
  condition: string | null;

  @Column({ type: 'text', nullable: true })
  defects: string | null;

  @Column({ length: 32, nullable: true })
  risk: string | null;

  @Column({ type: 'text', nullable: true })
  actions: string | null;

  @Column({ type: 'text', nullable: true })
  photos: string | null;

  @Column({ name: 'next_inspection', type: 'date', nullable: true })
  nextInspection: string | null;

  @Column({ length: 64, nullable: true })
  result: string | null;

  @Column({ type: 'text', nullable: true })
  signature: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
