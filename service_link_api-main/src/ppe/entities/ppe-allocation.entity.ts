import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('ppe_allocations')
export class PpeAllocation extends BaseEntity {
  @Column({ name: 'allocation_code', length: 32 })
  allocationCode: string;

  @Column({ name: 'ppe_item_id', type: 'int' })
  ppeItemId: number;

  @Column({ name: 'item_name', length: 255 })
  itemName: string;

  @Column({ name: 'employee_id', length: 64, nullable: true })
  employeeId: string | null;

  @Column({ name: 'employee_name', length: 255 })
  employeeName: string;

  @Column({ length: 255, nullable: true })
  company: string | null;

  @Column({ name: 'job_site', length: 255, nullable: true })
  jobSite: string | null;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  @Column({ length: 64, nullable: true })
  size: string | null;

  @Column({ name: 'issue_date', type: 'date', nullable: true })
  issueDate: string | null;

  @Column({ name: 'issued_by', length: 255, nullable: true })
  issuedBy: string | null;

  @Column({ name: 'condition_at_issue', length: 64, nullable: true })
  conditionAtIssue: string | null;

  @Column({ type: 'text', nullable: true })
  acknowledgement: string | null;

  @Column({ name: 'return_date', type: 'date', nullable: true })
  returnDate: string | null;

  @Column({ name: 'replacement_due', type: 'date', nullable: true })
  replacementDue: string | null;

  @Column({ length: 32, default: 'Issued' })
  status: string;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
