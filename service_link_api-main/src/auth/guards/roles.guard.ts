import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { ActivityAuditService } from '../../activity-audit/activity-audit.service';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly activityAudit: ActivityAuditService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<number[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) {
      return true;
    }
    const request = context.switchToHttp().getRequest();
    const userType = +(request?.user?.type ?? 0);
    const allowed = roles.includes(userType);
    if (!allowed) {
      void this.activityAudit.recordSecurity({
        userId: Number(request?.user?.userId) || null,
        eventType: 'permission_violation',
        severity: 'high',
        summary: 'Permission denied',
        details: { path: String(request?.url || '').slice(0, 180), userType },
      }).catch(() => undefined);
    }
    return allowed;
  }
}
