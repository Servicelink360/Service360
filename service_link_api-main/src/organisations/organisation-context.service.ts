import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';

/**
 * Resolves the subscriber organisation from the authenticated user.
 * Client-supplied organisation ids are never accepted.
 */
@Injectable()
export class OrganisationContextService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async requireOrganisationId(user: IUserInfo): Promise<number> {
    const userId = Number(user?.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      throw new ForbiddenException('Organisation membership required');
    }

    const memberships = await this.dataSource.query(
      `SELECT organisation_id
       FROM public.organisation_memberships
       WHERE user_id = $1 AND status = 'active'
       ORDER BY organisation_id`,
      [userId],
    );
    if (memberships.length === 1) {
      return Number(memberships[0].organisation_id);
    }
    if (memberships.length > 1) {
      throw new ForbiddenException('Multiple organisation memberships are not supported yet');
    }

    const orgs = await this.dataSource.query(
      `SELECT id FROM public.organisations WHERE status = 'active' ORDER BY id`,
    );
    if (orgs.length !== 1) {
      throw new ForbiddenException('Organisation membership required');
    }

    const organisationId = Number(orgs[0].id);
    const role = Number(user?.type) === userType.ADMIN ? 'admin' : 'member';
    await this.dataSource.query(
      `INSERT INTO public.organisation_memberships (organisation_id, user_id, org_role, status)
       VALUES ($1, $2, $3, 'active')
       ON CONFLICT (organisation_id, user_id) DO NOTHING`,
      [organisationId, userId, role],
    );
    return organisationId;
  }
}
