import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StaffCredentialCategory } from './entities/staff-credential-category.entity';
import { StaffCredentialDoc } from './entities/staff-credential-doc.entity';
import { StaffCredentialRegister } from './entities/staff-credential-register.entity';
import { StaffCredentialRole } from './entities/staff-credential-role.entity';
import { StaffCredentialsController } from './staff-credentials.controller';
import { StaffCredentialsService } from './staff-credentials.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StaffCredentialCategory,
      StaffCredentialRole,
      StaffCredentialRegister,
      StaffCredentialDoc,
    ]),
  ],
  controllers: [StaffCredentialsController],
  providers: [StaffCredentialsService],
  exports: [StaffCredentialsService],
})
export class StaffCredentialsModule {}
