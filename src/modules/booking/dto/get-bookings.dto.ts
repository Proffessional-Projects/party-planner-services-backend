import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsOptional,
  Min,
  IsMongoId,
  IsDateString,
  IsEnum,
  IsString,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BOOKING_SORT, BOOKING_STATUS } from '../constants/enums';

export class GetBookingsDto {
  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filter by vendor ID (for vendors/admins)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsOptional()
  vendorId?: string;

  @ApiPropertyOptional({
    description: 'Filter by customer ID (for admins)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({
    description: 'Filter by specific date',
    example: '2024-12-25',
  })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({
    enum: BOOKING_SORT,
    description: 'Sort bookings',
    example: BOOKING_SORT.MOST_URGENT,
  })
  @IsEnum(BOOKING_SORT)
  @IsOptional()
  sort?: BOOKING_SORT;

  @ApiPropertyOptional({
    enum: BOOKING_STATUS,
    description: 'Filter by booking status',
    example: BOOKING_STATUS.NEW_REQUESTS,
  })
  @IsEnum(BOOKING_STATUS)
  @IsOptional()
  status?: BOOKING_STATUS;

  @ApiPropertyOptional({
    description: 'Search in listing title and description',
    example: 'party equipment',
  })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    description: 'Exclude new requests bookings from the response',
    example: true,
    default: false,
  })
  @IsBoolean()
  @Type(() => Boolean)
  @IsOptional()
  excludeNewRequests?: boolean;
}
