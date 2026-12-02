import { ApiProperty } from '@nestjs/swagger';

export class UpdateInvoiceDto {
  @ApiProperty({ required: false })
  title?: string;

  @ApiProperty({ required: false })
  notes?: string;

  @ApiProperty({ required: false })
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
  siteId?: number | null;

  @ApiProperty({ required: false })
  siteName?: string | null;

  @ApiProperty({ required: false })
  serviceId?: number | null;

  @ApiProperty({ required: false })
  serviceName?: string | null;

  @ApiProperty({ required: false })
  servicePeriodFrom?: string | null;

  @ApiProperty({ required: false })
  servicePeriodTo?: string | null;

  @ApiProperty({ required: false })
  amountExclGst?: number;

  @ApiProperty({ required: false })
  gstAmount?: number;

  @ApiProperty({ required: false })
  totalInclGst?: number;

  @ApiProperty({ required: false })
  amountPaid?: number;

  @ApiProperty({ required: false })
  status?: string;

  @ApiProperty({ required: false })
  clientVisible?: boolean;

  @ApiProperty({ required: false })
  customerId?: number;

  @ApiProperty({ required: false })
  customerName?: string;

  @ApiProperty({ required: false })
  companyName?: string;
}
