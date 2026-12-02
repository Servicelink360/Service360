import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_movements')
export class AssetMovement extends BaseEntity {
  @Column({ name: 'movement_code', length: 32 })
  movementCode: string;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', length: 64, nullable: true })
  assetCode: string | null;

  @Column({ name: 'asset_name', length: 255 })
  assetName: string;

  @Column({ length: 64, default: 'Transferred' })
  type: string;

  @Column({ name: 'from_location', length: 255, nullable: true })
  fromLocation: string | null;

  @Column({ name: 'to_location', length: 255, nullable: true })
  toLocation: string | null;

  @Column({ name: 'from_custodian', length: 255, nullable: true })
  fromCustodian: string | null;

  @Column({ name: 'to_custodian', length: 255, nullable: true })
  toCustodian: string | null;

  @Column({ name: 'movement_date', type: 'date', nullable: true })
  movementDate: string | null;

  @Column({ name: 'authorised_by', length: 255, nullable: true })
  authorisedBy: string | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
