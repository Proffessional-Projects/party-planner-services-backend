import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsEnum,
  IsNumber,
} from 'class-validator';
import { USER_ROLES } from 'src/constants/user.constant';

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

export class SignupDto {
  @ApiProperty({ description: 'Full name of the user' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ description: 'Email address' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ description: 'Password (min 6 characters)' })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiProperty({ description: 'Phone number' })
  @IsString()
  @IsNotEmpty()
  phoneNumber: string;

  @ApiProperty({
    enum: USER_ROLES,
    description: 'User role',
    example: USER_ROLES.VENDOR,
  })
  @IsEnum(USER_ROLES)
  @IsNotEmpty()
  role: USER_ROLES;
}
