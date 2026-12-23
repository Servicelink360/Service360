import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppService } from './app.service';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { ConfigModule } from '@nestjs/config';
import databaseConfig from './config/database.config'
import authConfig from './config/auth.config'
import appConfig from './config/app.config';
import { CommonModule } from './common/common.module';
import { WinstonModule } from 'nest-winston';
import { join } from 'path';
import * as winston from 'winston';
import { UploadModule } from './upload/upload.module';
import { RedisModule } from '@nestjs-modules/ioredis';
import config from './config';
import { RolesModule } from './roles/roles.module';
import { ServicesModule } from './services/services.module';
import { PositionsModule } from './positions/positions.module';
import { GroupsModule } from './groups/groups.module';
import { SitesModule } from './sites/sites.module';
import { SettingsModule } from './settings/settings.module';
import { TasksModule } from './tasks/tasks.module';
import { ReportTemplatesModule } from './report-templates/report-templates.module';
import { UserTasksModule } from './user-tasks/user-tasks.module';
import { LogsModule } from './logs/logs.module';
import { TicketsModule } from './tickets/tickets.module';
import { ReportFaultsModule } from './report-faults/report-faults.module';
import { UserDailyJobsModule } from './user-daily-job/user-daily-jobs.module';
import { AdminModule } from './admin/admin.module';
import { MessagesModule } from './messages/messages.module';
import { CompaniesModule } from './companies/companies.module';
import { DeployStatusController } from './deploy-status.controller';
import { ContactModule } from './contact/contact.module';
import { PublicModule } from './public/public.module';
import { FaultIssuesModule } from './fault-issues/fault-issues.module';
import { CustomerPersonnelModule } from './customer-personnel/customer-personnel.module';
import { AdminPersonnelModule } from './admin-personnel/admin-personnel.module';
import { InvoicesModule } from './invoices/invoices.module';
import { ConsumablesModule } from './consumables/consumables.module';
import { PpeModule } from './ppe/ppe.module';
import { AssetsModule } from './assets/assets.module';
import { StaffCredentialsModule } from './staff-credentials/staff-credentials.module';
import { TrainingModule } from './training/training.module';
import { ToolboxModule } from './toolbox/toolbox.module';
import { MonthlyReportsModule } from './monthly-reports/monthly-reports.module';
import { FieldPhotosModule } from './field-photos/field-photos.module';
import { MeetingsModule } from './meetings/meetings.module';
import { OrganisationsModule } from './organisations/organisations.module';
import { LibraryModule } from './library/library.module';
import { ActivityAuditModule } from './activity-audit/activity-audit.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      load: [
        appConfig,
        databaseConfig,
        authConfig,
      ],
    }),
    WinstonModule.forRoot({
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({
          dirname: join(__dirname, './../log/error/'), //path to where save loggin result 
          filename: 'error.log', //name of file where will be saved logging result
          level: 'error',
        }),
        new winston.transports.File({
          dirname: join(__dirname, './../log/info/'),
          filename: 'info.log',
          level: 'info',
        }),
      ],
      format: winston.format.combine(
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      exitOnError: false
    }),
    RedisModule.forRoot({
      config: {
        url: 'redis://' + config.REDIS_IP + ':' + config.REDIS_PORT,
        password: config.REDIS_PASSWORD,
        // Without this, signIn can hang for minutes when Redis is down (commands queue + retry).
        enableOfflineQueue: false,
        maxRetriesPerRequest: 3,
        connectTimeout: 10_000,
      },
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    AuthModule,
    CommonModule,
    UploadModule,
    RolesModule,
    ServicesModule,
    PositionsModule,
    GroupsModule,
    SitesModule,
    SettingsModule,
    TasksModule,
    ReportTemplatesModule,
    UserTasksModule,
    LogsModule,
    TicketsModule,
    ReportFaultsModule,
    UserDailyJobsModule,
    AdminModule,
    MessagesModule,
    CompaniesModule,
    ContactModule,
    PublicModule,
    FaultIssuesModule,
    CustomerPersonnelModule,
    AdminPersonnelModule,
    InvoicesModule,
    ConsumablesModule,
    PpeModule,
    AssetsModule,
    StaffCredentialsModule,
    TrainingModule,
    ToolboxModule,
    MonthlyReportsModule,
    FieldPhotosModule,
    MeetingsModule,
    OrganisationsModule,
    LibraryModule,
    ActivityAuditModule,
  ],
  controllers: [DeployStatusController],
  providers: [
    AppService,
    /** Default-deny: every route needs JWT unless marked @Public(). */
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],

})
export class AppModule { }
