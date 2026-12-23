import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, MaxLength, MinLength } from 'class-validator';

export class AcceptStaffInviteDto {
  @ApiProperty({ required: true, maxLength: 200 })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsNotEmpty()
  @MaxLength(200)
  token: string;

  @ApiProperty({ required: true, minLength: 6, maxLength: 50 })
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(50)
  password: string;
}
