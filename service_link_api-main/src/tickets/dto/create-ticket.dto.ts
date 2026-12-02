import { ApiProperty } from "@nestjs/swagger"

export class CreateTicketDto {

    @ApiProperty()
    subject: string

    @ApiProperty()
    customerId: number

    @ApiProperty()
    customerName: string
    
    @ApiProperty()
    companyName:string

    @ApiProperty({ required: false })
    siteId?: number

    @ApiProperty({ required: false })
    isOtherSite?: boolean

    @ApiProperty()
    siteName: string


    @ApiProperty({ required: false })
    serviceId?: number


    @ApiProperty({ required: false })
    serviceName?: string


    @ApiProperty()
    priority: number

    @ApiProperty()
    message: string

    @ApiProperty()
    attachFiles: string
}
