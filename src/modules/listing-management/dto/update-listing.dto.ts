import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEnum,
  IsNumber,
  IsArray,
  ValidateNested,
  IsOptional,
  Min,
  ArrayMinSize,
  ArrayNotEmpty,
  ValidateIf,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LISTING_TYPE, RATE_TYPE } from '../constants/enums';
import { LocationDto } from './create-listing.dto';
import { MediaFileDto } from 'src/dto/media-file.dto';

export class UpdateListingDto {
  @ApiPropertyOptional({
    enum: LISTING_TYPE,
    description: 'Type of listing',
  })
  @IsEnum(LISTING_TYPE)
  @IsOptional()
  listingType?: LISTING_TYPE;

  @ApiPropertyOptional({
    description: 'Category of the listing',
    type: [String],
    example: ['category1', 'category2'],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsOptional()
  category?: string[];

  @ApiPropertyOptional({ description: 'Detailed description of the listing' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Location coordinates where service is provided',
    type: LocationDto,
  })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsOptional()
  location?: LocationDto;

  @ApiPropertyOptional({
    description: 'Minimum hours required (required if rateType is perHour)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsNumber()
  @Min(1)
  @IsOptional()
  minimumHours?: number;

  @ApiPropertyOptional({
    description: 'Maximum hours allowed (required if rateType is perHour)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsNumber()
  @Min(1)
  @IsOptional()
  maximumHours?: number;

  @ApiPropertyOptional({ description: 'Title of the listing' })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({
    description: 'Array of image objects with folderName and fileName',
    type: [MediaFileDto],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MediaFileDto)
  @IsOptional()
  images?: MediaFileDto[];

  @ApiPropertyOptional({ description: 'Delivery/Service location options' })
  @IsString()
  @IsOptional()
  deliveryOptions?: string;

  @ApiPropertyOptional({
    enum: RATE_TYPE,
    description: 'Rate type: fixed, perHead, or perHour',
  })
  @IsEnum(RATE_TYPE)
  @IsOptional()
  rateType?: RATE_TYPE;

  @ApiPropertyOptional({
    description: 'Fixed price (required if rateType is fixed)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.FIXED)
  @IsNumber()
  @Min(0)
  @IsOptional()
  rate?: number;

  @ApiPropertyOptional({
    description:
      'Per head prices as object with category as key (required if rateType is perHead)',
    type: Object,
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHEAD)
  @IsObject()
  @IsOptional()
  perHeadPrices?: Record<string, number>;

  // @ApiPropertyOptional({
  //   description: 'Initial quantity available (for equipment)',
  //   nullable: true,
  // })
  // @IsNumber()
  // @Min(1)
  // @IsOptional()
  // initialQuantity?: number;
}
