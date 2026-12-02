import { ApiProperty } from '@nestjs/swagger';

export class CreateInvoiceDto {
  @ApiProperty()
  customerId: number;

  @ApiProperty({ required: false })
  customerName?: string;

  @ApiProperty({ required: false })
  companyName?: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ required: false })
  notes?: string;

  @ApiProperty({ required: false, description: 'JSON string array of uploaded file URLs' })
  attachFiles?: string;

  @ApiProperty({ required: false })
  invoiceNumber?: string;

  @ApiProperty({ required: false })
  invoiceDate?: string;

  @ApiProperty({ required: false })
  dueDate?: string;

  @ApiProperty({ required: false })
  poNumber?: string;

  @ApiProperty({ required: false })
  contractReference?: string;

  @ApiProperty({ required: false })
  siteId?: number;

  @ApiProperty({ required: false })
  siteName?: string;

  @ApiProperty({ required: false })
  serviceId?: number;

  @ApiProperty({ required: false })
  serviceName?: string;

  @ApiProperty({ required: false })
  servicePeriodFrom?: string;

  @ApiProperty({ required: false })
  servicePeriodTo?: string;

  @ApiProperty({ required: false })
  amountExclGst?: number;

  @ApiProperty({ required: false })
  gstAmount?: number;

  @ApiProperty({ required: false })
  totalInclGst?: number;

  @ApiProperty({ required: false })
  amountPaid?: number;

  @ApiProperty({ required: false, description: 'draft | issued | unpaid | paid | …' })
  status?: string;

  @ApiProperty({ required: false })
  clientVisible?: boolean;
}
