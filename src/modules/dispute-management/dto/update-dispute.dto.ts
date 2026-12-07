import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { DISPUTE_STATUS } from '../constants/enums';

export class UpdateDisputeDto {
  @ApiPropertyOptional({
    description: 'Admin notes on the dispute',
    example: 'Contacted both parties for clarification',
  })
  @IsOptional()
  @IsString()
  adminNotes?: string;

  @ApiPropertyOptional({
    description: 'Status of the dispute',
    enum: DISPUTE_STATUS,
    example: DISPUTE_STATUS.UNDER_REVIEW,
  })
  @IsOptional()
  @IsEnum(DISPUTE_STATUS)
  status?: DISPUTE_STATUS;
}

export class ResolveDisputeDto {
  @ApiProperty({
    description: 'Resolution message/notes',
    example: 'After reviewing the case, we have determined the service was delivered as promised.',
  })
  @IsString()
  resolution: string;

  @ApiPropertyOptional({
    description: 'Additional admin notes',
    example: 'Customer was satisfied with the resolution',
  })
  @IsOptional()
  @IsString()
  adminNotes?: string;
}

export class RefundDisputeDto {
  @ApiPropertyOptional({
    description: 'Partial refund amount (if not provided, full refund will be processed)',
    example: 50.0,
  })
  @IsOptional()
  refundAmount?: number;

  @ApiProperty({
    description: 'Resolution message/notes for the refund',
    example: 'Full refund processed due to service not being delivered.',
  })
  @IsString()
  resolution: string;

  @ApiPropertyOptional({
    description: 'Additional admin notes',
    example: 'Vendor failed to respond within 24 hours',
  })
  @IsOptional()
  @IsString()
  adminNotes?: string;
}
