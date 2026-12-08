import { ApiProperty } from '@nestjs/swagger';
import { BaseRequest } from '../../base/request/base.request';

export class GetCompaniesDto extends BaseRequest {
  @ApiProperty({ required: false, description: 'active | deleted' })
  status?: string;

  @ApiProperty({ required: false, description: '1 | true — Deleted tab (same as status=deleted)' })
  includeDeleted?: string | boolean;
}
