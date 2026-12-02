import { ApiProperty } from '@nestjs/swagger';
import { BaseRequest } from '../../base/request/base.request';

export class GetInvoicesDto extends BaseRequest {
  @ApiProperty({ required: false })
  startDate?: string;

  @ApiProperty({ required: false })
  endDate?: string;

  @ApiProperty({
    required: false,
    description:
      'active | deleted | all | draft | drafts | outstanding | paid | overdue | issued | unpaid',
  })
  status?: string;

  @ApiProperty({ required: false })
  companyName?: string;
}
