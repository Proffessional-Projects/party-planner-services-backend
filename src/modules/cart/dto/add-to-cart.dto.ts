import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsMongoId,
  IsNotEmpty,
  IsEnum,
  IsDateString,
  IsString,
  IsNumber,
  IsObject,
  IsOptional,
  ValidateIf,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RATE_TYPE } from '../../listing-management/constants/enums';

export class LocationDto {
  @ApiProperty({ type: Number, description: 'Latitude coordinate' })
  @IsNumber()
  @IsNotEmpty()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ type: Number, description: 'Longitude coordinate' })
  @IsNumber()
  @IsNotEmpty()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiProperty({ type: String, description: 'Address of the location' })
  @IsString()
  @IsNotEmpty()
  address: string;
}

export class AddToCartDto {
  @ApiProperty({
    description: 'Listing ID to add to cart',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsNotEmpty()
  listingId: string;

  @ApiProperty({
    enum: RATE_TYPE,
    description: 'Rate type of the listing (fixed, perHead, or perHour)',
    example: RATE_TYPE.FIXED,
  })
  @IsEnum(RATE_TYPE)
  @IsNotEmpty()
  rateType: RATE_TYPE;

  @ApiProperty({
    description: 'Booking date (calendar field)',
    example: '2024-12-25',
  })
  @IsDateString()
  @IsNotEmpty()
  date: string;

  @ApiPropertyOptional({
    description: 'Booking time (required for perHour rate type)',
    example: '14:00',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsString()
  @IsNotEmpty()
  time?: string;

  @ApiPropertyOptional({
    description: 'Duration of the booking (required for perHour rate type)',
    example: '4 hours',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsString()
  @IsNotEmpty()
  duration?: string;

  @ApiPropertyOptional({
    description:
      'Number of heads per category (required for perHead rate type, e.g., {table: 10, chair: 20})',
    type: Object,
    example: { table: 10, chair: 20 },
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHEAD)
  @IsObject()
  @IsNotEmpty()
  perHeadCounts?: Record<string, number>;

  @ApiProperty({
    description: 'Customer address for delivery/service',
    type: LocationDto,
  })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsNotEmpty()
  customerAddress: LocationDto;

  @ApiPropertyOptional({
    description: 'Special requests from the customer',
    example: 'Please bring extra equipment',
  })
  @IsString()
  @IsOptional()
  specialRequests?: string;

  @ApiProperty({
    description: 'Total price for the booking',
    example: 500,
  })
  @IsNumber()
  @Min(0)
  @IsNotEmpty()
  price: number;
}
