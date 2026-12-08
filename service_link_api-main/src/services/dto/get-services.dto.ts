import { ApiProperty } from "@nestjs/swagger";
import { BaseRequest } from "../../base/request/base.request";
export class GetServicesDto extends BaseRequest {
  
    @ApiProperty({
      required: false,
      default: 'name',
      description: 'id | name | createdAt | siteCount | customerCount | companyCount | staffCount | taskCount',
    })
    orderBy: string

    @ApiProperty({ required: false, description: 'active | deleted' })
    status?: string

    @ApiProperty({ required: false, description: '1 | true — Deleted tab (same as status=deleted)' })
    includeDeleted?: string | boolean

    @ApiProperty({ required: false, description: 'simple | detailed — catalogue frequency filter' })
    frequencyType?: string

}
