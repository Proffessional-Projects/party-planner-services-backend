import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { LISTING_STATUS } from '../../listing-management/constants/enums';

export class UpdateListingStatusDto {
  @ApiProperty({
    enum: LISTING_STATUS,
    description: 'New status for the listing',
    example: LISTING_STATUS.APPROVED,
  })
  @IsEnum(LISTING_STATUS)
  @IsNotEmpty()
  status: LISTING_STATUS;

  @ApiPropertyOptional({
    description: 'Reason or notes for the status change',
    example: 'Listing approved after review',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

