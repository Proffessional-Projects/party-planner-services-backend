import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { CONFIG } from 'src/constants/config.constant';
import { STRIPE_ERROR } from '../constants';

export class BaseWebhookService {
  protected readonly logger: Logger;
  protected readonly stripe: Stripe;
  protected readonly webhookSecret: string;

  constructor(
    protected readonly configService: ConfigService,
    loggerContext: string,
    webhookSecretConfig: string,
  ) {
    this.logger = new Logger(loggerContext);

    const stripeSecretKey = this.configService.get<string>(
      CONFIG.STRIPE_SECRET_KEY,
    );
    if (!stripeSecretKey) {
      throw new Error('STRIPE_SECRET_KEY is not configured');
    }
    this.stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2024-06-20' as Stripe.LatestApiVersion,
    });

    this.webhookSecret =
      this.configService.get<string>(webhookSecretConfig) || '';
    if (!this.webhookSecret) {
      this.logger.warn(
        `${webhookSecretConfig} is not configured. Webhook verification will fail.`,
      );
    }
  }

  /**
   * Verify webhook signature using Stripe's webhook signature verification
   */
  constructEvent(payload: string | Buffer, signature: string): Stripe.Event {
    try {
      return this.stripe.webhooks.constructEvent(
        payload,
        signature,
        this.webhookSecret,
      );
    } catch (error) {
      this.logger.error('Webhook signature verification failed', error);
      throw new Error(STRIPE_ERROR.WEBHOOK_VERIFICATION_FAILED);
    }
  }
}
