

import { Controller, Get, Post, Body, Patch, Param, Delete, Put, Query, Res, UseGuards, Request, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { customHttpCode } from '../helpers/util';
import { IUserInfo } from '../interfaces/IUserInfo';
import { userType } from '../constants/user';
import { ServicesService } from './services.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { GetServicesDto } from './dto/get-services.dto';
import {
  CreateServiceActivityDto,
  UpdateServiceActivityDto,
} from './dto/service-activity.dto';
import { FaultIssuesService } from '../fault-issues/fault-issues.service';
import { AddServiceFaultIssueDto } from '../fault-issues/dto/add-service-fault-issue.dto';
import { ReplaceServiceFaultIssuesDto } from '../fault-issues/dto/replace-service-fault-issues.dto';

const AdminOnly = () => UseGuards(JwtAuthGuard, RolesGuard);

@ApiTags("Services")
@Controller({
  path: 'services',
  version: ['1'],
})
export class ServicesController {
  constructor(
    private readonly servicesService: ServicesService,
    private readonly faultIssuesService: FaultIssuesService,
  ) {}
  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Post()
  async create(@Res() res, @Body() body: CreateServiceDto, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.servicesService.create(user, body));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  async findAll(@Res() res, @Query() body: GetServicesDto) {
    return customHttpCode(res, await this.servicesService.findAll(body));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('getAll')
  async getAll(@Res() res) {
    return customHttpCode(res, await this.servicesService.getAll());
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('deleted/count')
  async deletedCount(@Res() res) {
    return customHttpCode(res, await this.servicesService.countDeletedTab());
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('summary')
  async summary(@Res() res) {
    return customHttpCode(res, await this.servicesService.summaryCounts());
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get(':id/activities')
  async listActivities(@Res() res, @Param('id', ParseIntPipe) id: number) {
    return customHttpCode(res, await this.servicesService.listActivities(id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Post(':id/activities')
  async createActivity(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CreateServiceActivityDto,
  ) {
    return customHttpCode(res, await this.servicesService.createActivity(id, body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Patch(':id/activities/:activityId')
  async updateActivity(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Param('activityId', ParseIntPipe) activityId: number,
    @Body() body: UpdateServiceActivityDto,
  ) {
    return customHttpCode(res, await this.servicesService.updateActivity(id, activityId, body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id/activities/:activityId')
  async removeActivity(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Param('activityId', ParseIntPipe) activityId: number,
  ) {
    return customHttpCode(res, await this.servicesService.removeActivity(id, activityId));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get(':id/fault-issues')
  async listFaultIssues(@Res() res, @Param('id', ParseIntPipe) id: number) {
    return customHttpCode(res, await this.faultIssuesService.listForService(id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Post(':id/fault-issues')
  async addFaultIssue(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: AddServiceFaultIssueDto,
  ) {
    return customHttpCode(res, await this.faultIssuesService.addToService(id, body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id/fault-issues/:faultIssueId')
  async removeFaultIssue(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Param('faultIssueId', ParseIntPipe) faultIssueId: number,
  ) {
    return customHttpCode(res, await this.faultIssuesService.removeFromService(id, faultIssueId));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Put(':id/fault-issues')
  async replaceFaultIssues(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReplaceServiceFaultIssuesDto,
  ) {
    return customHttpCode(
      res,
      await this.faultIssuesService.replaceForService(id, body.faultIssueIds ?? []),
    );
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Patch(':id')
  async update(@Res() res, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateServiceDto, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.servicesService.update(user, id, body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id/purge')
  async purge(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.servicesService.purge(user, id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id')
  async remove(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.servicesService.remove(user, id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Patch(':id/restore')
  async restore(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    const user: IUserInfo = req.user;
    return customHttpCode(res, await this.servicesService.restore(user, id));
  }
}

