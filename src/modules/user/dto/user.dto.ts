import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { USER_ROLES, VENDOR_TYPE } from 'src/constants/user.constant';
import { MediaFileDto } from 'src/dto/media-file.dto';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsEnum(USER_ROLES)
  @IsNotEmpty()
  role: USER_ROLES;

  @IsString()
  @IsOptional()
  organization: string;
}

export class PinLocationDto {
  @ApiPropertyOptional({ type: Number, description: 'Latitude coordinate' })
  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({ type: Number, description: 'Longitude coordinate' })
  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({ type: String, description: 'Address of the location' })
  @IsString()
  @IsOptional()
  address?: string;
}

export class UpdatePinLocationDto {
  @ApiPropertyOptional({ type: Number, description: 'Latitude coordinate' })
  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({ type: Number, description: 'Longitude coordinate' })
  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({ type: String, description: 'Address of the location' })
  @IsString()
  @IsOptional()
  address?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ description: 'Full name of the user' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: 'Email address' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ description: 'Phone number' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ enum: USER_ROLES, description: 'User role' })
  @IsEnum(USER_ROLES)
  @IsOptional()
  role?: USER_ROLES;

  @ApiPropertyOptional({ description: 'Password (minimum 6 characters)' })
  @IsString()
  @MinLength(6)
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({
    description: 'Business name (for vendors)',
    example: "John's Catering Service",
  })
  @IsString()
  @IsOptional()
  businessName?: string;

  @ApiPropertyOptional({
    description: 'Location with coordinates and address',
    type: UpdatePinLocationDto,
  })
  @ValidateNested()
  @Type(() => UpdatePinLocationDto)
  @IsOptional()
  pinLocation?: UpdatePinLocationDto;

  @ApiPropertyOptional({
    enum: VENDOR_TYPE,
    description: 'Vendor type (for vendors)',
    example: VENDOR_TYPE.DJ,
  })
  @IsEnum(VENDOR_TYPE)
  @IsOptional()
  vendorType?: VENDOR_TYPE;

  @ApiPropertyOptional({
    description: 'Bio/About section (optional for all users)',
    example: 'Experienced event planner with 10+ years in the industry',
  })
  @IsString()
  @IsOptional()
  bio?: string;

  @ApiPropertyOptional({
    description: 'Avatar object with folderName and fileName',
    type: MediaFileDto,
  })
  @ValidateNested()
  @Type(() => MediaFileDto)
  @IsOptional()
  avatar?: MediaFileDto;

  @ApiPropertyOptional({
    description: 'Verification documents (e.g. ID images)',
    type: [MediaFileDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MediaFileDto)
  @IsOptional()
  verificationId?: MediaFileDto[];
}

export class ChangeEmailDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}

export class TimeSlotDto {
  @ApiProperty({ description: 'Start time in HH:mm format', example: '09:00' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ description: 'End time in HH:mm format', example: '17:00' })
  @IsString()
  @IsNotEmpty()
  endTime: string;
}

export class DayAvailabilityDto {
  @ApiProperty({
    description:
      'Time slots for the day (can be empty array to clear availability)',
    type: [TimeSlotDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TimeSlotDto)
  timeSlots: TimeSlotDto[];
}

export class ToggleAvailabilityDto {
  @ApiProperty({
    description: 'Whether the vendor is accepting bookings',
    example: true,
  })
  @IsBoolean()
  @IsNotEmpty()
  isAvailable: boolean;
}

export class SetAvailabilityDto {
  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  monday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  tuesday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  wednesday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  thursday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  friday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  saturday?: DayAvailabilityDto;

  @ApiPropertyOptional({ type: DayAvailabilityDto })
  @ValidateNested()
  @Type(() => DayAvailabilityDto)
  @IsOptional()
  sunday?: DayAvailabilityDto;
}
