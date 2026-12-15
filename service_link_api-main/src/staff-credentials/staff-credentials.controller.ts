import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { customHttpCode } from '../helpers/util';
import { IUserInfo } from '../interfaces/IUserInfo';
import { StaffCredentialsService } from './staff-credentials.service';

@ApiTags('Staff Credentials')
@Controller({
  path: 'staff-credentials',
  version: ['1'],
})
export class StaffCredentialsController {
  constructor(private readonly service: StaffCredentialsService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  async snapshot(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.snapshot(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('mine')
  async mine(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.mySnapshot(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('categories')
  async createCategory(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.createCategory(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('categories/:slug')
  async updateCategory(
    @Res() res,
    @Param('slug') slug: string,
    @Body() body,
    @Request() req,
  ) {
    const user: IUserInfo = req.user;
    return customHttpCode(
      res,
      await this.service.updateCategory(user, slug, body || {}),
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('categories/:slug')
  async deleteCategory(@Res() res, @Param('slug') slug: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.deleteCategory(user, slug));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Put('roles')
  async saveRoles(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.saveRoles(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('staff')
  async upsertStaff(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.upsertStaff(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('staff/sync-directory')
  async syncDirectory(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.syncDirectoryStaff(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('reminders/send')
  async sendReminders(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.sendReminders(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('staff/:staffUserId')
  async removeStaff(
    @Res() res,
    @Param('staffUserId') staffUserId: string,
    @Request() req,
  ) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.removeStaff(user, staffUserId));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('docs')
  async createDoc(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.createDoc(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('docs/:id')
  async updateDoc(
    @Res() res,
    @Param('id') id: string,
    @Body() body,
    @Request() req,
  ) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.updateDoc(user, id, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('docs/:id/delete')
  async softDeleteDoc(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.softDeleteDoc(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('docs/:id/restore')
  async restoreDoc(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.restoreDoc(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('docs/:id')
  async hardDeleteDoc(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.hardDeleteDoc(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('docs/purge-deleted')
  async purgeDeletedDocs(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.service.purgeDeletedDocs(user));
  }
}
