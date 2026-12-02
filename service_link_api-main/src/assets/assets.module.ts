import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomerCompany } from '../users/entities/customer-company.entity';
import { AssetsAnalyticsService } from './assets-analytics.service';
import { AssetsController } from './assets.controller';
import { AssetsOpsService } from './assets-ops.service';
import { AssetsService } from './assets.service';
import { Asset } from './entities/asset.entity';
import { AssetCategory } from './entities/asset-category.entity';
import { AssetAllocation } from './entities/asset-allocation.entity';
import { AssetInspection } from './entities/asset-inspection.entity';
import { AssetLifecycle } from './entities/asset-lifecycle.entity';
import { AssetMaintenance } from './entities/asset-maintenance.entity';
import { AssetMovement } from './entities/asset-movement.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Asset,
      AssetCategory,
      AssetMaintenance,
      AssetInspection,
      AssetAllocation,
      AssetMovement,
      AssetLifecycle,
      CustomerCompany,
    ]),
  ],
  controllers: [AssetsController],
  providers: [AssetsService, AssetsOpsService, AssetsAnalyticsService],
  exports: [AssetsService, AssetsOpsService, AssetsAnalyticsService],
})
export class AssetsModule {}
