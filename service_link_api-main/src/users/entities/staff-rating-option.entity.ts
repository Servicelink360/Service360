import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'staff_rating_options' })
export class StaffRatingOption {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 40, unique: true })
  label: string;

  @Column({ name: 'sort_order', default: 100 })
  sortOrder: number;

  @Column({ name: 'is_default', default: false })
  isDefault: boolean;

  @Column({ name: 'created_at', type: 'timestamp', default: () => 'NOW()' })
  createdAt: Date;
}
