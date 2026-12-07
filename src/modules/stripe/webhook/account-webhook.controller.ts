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
import { AccountWebhookService } from './account-webhook.service';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { STRIPE_ERROR } from '../constants';
import { STRIPE_ROUTES } from '../constants/routes';

@ApiTags('Stripe Account Webhooks')
@Controller(STRIPE_ROUTES.ACCOUNT)
export class AccountWebhookController {
  private readonly logger = new Logger(AccountWebhookController.name);

  constructor(private readonly accountWebhookService: AccountWebhookService) {}

  @Post()
  @ApiOperation({
    summary:
      'Handle Stripe webhook events for account updates, onboarding completion, and capability changes',
  })
  async handleAccountWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Res() res: Response,
  ) {
    const signature = req.headers['stripe-signature'] as string;

    if (!signature) {
      this.logger.warn(
        'Missing stripe-signature header. This endpoint should only be called by Stripe. ' +
          'If testing, use Stripe CLI: stripe listen --forward-to localhost:8080/stripe/webhooks/account',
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
      const event = this.accountWebhookService.constructEvent(
        rawBody,
        signature,
      );

      this.logger.log(`Received Stripe account webhook event: ${event.type}`);

      switch (event.type) {
        case 'account.updated':
          await this.accountWebhookService.handleAccountUpdated(event);
          break;
        default:
          this.logger.log(
            `Unhandled account webhook event type: ${event.type}`,
          );
      }

      return res.status(HttpStatus.OK).json({ received: true });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error('Error processing Stripe account webhook', error);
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
