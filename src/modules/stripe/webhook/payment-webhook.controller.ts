import {
  Controller,
  Post,
  HttpStatus,
  Req,
  Res,
  Logger,
  RawBodyRequest,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import { PaymentWebhookService } from './payment-webhook.service';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { STRIPE_ERROR } from '../constants';
import { STRIPE_ROUTES } from '../constants/routes';

@ApiTags('Stripe Payment Webhooks')
@Controller(STRIPE_ROUTES.PAYMENT)
export class PaymentWebhookController {
  private readonly logger = new Logger(PaymentWebhookController.name);

  constructor(private readonly paymentWebhookService: PaymentWebhookService) {}

  @Post()
  @ApiOperation({
    summary: 'Handle Stripe webhook events for payment-related events',
  })
  async handlePaymentWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Res() res: Response,
  ) {
    const signature = req.headers['stripe-signature'] as string;

    if (!signature) {
      this.logger.warn(
        'Missing stripe-signature header. This endpoint should only be called by Stripe. ' +
          'If testing, use Stripe CLI: stripe listen --forward-to localhost:8080/stripe/webhooks/payment',
      );
      return res
        .status(HttpStatus.BAD_REQUEST)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.BAD_REQUEST,
            STRIPE_ERROR.MISSING_STRIPE_SIGNATURE,
          ),
        );
    }

    try {
      const rawBody = req.rawBody || JSON.stringify(req.body);
      const event = this.paymentWebhookService.constructEvent(
        rawBody,
        signature,
      );

      this.logger.log(`Received Stripe payment webhook event: ${event.type}`);

      switch (event.type) {
        case 'checkout.session.completed':
          await this.paymentWebhookService.handleCheckoutSessionCompleted(
            event,
          );
          break;
        default:
          await this.paymentWebhookService.handleUnhandledEvent(event);
      }

      return res.status(HttpStatus.OK).json({ received: true });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error('Error processing Stripe payment webhook', error);
      return res
        .status(HttpStatus.BAD_REQUEST)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.BAD_REQUEST,
            errorMessage || STRIPE_ERROR.WEBHOOK_PROCESSING_FAILED,
          ),
        );
    }
  }
}
