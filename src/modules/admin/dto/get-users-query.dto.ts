import {
  IsEnum,
  IsNumber,
  IsOptional,
  Min,
  IsString,
  IsBoolean,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { USER_ROLES, USER_STATUS } from 'src/constants/user.constant';
import { Type, Transform } from 'class-transformer';

export class GetUsersQueryDto {
  @ApiPropertyOptional({
    enum: ['ALL', ...Object.values(USER_ROLES)],
    description: 'Filter users by role',
    example: 'ALL',
  })
  @IsOptional()
  @IsEnum(['ALL', ...Object.values(USER_ROLES)], {
    message: 'Filter must be either ALL, CUSTOMER, VENDOR, or ADMIN',
  })
  filter?: 'ALL' | USER_ROLES = 'ALL';

  @ApiPropertyOptional({
    description:
      'Search across name, email, and business name (case-insensitive partial match)',
    example: 'Amas',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: Object.values(USER_STATUS),
    description:
      'Filter vendors by status (ACTIVE, INACTIVE, PENDING, UNAPPROVED, VERIFIED, REJECTED)',
    example: USER_STATUS.VERIFIED,
  })
  @IsOptional()
  @IsEnum(USER_STATUS, {
    message: 'Status must be a valid USER_STATUS value',
  })
  status?: USER_STATUS;

  @ApiPropertyOptional({
    description:
      'Filter vendors by availability status (true for available vendors, false for unavailable)',
    example: true,
    type: Boolean,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  @IsBoolean()
  isAvailableVendor?: boolean;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  limit?: number = 10;
}
