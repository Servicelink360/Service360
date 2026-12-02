import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('ppe_inspections')
export class PpeInspection extends BaseEntity {
  @Column({ name: 'inspection_code', length: 32 })
  inspectionCode: string;

  @Column({ name: 'ppe_item_id', type: 'int' })
  ppeItemId: number;

  @Column({ name: 'item_name', length: 255 })
  itemName: string;

  @Column({ length: 128, nullable: true })
  serial: string | null;

  @Column({ name: 'assigned_employee', length: 255, nullable: true })
  assignedEmployee: string | null;

  @Column({ name: 'job_site', length: 255, nullable: true })
  jobSite: string | null;

  @Column({ name: 'inspection_date', type: 'date', nullable: true })
  inspectionDate: string | null;

  @Column({ name: 'inspection_type', length: 64, nullable: true })
  inspectionType: string | null;

  @Column({ length: 255, nullable: true })
  inspector: string | null;

  @Column({ length: 64, nullable: true })
  condition: string | null;

  @Column({ type: 'text', nullable: true })
  checklist: string | null;

  @Column({ type: 'text', nullable: true })
  defects: string | null;

  @Column({ name: 'corrective_actions', type: 'text', nullable: true })
  correctiveActions: string | null;

  @Column({ type: 'text', nullable: true })
  photos: string | null;

  @Column({ name: 'next_date', type: 'date', nullable: true })
  nextDate: string | null;

  @Column({ length: 64, nullable: true })
  result: string | null;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
