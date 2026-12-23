import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { OrganisationsModule } from '../organisations/organisations.module';
import { UserTasksModule } from '../user-tasks/user-tasks.module';
import { LibraryActivity } from './entities/library-activity.entity';
import { LibraryFileVersion } from './entities/library-file-version.entity';
import { LibraryItem } from './entities/library-item.entity';
import { LibraryPermission } from './entities/library-permission.entity';
import { LibraryController } from './library.controller';
import { LibraryService } from './library.service';
import { LibraryStorageService } from './library-storage.service';
import { ActivityAuditModule } from '../activity-audit/activity-audit.module';

@Module({
  imports: [
    AuthModule,
    OrganisationsModule,
    ActivityAuditModule,
    UserTasksModule,
    TypeOrmModule.forFeature([
      LibraryItem,
      LibraryFileVersion,
      LibraryActivity,
      LibraryPermission,
    ]),
  ],
  controllers: [LibraryController],
  providers: [LibraryService, LibraryStorageService],
})
export class LibraryModule {}
