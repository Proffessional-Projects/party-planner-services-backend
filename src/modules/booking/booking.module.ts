import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { Booking, BookingSchema } from './schemas/booking.schema';
import { User, UserSchema } from '../user/user.schema';
import {
  Listing,
  ListingSchema,
} from '../listing-management/schemas/listing.schema';
import {
  StripeConnectedAccount,
  StripeConnectedAccountSchema,
} from '../stripe/schemas/stripe-connected-account.schema';
import { StripeModule } from '../stripe/stripe.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: User.name, schema: UserSchema },
      { name: Listing.name, schema: ListingSchema },
      {
        name: StripeConnectedAccount.name,
        schema: StripeConnectedAccountSchema,
      },
    ]),
    StripeModule,
    NotificationsModule,
  ],
  controllers: [BookingController],
  providers: [BookingService],
  exports: [BookingService],
})
export class BookingModule {}
