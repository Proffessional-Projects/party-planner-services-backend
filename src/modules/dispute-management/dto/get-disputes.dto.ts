import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsMongoId,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DISPUTE_STATUS, DISPUTE_SORT } from '../constants/enums';

export class GetDisputesDto {
  @ApiPropertyOptional({
    description: 'Page number for pagination',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    default: 10,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filter by dispute status',
    enum: DISPUTE_STATUS,
  })
  @IsOptional()
  @IsEnum(DISPUTE_STATUS)
  status?: DISPUTE_STATUS;

  @ApiPropertyOptional({
    description: 'Filter by vendor ID (admin only)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  vendorId?: string;

  @ApiPropertyOptional({
    description: 'Filter by customer ID (admin only)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @ApiPropertyOptional({
    description: 'Filter by booking ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  bookingId?: string;

  @ApiPropertyOptional({
    description: 'Sort order',
    enum: DISPUTE_SORT,
    default: DISPUTE_SORT.NEWEST,
  })
  @IsOptional()
  @IsEnum(DISPUTE_SORT)
  sort?: DISPUTE_SORT = DISPUTE_SORT.NEWEST;

  @ApiPropertyOptional({
    description: 'Search by comments or resolution text',
  })
  @IsOptional()
  @IsString()
  search?: string;
}
