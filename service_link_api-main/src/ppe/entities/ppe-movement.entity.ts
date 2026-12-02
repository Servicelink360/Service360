import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('ppe_movements')
export class PpeMovement extends BaseEntity {
  @Column({ name: 'movement_code', length: 32 })
  movementCode: string;

  @Column({ name: 'ppe_item_id', type: 'int' })
  ppeItemId: number;

  @Column({ name: 'item_name', length: 255 })
  itemName: string;

  @Column({ name: 'movement_date', type: 'date', nullable: true })
  movementDate: string | null;

  @Column({ length: 64 })
  type: string;

  @Column({ type: 'int', default: 0 })
  quantity: number;

  @Column({ name: 'previous_stock', type: 'int', default: 0 })
  previousStock: number;

  @Column({ name: 'updated_stock', type: 'int', default: 0 })
  updatedStock: number;

  @Column({ length: 255, nullable: true })
  supplier: string | null;

  @Column({ length: 255, nullable: true })
  location: string | null;

  @Column({ name: 'processed_by', length: 255, nullable: true })
  processedBy: string | null;

  @Column({ length: 128, nullable: true })
  invoice: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
