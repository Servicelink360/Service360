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
import { AssetsAnalyticsService } from './assets-analytics.service';
import { AssetsOpsService } from './assets-ops.service';
import { AssetsService } from './assets.service';
import { CreateAssetDto } from './dto/create-asset.dto';
import { GetAssetsDto } from './dto/get-assets.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';

@ApiTags('Assets')
@Controller({
  path: 'assets',
  version: ['1'],
})
export class AssetsController {
  constructor(
    private readonly assetsService: AssetsService,
    private readonly assetsOpsService: AssetsOpsService,
    private readonly assetsAnalyticsService: AssetsAnalyticsService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post()
  async create(@Res() res, @Body() body: CreateAssetDto, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.create(user, body));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  async findAll(@Res() res, @Query() body: GetAssetsDto, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.findAll(user, body));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('deleted/count')
  async deletedCount(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.countDeletedTab(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('bootstrap')
  async bootstrap(@Res() res, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.bootstrap(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('staff-options')
  async staffOptions(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.staffOptions(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('site-options')
  async siteOptions(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.siteOptions(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('analytics/overview')
  async analyticsOverview(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsAnalyticsService.overview(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('analytics/report')
  async analyticsReport(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsAnalyticsService.report(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('analytics/pdf')
  async analyticsPdf(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsAnalyticsService.generatePdf(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('reports/:key')
  async report(@Res() res, @Param('key') key: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.report(user, key));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('categories')
  async listCategories(@Res() res, @Query() query, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.listCategories(user, query || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('categories')
  async createCategory(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.createCategory(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('categories/:id')
  async updateCategory(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.updateCategory(user, +id, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('categories/:id')
  async removeCategory(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.removeCategory(user, +id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('maintenance')
  async createMaintenance(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.createMaintenance(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('maintenance/:id')
  async updateMaintenance(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(
      res,
      await this.assetsOpsService.updateMaintenance(user, id, body || {}),
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('maintenance/:id')
  async deleteMaintenance(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.deleteMaintenance(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('inspections')
  async createInspection(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.createInspection(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('inspections/:id')
  async updateInspection(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(
      res,
      await this.assetsOpsService.updateInspection(user, id, body || {}),
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('inspections/:id')
  async deleteInspection(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.deleteInspection(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('allocations')
  async createAllocation(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.createAllocation(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('allocations/:id')
  async updateAllocation(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(
      res,
      await this.assetsOpsService.updateAllocation(user, id, body || {}),
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('allocations/:id')
  async deleteAllocation(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.deleteAllocation(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('movements')
  async createMovement(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.createMovement(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('movements/:id')
  async updateMovement(@Res() res, @Param('id') id: string, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.updateMovement(user, id, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('movements/:id')
  async deleteMovement(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.deleteMovement(user, id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('lifecycle')
  async saveLifecycle(@Res() res, @Body() body, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsOpsService.saveLifecycle(user, body || {}));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get(':id')
  async findOne(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.findOne(user, +id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch(':id/restore')
  async restore(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.restore(user, +id));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch(':id')
  async update(
    @Res() res,
    @Param('id') id: string,
    @Body() body: UpdateAssetDto,
    @Request() req,
  ) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.update(user, +id, body));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete(':id')
  async remove(@Res() res, @Param('id') id: string, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.assetsService.remove(user, +id));
  }
}
