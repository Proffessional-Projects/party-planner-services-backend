import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  Min,
  Max,
  IsBoolean,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import {
  LISTING_TYPE,
  LISTING_SORT,
  DELIVERY_OPTION,
  LISTING_STATUS,
} from '../constants/enums';

export class GetListingsDto {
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
    enum: LISTING_TYPE,
    description: 'Filter by listing type',
  })
  @IsEnum(LISTING_TYPE)
  @IsOptional()
  listingType?: LISTING_TYPE;

  @ApiPropertyOptional({ description: 'Filter by category' })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({
    description: 'Latitude for location-based filtering',
    example: 24.8643584,
  })
  @IsNumber()
  @Min(-90)
  @Max(90)
  @Type(() => Number)
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({
    description: 'Longitude for location-based filtering',
    example: 67.059712,
  })
  @IsNumber()
  @Min(-180)
  @Max(180)
  @Type(() => Number)
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({
    description: 'Radius in miles for location-based filtering',
    example: 10,
    enum: [5, 10, 25, 50, 100],
  })
  @IsNumber()
  @IsEnum([5, 10, 25, 50, 100])
  @Type(() => Number)
  @IsOptional()
  radius?: number;

  @ApiPropertyOptional({ description: 'Search by description' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ description: 'Minimum price filter' })
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Maximum price filter' })
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  maxPrice?: number;

  @ApiPropertyOptional({
    description: 'Minimum rating filter (0-5)',
    minimum: 0,
    maximum: 5,
  })
  @IsNumber()
  @Min(0)
  @Max(5)
  @Type(() => Number)
  @IsOptional()
  minRating?: number;

  @ApiPropertyOptional({
    enum: LISTING_SORT,
    description: 'Sort listings',
  })
  @IsEnum(LISTING_SORT)
  @IsOptional()
  sort?: LISTING_SORT;

  @ApiPropertyOptional({
    description: 'Show only listings from verified/approved vendors',
    default: false,
  })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  @IsBoolean()
  @IsOptional()
  verifiedOnly?: boolean;

  @ApiPropertyOptional({
    enum: DELIVERY_OPTION,
    description: 'Filter by delivery option',
    example: DELIVERY_OPTION.VENDOR_LOCATION,
  })
  @IsEnum(DELIVERY_OPTION)
  @IsOptional()
  deliveryOptions?: DELIVERY_OPTION;

  @ApiPropertyOptional({
    description: 'Show only favorite listings of the logged-in user',
    default: false,
  })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  @IsBoolean()
  @IsOptional()
  favoritesOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by location address (case-insensitive search)',
    example: 'Karachi',
  })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({
    description: 'User ID for filtering favorites or adding isFavorite field',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  @IsOptional()
  userId?: string;

  @ApiPropertyOptional({
    enum: LISTING_STATUS,
    description:
      'Filter by listing status (PENDING, APPROVED, SUSPENDED, REJECTED)',
    example: LISTING_STATUS.APPROVED,
  })
  @IsEnum(LISTING_STATUS)
  @IsOptional()
  status?: LISTING_STATUS;
}
