import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'organisation_memberships' })
export class OrganisationMembership {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'organisation_id' })
  organisationId: number;

  @Column({ name: 'user_id' })
  userId: number;

  @Column({ name: 'org_role', length: 32 })
  orgRole: string;

  @Column({ length: 32 })
  status: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
