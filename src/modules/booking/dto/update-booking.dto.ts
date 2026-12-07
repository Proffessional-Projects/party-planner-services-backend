import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsBoolean,
  IsDateString,
  IsOptional,
  Min,
  IsEnum,
} from 'class-validator';
import { BOOKING_STATUS } from '../constants/enums';

export class UpdateBookingDto {
  @ApiPropertyOptional({
    description: 'Booking date',
    example: '2024-12-25',
  })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({
    description: 'Booking time',
    example: '14:00',
  })
  @IsString()
  @IsOptional()
  time?: string;

  @ApiPropertyOptional({
    description: 'Duration of the booking',
    example: '4 hours',
  })
  @IsString()
  @IsOptional()
  duration?: string;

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

  @ApiPropertyOptional({
    description: 'Payment status',
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  isPaid?: boolean;

  @ApiProperty({
    description: 'Booking status',
    enum: BOOKING_STATUS,
    example: BOOKING_STATUS.CONFIRMED,
  })
  @IsEnum(BOOKING_STATUS)
  @IsOptional()
  status?: BOOKING_STATUS;
}
