import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('staff_credential_docs')
export class StaffCredentialDoc {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'staff_user_id', type: 'int' })
  staffUserId: number;

  @Column({ name: 'category_slug', type: 'varchar', length: 80 })
  categorySlug: string;

  @Column({ type: 'text', nullable: true })
  details?: string | null;

  @Column({ type: 'varchar', length: 40 })
  status: string;

  @Column({ name: 'issue_date', type: 'date', nullable: true })
  issueDate?: string | null;

  @Column({ name: 'expiry_date', type: 'date', nullable: true })
  expiryDate?: string | null;

  @Column({ name: 'attachment_name', type: 'varchar', length: 255, nullable: true })
  attachmentName?: string | null;

  @Column({ name: 'attachment_url', type: 'text', nullable: true })
  attachmentUrl?: string | null;

  @Column({ name: 'attachment_kind', type: 'varchar', length: 20, nullable: true })
  attachmentKind?: string | null;

  @Column({ type: 'boolean', default: false })
  verified: boolean;

  @Column({ name: 'verified_by', type: 'varchar', length: 255, nullable: true })
  verifiedBy?: string | null;

  @Column({ name: 'verified_at', type: 'date', nullable: true })
  verifiedAt?: string | null;

  @Column({ name: 'verification_notes', type: 'text', nullable: true })
  verificationNotes?: string | null;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;

  @Column({ name: 'created_at', type: 'timestamp', default: () => 'NOW()' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamp', default: () => 'NOW()' })
  updatedAt: Date;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;
}
