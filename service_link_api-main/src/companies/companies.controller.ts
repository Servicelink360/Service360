import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { customHttpCode } from '../helpers/util';
import { userType } from '../constants/user';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { GetCompaniesDto } from './dto/get-companies.dto';

const AdminOnly = () => UseGuards(JwtAuthGuard, RolesGuard);

@ApiTags('Companies')
@Controller({
  path: 'companies',
  version: ['1'],
})
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  async findAll(@Res() res, @Query() query: GetCompaniesDto) {
    return customHttpCode(res, await this.companiesService.findAll(query));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('options')
  async options(@Res() res) {
    return customHttpCode(res, await this.companiesService.getAllOptions());
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('deleted/count')
  async deletedCount(@Res() res) {
    return customHttpCode(res, await this.companiesService.countDeletedTab());
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Post()
  async create(@Res() res, @Body() body: CreateCompanyDto, @Request() req) {
    return customHttpCode(res, await this.companiesService.create(body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Patch(':id/restore')
  async restore(@Res() res, @Param('id', ParseIntPipe) id: number) {
    return customHttpCode(res, await this.companiesService.restore(id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Patch(':id')
  async update(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateCompanyDto,
  ) {
    return customHttpCode(res, await this.companiesService.update(id, body));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id/purge')
  async purge(@Res() res, @Param('id', ParseIntPipe) id: number) {
    return customHttpCode(res, await this.companiesService.purge(id));
  }

  @AdminOnly()
  @Roles(userType.ADMIN)
  @ApiBearerAuth()
  @Delete(':id')
  async remove(@Res() res, @Param('id', ParseIntPipe) id: number) {
    return customHttpCode(res, await this.companiesService.remove(id));
  }
}
