import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomerCompany } from '../users/entities/customer-company.entity';
import { Customer } from '../users/entities/customer.entity';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';
import { RolesGuard } from '../auth/guards/roles.guard';

@Module({
  imports: [TypeOrmModule.forFeature([CustomerCompany, Customer])],
  controllers: [CompaniesController],
  providers: [CompaniesService, RolesGuard],
  exports: [CompaniesService],
})
export class CompaniesModule {}
