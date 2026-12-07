import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsNumber,
  IsArray,
  ValidateNested,
  IsOptional,
  Min,
  Max,
  ArrayMinSize,
  ArrayNotEmpty,
  ValidateIf,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LISTING_TYPE, RATE_TYPE } from '../constants/enums';
import { MediaFileDto } from 'src/dto/media-file.dto';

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

export class CreateListingDto {
  @ApiProperty({
    enum: LISTING_TYPE,
    description: 'Type of listing',
    example: LISTING_TYPE.SERVICE,
  })
  @IsEnum(LISTING_TYPE)
  @IsNotEmpty()
  listingType: LISTING_TYPE;

  @ApiProperty({
    description: 'Category of the listing',
    type: [String],
    example: ['category1', 'category2'],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty()
  category: string[];

  @ApiProperty({ description: 'Detailed description of the listing' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    description: 'Location coordinates where service is provided',
    type: LocationDto,
  })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsNotEmpty()
  location: LocationDto;

  @ApiPropertyOptional({
    description: 'Minimum hours required (required for perHour rate type)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsNumber()
  @Min(1)
  @IsNotEmpty()
  minimumHours?: number;

  @ApiPropertyOptional({
    description: 'Maximum hours allowed (required for perHour rate type)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHOUR)
  @IsNumber()
  @Min(1)
  @IsNotEmpty()
  maximumHours?: number;

  @ApiProperty({ description: 'Title of the listing' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({
    description: 'Array of image objects with folderName and fileName',
    type: [MediaFileDto],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MediaFileDto)
  images: MediaFileDto[];

  @ApiProperty({ description: 'Delivery/Service location options' })
  @IsString()
  @IsNotEmpty()
  deliveryOptions: string;

  @ApiProperty({
    enum: RATE_TYPE,
    description: 'Rate type: fixed, perHead, or perHour',
    example: RATE_TYPE.FIXED,
  })
  @IsEnum(RATE_TYPE)
  @IsNotEmpty()
  rateType: RATE_TYPE;

  @ApiPropertyOptional({
    description: 'Fixed price (required for fixed rate type)',
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.FIXED)
  @IsNumber()
  @Min(0)
  @IsNotEmpty()
  rate?: number;

  @ApiPropertyOptional({
    description:
      'Per head prices as object with category as key (required for perHead rate type, e.g., {table: 50, chair: 25})',
    type: Object,
    example: { table: 50, chair: 25 },
  })
  @ValidateIf((o) => o.rateType === RATE_TYPE.PERHEAD)
  @IsObject()
  @IsNotEmpty()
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
