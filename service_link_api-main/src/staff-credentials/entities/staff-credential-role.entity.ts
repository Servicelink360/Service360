import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('staff_credential_roles')
export class StaffCredentialRole {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 80, unique: true })
  role: string;

  /** JSON array of category slugs */
  @Column({ name: 'category_ids', type: 'jsonb', default: () => "'[]'" })
  categoryIds: string[];

  @Column({ type: 'boolean', default: true })
  enforced: boolean;

  @Column({ name: 'created_at', type: 'timestamp', default: () => 'NOW()' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamp', default: () => 'NOW()' })
  updatedAt: Date;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;
}
