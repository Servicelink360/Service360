import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { firstValueFrom, isObservable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ActivityAuditService } from '../../activity-audit/activity-audit.service';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly activityAudit: ActivityAuditService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const result = super.canActivate(context);
    const activated = isObservable(result) ? await firstValueFrom(result) : await result;
    if (!activated) return false;
    const request = context.switchToHttp().getRequest();
    const sid = request?.user?.sid;
    const userId = Number(request?.user?.userId);
    let active = true;
    if (sid) {
      active = await this.activityAudit.assertSessionActive(String(sid), userId);
    } else if (userId && await this.activityAudit.userHasTrackedSession(userId)) {
      active = Boolean(await this.activityAudit.latestActiveSession(userId));
    }
    if (!active) {
      await this.activityAudit.recordSecurity({
        userId: userId || null,
        eventType: 'invalid_or_expired_authentication',
        severity: 'high',
        summary: 'Revoked or expired session rejected',
      }).catch(() => undefined);
      throw new UnauthorizedException();
    }
    return true;
  }

  handleRequest(err, user, info, context: ExecutionContext) {
    if (err || !user) {
      const request = context.switchToHttp().getRequest();
      void this.activityAudit.recordSecurity({
        eventType: 'invalid_or_expired_authentication',
        severity: 'medium',
        summary: 'Invalid or expired authentication',
        details: { path: String(request?.url || '').slice(0, 180) },
      }).catch(() => undefined);
      throw err || new UnauthorizedException();
    }
    return user;
  }
}
