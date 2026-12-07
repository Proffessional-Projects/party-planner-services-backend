import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsMongoId, IsOptional } from 'class-validator';

export class BookAllDto {
  @ApiPropertyOptional({
    description:
      'Optional array of specific cart item IDs to book. If not provided, all cart items will be booked.',
    type: [String],
    example: ['cart_item_id_1', 'cart_item_id_2'],
  })
  @IsArray()
  @IsMongoId({ each: true })
  @IsOptional()
  cartItemIds?: string[];
}
