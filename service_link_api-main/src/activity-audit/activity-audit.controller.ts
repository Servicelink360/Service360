import { Body, Controller, Get, Param, Patch, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { userType } from '../constants/user';
import { customHttpCode } from '../helpers/util';
import { IUserInfo } from '../interfaces/IUserInfo';
import { ActivityAuditQueryService } from './activity-audit-query.service';
import { ActivityAuditService } from './activity-audit.service';

const AdminAudit = () => UseGuards(JwtAuthGuard, RolesGuard);

@ApiTags('Activity & Audit')
@ApiBearerAuth()
@Controller({ path: 'activity-audit', version: ['1'] })
export class ActivityAuditController {
  constructor(
    private readonly audit: ActivityAuditService,
    private readonly query: ActivityAuditQueryService,
  ) {}

  @Post('heartbeat')
  async heartbeat(@Res() res, @Request() req) {
    return customHttpCode(res, await this.audit.heartbeat(req.user as IUserInfo, (req.user as any)?.sid));
  }

  @Post('logout')
  async logout(@Res() res, @Request() req) {
    await this.audit.recordLogout(req.user as IUserInfo, (req.user as any)?.sid);
    return customHttpCode(res, { code: 1, message: 'Success' });
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('overview')
  async overview(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.overview(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('timeline')
  async timeline(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.timeline(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('users/export')
  async exportUsers(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.exportUsers(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('users/:id')
  async userHistory(@Res() res, @Request() req, @Param('id') id: string, @Query() query) {
    return customHttpCode(res, await this.query.userHistory(req.user as IUserInfo, Number(id), query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('users')
  async users(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.users(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('logins')
  async logins(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.logins(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('audit')
  async auditLog(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.auditLog(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('sessions')
  async sessions(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.sessions(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Post('sessions/revoke-user')
  async revokeUser(@Res() res, @Request() req, @Body() body: { userId: number }) {
    return customHttpCode(res, await this.query.revokeUserSessions(req.user as IUserInfo, Number(body?.userId)));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Post('sessions/:id/revoke')
  async revokeSession(@Res() res, @Request() req, @Param('id') id: string) {
    return customHttpCode(res, await this.query.revokeSession(req.user as IUserInfo, id));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('security')
  async security(@Res() res, @Request() req, @Query() query) {
    return customHttpCode(res, await this.query.security(req.user as IUserInfo, query || {}));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Get('settings')
  async getSettings(@Res() res, @Request() req) {
    return customHttpCode(res, await this.query.getSettings(req.user as IUserInfo));
  }

  @AdminAudit()
  @Roles(userType.ADMIN)
  @Patch('settings')
  async updateSettings(@Res() res, @Request() req, @Body() body) {
    return customHttpCode(res, await this.query.updateSettings(req.user as IUserInfo, body || {}));
  }
}
