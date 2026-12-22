import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'library_file_versions' })
export class LibraryFileVersion {
  @PrimaryGeneratedColumn()
  id: string;

  @Column({ name: 'organisation_id' })
  organisationId: number;

  @Column({ name: 'item_id' })
  itemId: number;

  @Column({ name: 'version_no' })
  versionNo: number;

  @Column({ name: 'storage_key', length: 512 })
  storageKey: string;

  @Column({ name: 'mime_type', length: 127 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'bigint' })
  sizeBytes: string;

  @Column({ name: 'checksum_sha256', length: 64, nullable: true })
  checksumSha256: string | null;

  @Column({ name: 'created_by' })
  createdBy: number;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
