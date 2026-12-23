import { Global, Module, forwardRef } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { OrganisationsModule } from '../organisations/organisations.module';
import { ActivityAuditController } from './activity-audit.controller';
import { ActivityAuditInterceptor } from './activity-audit.interceptor';
import { ActivityAuditQueryService } from './activity-audit-query.service';
import { ActivityAuditService } from './activity-audit.service';

@Global()
@Module({
  imports: [forwardRef(() => AuthModule), OrganisationsModule],
  controllers: [ActivityAuditController],
  providers: [
    ActivityAuditService,
    ActivityAuditQueryService,
    { provide: APP_INTERCEPTOR, useClass: ActivityAuditInterceptor },
  ],
  exports: [ActivityAuditService],
})
export class ActivityAuditModule {}