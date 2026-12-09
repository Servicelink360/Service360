import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/** Restrict route to one or more userType values (ADMIN=3, STAFF=2, CUSTOMER=1). */
export const Roles = (...roles: number[]) => SetMetadata(ROLES_KEY, roles);
