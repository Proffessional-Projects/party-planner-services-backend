import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsArray,
  IsNumber,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MediaFileDto } from 'src/dto/media-file.dto';

export class PinLocationDto {
  @ApiProperty({ type: Number, description: 'Latitude coordinate' })
  @IsNumber()
  @IsNotEmpty()
  latitude: number;

  @ApiProperty({ type: Number, description: 'Longitude coordinate' })
  @IsNumber()
  @IsNotEmpty()
  longitude: number;

  @ApiProperty({ description: 'Address of the business' })
  @IsString()
  @IsNotEmpty()
  address: string;
}

export class OnboardingDto {
  @ApiProperty({
    description: 'Business name',
    example: "John's Catering Service",
  })
  @IsString()
  @IsNotEmpty()
  businessName: string;

  @ApiProperty({
    description: 'Pin location coordinates',
    type: PinLocationDto,
  })
  @ValidateNested()
  @Type(() => PinLocationDto)
  @IsNotEmpty()
  pinLocation: PinLocationDto;

  @ApiPropertyOptional({
    type: [MediaFileDto],
    description: 'Verification IDs for vendor approval (array of MediaFile objects)',
    default: [],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MediaFileDto)
  @IsOptional()
  verificationId?: MediaFileDto[];
}
