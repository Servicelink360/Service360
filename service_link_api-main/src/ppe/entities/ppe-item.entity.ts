import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('ppe_items')
export class PpeItem extends BaseEntity {
  @Column({ name: 'ppe_code', length: 32 })
  ppeCode: string;

  @Column({ length: 255 })
  name: string;

  @Column({ length: 128 })
  category: string;

  @Column({ name: 'category_id', type: 'int', nullable: true })
  categoryId?: number | null;

  @Column({ name: 'icon_key', length: 64, default: 'general' })
  iconKey: string;

  @Column({ type: 'text', nullable: true })
  photo: string | null;

  @Column({ length: 128, nullable: true })
  manufacturer: string | null;

  @Column({ length: 128, nullable: true })
  model: string | null;

  @Column({ length: 128, nullable: true })
  serial: string | null;

  @Column({ length: 64, nullable: true })
  size: string | null;

  @Column({ length: 128, nullable: true })
  standard: string | null;

  @Column({ length: 255, nullable: true })
  supplier: string | null;

  @Column({ name: 'purchase_date', type: 'date', nullable: true })
  purchaseDate: string | null;

  @Column({ name: 'unit_cost', type: 'decimal', precision: 12, scale: 2, nullable: true })
  unitCost: string | null;

  @Column({ type: 'int', default: 0 })
  total: number;

  @Column({ type: 'int', default: 0 })
  issued: number;

  @Column({ type: 'int', default: 0 })
  min: number;

  @Column({ length: 255, nullable: true })
  location: string | null;

  @Column({ type: 'date', nullable: true })
  expiry: string | null;

  @Column({ length: 64, default: 'Good' })
  condition: string;

  @Column({ type: 'text', nullable: true })
  documents: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
