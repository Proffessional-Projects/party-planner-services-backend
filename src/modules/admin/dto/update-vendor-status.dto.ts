import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { USER_STATUS } from 'src/constants/user.constant';

export class UpdateVendorStatusDto {
  @ApiProperty({
    enum: [USER_STATUS.VERIFIED, USER_STATUS.REJECTED, USER_STATUS.SUSPENDED],
    description:
      'New status for the vendor (VERIFIED = approved, REJECTED = denied, SUSPENDED = suspended)',
    example: USER_STATUS.VERIFIED,
  })
  @IsEnum([USER_STATUS.VERIFIED, USER_STATUS.REJECTED, USER_STATUS.SUSPENDED])
  @IsNotEmpty()
  status: USER_STATUS.VERIFIED | USER_STATUS.REJECTED | USER_STATUS.SUSPENDED;

  @ApiPropertyOptional({
    description: 'Reason or notes for the status change',
    example: 'Vendor approved after verification',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}
