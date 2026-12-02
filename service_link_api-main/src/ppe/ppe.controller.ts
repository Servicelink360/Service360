import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { customHttpCode } from '../helpers/util';
import { IUserInfo } from '../interfaces/IUserInfo';
import { PpeAnalyticsService } from './ppe-analytics.service';
import { PpeService } from './ppe.service';

@ApiTags('PPE')
@Controller({
  path: 'ppe',
  version: ['1'],
})
export class PpeController {
  constructor(
    private readonly ppeService: PpeService,
    private readonly ppeAnalyticsService: PpeAnalyticsService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('analytics/overview')
  async analyticsOverview(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeAnalyticsService.overview(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('analytics/report')
  async analyticsReport(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeAnalyticsService.report(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('bootstrap')
  async bootstrap(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.bootstrap(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('staff-options')
  async staffOptions(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.staffOptions(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('site-options')
  async siteOptions(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.siteOptions(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  async snapshot(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.snapshot(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('categories')
  async listCategories(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.listCategories(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('categories')
  async createCategory(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.createCategory(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('categories/:id')
  async updateCategory(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.updateCategory(user, +id, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('categories/:id')
  async removeCategory(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.removeCategory(user, +id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('items')
  async listItems(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.listItems(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('items/deleted/count')
  async deletedItemsCount(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.countDeletedItems(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('items')
  async saveItem(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.saveItem(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('items/:id/restore')
  async restoreItem(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.restoreItem(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('items/:id')
  async deleteItem(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.deleteItem(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('allocations')
  async createAllocation(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.createAllocation(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('allocations/:id')
  async updateAllocation(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.updateAllocationStatus(user, id, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('allocations/:id')
  async deleteAllocation(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.deleteAllocation(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('inspections')
  async createInspection(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.createInspection(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('movements')
  async createMovement(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.ppeService.createMovement(user, body || {}));
  }
}
