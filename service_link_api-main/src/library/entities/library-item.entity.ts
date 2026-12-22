import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'library_items' })
export class LibraryItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'organisation_id' })
  organisationId: number;

  @Column({ name: 'parent_id', nullable: true })
  parentId: number | null;

  @Column({ length: 255 })
  name: string;

  @Column({ name: 'item_type', length: 16 })
  itemType: 'folder' | 'file';

  @Column({ name: 'mime_type', length: 127, nullable: true })
  mimeType: string | null;

  @Column({ name: 'size_bytes', type: 'bigint', nullable: true })
  sizeBytes: string | null;

  @Column({ name: 'storage_key', length: 512, nullable: true })
  storageKey: string | null;

  @Column({ name: 'created_by' })
  createdBy: number;

  @Column({ name: 'updated_by' })
  updatedBy: number;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ name: 'deleted_by', nullable: true })
  deletedBy: number | null;

  @Column({ name: 'original_parent_id', nullable: true })
  originalParentId: number | null;

  @Column({ name: 'deletion_batch_id', type: 'uuid', nullable: true })
  deletionBatchId: string | null;

  @Column({ name: 'content_text', type: 'text', nullable: true })
  contentText: string | null;
}
