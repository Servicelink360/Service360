import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../base/baseEntity';
import { User } from '../../users/entities/user.entity';

@Entity('invoices')
export class Invoice extends BaseEntity {
  @Column({ name: 'customer_id' })
  customerId: number;

  @Column({ name: 'customer_name' })
  customerName: string;

  @Column({ name: 'company_name' })
  companyName: string;

  @JoinColumn({ name: 'customer_id' })
  @ManyToOne(() => User, { orphanedRowAction: 'delete' })
  customer?: User;

  /** Hidden from admin active list; clients can still see the invoice. */
  @Column({ name: 'admin_deleted_at', type: 'timestamp', nullable: true })
  adminDeletedAt?: Date | null;

  @Column()
  title: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  /** JSON array of file URLs (PDF, docs, etc.) */
  @Column({ name: 'attach_files' })
  attachFiles: string;

  @Column({ name: 'invoice_number', type: 'varchar', length: 64, nullable: true })
  invoiceNumber?: string | null;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoiceDate?: string | null;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate?: string | null;

  @Column({ name: 'po_number', type: 'varchar', length: 128, nullable: true })
  poNumber?: string | null;

  @Column({ name: 'contract_reference', type: 'varchar', length: 128, nullable: true })
  contractReference?: string | null;

  @Column({ name: 'site_id', type: 'int', nullable: true })
  siteId?: number | null;

  @Column({ name: 'site_name', type: 'varchar', length: 255, nullable: true })
  siteName?: string | null;

  @Column({ name: 'service_id', type: 'int', nullable: true })
  serviceId?: number | null;

  @Column({ name: 'service_name', type: 'varchar', length: 255, nullable: true })
  serviceName?: string | null;

  @Column({ name: 'service_period_from', type: 'date', nullable: true })
  servicePeriodFrom?: string | null;

  @Column({ name: 'service_period_to', type: 'date', nullable: true })
  servicePeriodTo?: string | null;

  @Column({
    name: 'amount_excl_gst',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  amountExclGst: number;

  @Column({
    name: 'gst_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  gstAmount: number;

  @Column({
    name: 'total_incl_gst',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  totalInclGst: number;

  @Column({
    name: 'amount_paid',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  amountPaid: number;

  /** draft | issued | unpaid | partially_paid | paid | disputed | credited | cancelled */
  @Column({ name: 'status', type: 'varchar', length: 32, default: 'issued' })
  status: string;

  @Column({ name: 'client_visible', type: 'boolean', default: true })
  clientVisible: boolean;
}
