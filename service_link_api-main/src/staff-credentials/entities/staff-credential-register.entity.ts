import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('staff_credential_register')
export class StaffCredentialRegister {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'staff_user_id', type: 'int', unique: true })
  staffUserId: number;

  @Column({ name: 'staff_name', type: 'varchar', length: 255 })
  staffName: string;

  /** @deprecated Prefer `roles` — kept as the first role for older clients. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  role?: string | null;

  /** Compliance roles assigned to this staff member (one or many). */
  @Column({ type: 'jsonb', nullable: true })
  roles?: string[] | null;

  /**
   * Category slugs the admin hard-deleted as empty "missing" placeholders.
   * Sync must not recreate these until a real document is uploaded or the role changes.
   */
  @Column({ name: 'dismissed_category_slugs', type: 'jsonb', nullable: true })
  dismissedCategorySlugs?: string[] | null;

  @Column({ name: 'created_at', type: 'timestamp', default: () => 'NOW()' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamp', default: () => 'NOW()' })
  updatedAt: Date;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  /** Soft-delete — staff hidden from register until restored with a document */
  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}
