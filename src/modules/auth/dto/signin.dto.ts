import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class SignInDto {
  @ApiProperty({
    description: 'Email address',
    example: 'laiba.raheel+vendor1@geeksofkolachi.com',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'Password',
    example: 'Test123!',
  })
  @IsString()
  @IsNotEmpty()
  password: string;
}
