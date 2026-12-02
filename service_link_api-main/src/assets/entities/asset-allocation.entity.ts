import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';

@Entity('asset_allocations')
export class AssetAllocation extends BaseEntity {
  @Column({ name: 'allocation_code', length: 32 })
  allocationCode: string;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', length: 64, nullable: true })
  assetCode: string | null;

  @Column({ name: 'asset_name', length: 255 })
  assetName: string;

  @Column({ name: 'employee_name', length: 255 })
  employeeName: string;

  @Column({ length: 255, nullable: true })
  company: string | null;

  @Column({ length: 255, nullable: true })
  customer: string | null;

  @Column({ name: 'job_site', length: 255, nullable: true })
  jobSite: string | null;

  @Column({ name: 'allocation_date', type: 'date', nullable: true })
  allocationDate: string | null;

  @Column({ name: 'expected_return', type: 'date', nullable: true })
  expectedReturn: string | null;

  @Column({ name: 'actual_return', type: 'date', nullable: true })
  actualReturn: string | null;

  @Column({ name: 'condition_at_issue', length: 64, nullable: true })
  conditionAtIssue: string | null;

  @Column({ name: 'condition_at_return', length: 64, nullable: true })
  conditionAtReturn: string | null;

  @Column({ name: 'issued_by', length: 255, nullable: true })
  issuedBy: string | null;

  @Column({ type: 'text', nullable: true })
  acknowledgement: string | null;

  @Column({ length: 32, default: 'Assigned' })
  status: string;

  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
