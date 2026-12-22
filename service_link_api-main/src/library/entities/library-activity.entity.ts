import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'library_activity' })
export class LibraryActivity {
  @PrimaryGeneratedColumn()
  id: string;

  @Column({ name: 'organisation_id' })
  organisationId: number;

  @Column({ name: 'user_id' })
  userId: number;

  @Column({ name: 'item_id', nullable: true })
  itemId: number | null;

  @Column({ length: 32 })
  action: string;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
