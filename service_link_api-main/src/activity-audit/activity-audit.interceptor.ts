import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { ActivityAuditService } from './activity-audit.service';

@Injectable()
export class ActivityAuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: ActivityAuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(
      tap(() => {
        const res = context.switchToHttp().getResponse();
        const status = Number(res?.statusCode || res?.raw?.statusCode || 200);
        if (status >= 400) return;
        void this.audit.recordRequest(req?.user, req, 'success').catch(() => undefined);
      }),
      catchError((err) => {
        const status = Number(err?.status || err?.statusCode || 0);
        if (status === 401 || status === 403) {
          void this.audit.recordRequest(req?.user, req, 'denied').catch(() => undefined);
        }
        return throwError(() => err);
      }),
    );
  }
}