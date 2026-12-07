import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsMongoId, MinLength } from 'class-validator';

export class CreateDisputeDto {
  @ApiProperty({
    description: 'The booking ID to dispute',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsMongoId()
  bookingId: string;

  @ApiProperty({
    description: 'Customer comments explaining the dispute reason',
    example: 'The service was not delivered as promised. The vendor did not show up at the agreed time.',
    minLength: 10,
  })
  @IsNotEmpty({ message: 'Comments are required when opening a dispute' })
  @IsString()
  @MinLength(10, { message: 'Comments must be at least 10 characters long' })
  comments: string;
}
