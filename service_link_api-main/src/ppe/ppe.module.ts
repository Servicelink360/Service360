import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PpeAllocation } from './entities/ppe-allocation.entity';
import { PpeCategory } from './entities/ppe-category.entity';
import { PpeInspection } from './entities/ppe-inspection.entity';
import { PpeItem } from './entities/ppe-item.entity';
import { PpeMovement } from './entities/ppe-movement.entity';
import { PpeAnalyticsService } from './ppe-analytics.service';
import { PpeController } from './ppe.controller';
import { PpeService } from './ppe.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([PpeItem, PpeCategory, PpeAllocation, PpeInspection, PpeMovement]),
  ],
  controllers: [PpeController],
  providers: [PpeService, PpeAnalyticsService],
  exports: [PpeService, PpeAnalyticsService],
})
export class PpeModule {}
