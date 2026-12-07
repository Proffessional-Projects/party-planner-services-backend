import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import Stripe from 'stripe';
import { CONFIG } from 'src/constants/config.constant';
import { Booking, BookingDocument } from '../../booking/schemas/booking.schema';
import { PAYMENT_STATUS } from '../../booking/constants/enums';
import { BaseWebhookService } from './base-webhook.service';
import {
  Notification,
  NotificationDocument,
} from '../../notifications/schemas/notification.schema';

@Injectable()
export class PaymentWebhookService extends BaseWebhookService {
  constructor(
    configService: ConfigService,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
  ) {
    super(
      configService,
      PaymentWebhookService.name,
      CONFIG.STRIPE_PAYMENT_WEBHOOK_SECRET,
    );
  }

  /**
   * Handle checkout.session.completed event
   * This event is triggered when a checkout session is successfully completed
   */
  async handleCheckoutSessionCompleted(event: Stripe.Event): Promise<void> {
    try {
      const session = event.data.object as Stripe.Checkout.Session;

      this.logger.log(
        `Processing checkout.session.completed event for session: ${session.id}`,
      );

      const bookingId = session.metadata?.bookingId;

      if (!bookingId) {
        this.logger.warn(
          `No bookingId found in session metadata for session: ${session.id}`,
        );
        return;
      }

      const booking = await this.bookingModel.findById(bookingId);

      if (!booking) {
        this.logger.warn(
          `Booking not found for bookingId: ${bookingId} from session: ${session.id}`,
        );
        return;
      }

      if (session.payment_status === 'paid') {
        const paymentId = (session.payment_intent as string) || null;

        booking.paymentStatus = PAYMENT_STATUS.PAID;
        booking.isPaid = true;
        if (paymentId) {
          booking.paymentId = paymentId;
        }
        await booking.save();

        try {
          const notifications = await this.notificationModel.find({
            'data.bookingId': bookingId,
            isDeleted: false,
          });

          for (const notification of notifications) {
            const updatedData: Record<string, unknown> = {
              ...notification.data,
              paymentStatus: PAYMENT_STATUS.PAID,
            };

            if (paymentId) {
              updatedData.paymentId = paymentId;
            }

            await this.notificationModel.findByIdAndUpdate(notification._id, {
              $set: {
                data: updatedData,
              },
            });

            this.logger.log(
              `Updated notification ${notification._id} for booking ${bookingId} with payment status`,
            );
          }
        } catch (error) {
          this.logger.error(
            'Failed to update notifications for booking payment',
            error,
          );
        }

        this.logger.log(
          `Updated booking ${bookingId} payment status to PAID with paymentId: ${paymentId} for session: ${session.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Error handling checkout.session.completed event',
        error,
      );
      throw error;
    }
  }

  /**
   * Handle unhandled payment events
   */
  async handleUnhandledEvent(event: Stripe.Event): Promise<void> {
    this.logger.log(`Unhandled Stripe payment event type: ${event.type}`);
  }
}
