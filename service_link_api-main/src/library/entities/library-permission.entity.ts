import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Reserved for future folder access. Version 1 does not grant access from this table. */
@Entity({ name: 'library_permissions' })
export class LibraryPermission {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'organisation_id' })
  organisationId: number;

  @Column({ name: 'item_id' })
  itemId: number;

  @Column({ name: 'principal_type', length: 16 })
  principalType: string;

  @Column({ name: 'principal_id' })
  principalId: number;

  @Column({ length: 16 })
  access: string;

  @Column({ name: 'created_by' })
  createdBy: number;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
