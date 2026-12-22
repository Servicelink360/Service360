import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganisationMembership } from './entities/organisation-membership.entity';
import { Organisation } from './entities/organisation.entity';
import { OrganisationContextService } from './organisation-context.service';

@Module({
  imports: [TypeOrmModule.forFeature([Organisation, OrganisationMembership])],
  providers: [OrganisationContextService],
  exports: [OrganisationContextService],
})
export class OrganisationsModule {}
