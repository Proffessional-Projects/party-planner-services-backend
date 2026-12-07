import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class GetMonthBookingsDto {
  @ApiProperty({
    description: 'Month (1-12)',
    example: 12,
    minimum: 1,
    maximum: 12,
  })
  @IsNumber()
  @Min(1)
  @Max(12)
  @Type(() => Number)
  month: number;

  @ApiProperty({
    description: 'Year (4 digits)',
    example: 2024,
    minimum: 2000,
  })
  @IsNumber()
  @Min(2000)
  @Type(() => Number)
  year: number;
}

