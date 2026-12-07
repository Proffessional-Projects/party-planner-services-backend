import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsString,
  IsNumber,
  IsObject,
  IsOptional,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

export class LocationDto {
  @ApiPropertyOptional({ type: Number, description: 'Latitude coordinate' })
  @IsNumber()
  @IsOptional()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ type: Number, description: 'Longitude coordinate' })
  @IsNumber()
  @IsOptional()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({
    type: String,
    description: 'Address of the location',
  })
  @IsString()
  @IsOptional()
  address?: string;
}

export class UpdateCartDto {
  @ApiPropertyOptional({
    description: 'Booking date (calendar field)',
    example: '2024-12-25',
  })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({
    description: 'Booking time (required for perHour rate type)',
    example: '14:00',
  })
  @IsString()
  @IsOptional()
  time?: string;

  @ApiPropertyOptional({
    description: 'Duration of the booking (required for perHour rate type)',
    example: '4 hours',
  })
  @IsString()
  @IsOptional()
  duration?: string;

  @ApiPropertyOptional({
    description:
      'Number of heads per category (required for perHead rate type, e.g., {table: 10, chair: 20})',
    type: Object,
    example: { table: 10, chair: 20 },
  })
  @IsObject()
  @IsOptional()
  perHeadCounts?: Record<string, number>;

  @ApiPropertyOptional({
    description: 'Customer address for delivery/service',
    type: LocationDto,
  })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsOptional()
  customerAddress?: LocationDto;

  @ApiPropertyOptional({
    description: 'Special requests from the customer',
    example: 'Please bring extra equipment',
  })
  @IsString()
  @IsOptional()
  specialRequests?: string;

  @ApiPropertyOptional({
    description: 'Total price for the booking',
    example: 500,
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  price?: number;
}
