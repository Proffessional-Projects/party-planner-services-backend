import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CartService } from './cart.service';
import { CartController } from './cart.controller';
import { User, UserSchema } from '../user/user.schema';
import {
  Listing,
  ListingSchema,
} from '../listing-management/schemas/listing.schema';
import { Cart, CartSchema } from './schemas/cart.schema';
import { BookingModule } from '../booking/booking.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Listing.name, schema: ListingSchema },
      { name: Cart.name, schema: CartSchema },
    ]),
    BookingModule,
  ],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
