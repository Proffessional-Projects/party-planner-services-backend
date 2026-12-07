import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountWebhookController } from './account-webhook.controller';
import { PaymentWebhookController } from './payment-webhook.controller';
import { AccountWebhookService } from './account-webhook.service';
import { PaymentWebhookService } from './payment-webhook.service';
import {
  StripeConnectedAccount,
  StripeConnectedAccountSchema,
} from '../schemas/stripe-connected-account.schema';
import { Booking, BookingSchema } from '../../booking/schemas/booking.schema';
import {
  Notification,
  NotificationSchema,
} from '../../notifications/schemas/notification.schema';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      {
        name: StripeConnectedAccount.name,
        schema: StripeConnectedAccountSchema,
      },
      { name: Booking.name, schema: BookingSchema },
      { name: Notification.name, schema: NotificationSchema },
    ]),
  ],
  controllers: [AccountWebhookController, PaymentWebhookController],
  providers: [AccountWebhookService, PaymentWebhookService],
  exports: [AccountWebhookService, PaymentWebhookService],
})
export class StripeWebhookModule {}
