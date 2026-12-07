import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import Stripe from 'stripe';
import { CONFIG } from 'src/constants/config.constant';
import {
  StripeConnectedAccount,
  StripeConnectedAccountDocument,
} from '../schemas/stripe-connected-account.schema';
import { BaseWebhookService } from './base-webhook.service';

@Injectable()
export class AccountWebhookService extends BaseWebhookService {
  constructor(
    configService: ConfigService,
    @InjectModel(StripeConnectedAccount.name)
    private readonly stripeConnectedAccountModel: Model<StripeConnectedAccountDocument>,
  ) {
    super(
      configService,
      AccountWebhookService.name,
      CONFIG.STRIPE_VENDOR_WEBHOOK_SECRET,
    );
  }

  /**
   * Handle account.updated event
   * This event is triggered when account details, capabilities, or onboarding status changes
   */
  async handleAccountUpdated(event: Stripe.Event): Promise<void> {
    try {
      const account = event.data.object as Stripe.Account;

      this.logger.log(
        `Processing account.updated event for account: ${account.id}`,
      );

      const connectedAccount = await this.stripeConnectedAccountModel.findOne({
        accountId: account.id,
      });

      if (!connectedAccount) {
        this.logger.warn(
          `Connected account not found in database for account: ${account.id}`,
        );
        return;
      }

      const onBoardingComplete =
        account.charges_enabled &&
        account.details_submitted &&
        account.payouts_enabled;

      const capabilities = account.capabilities || {};
      const transfersStatus = capabilities?.transfers || null;
      const transfersActive = transfersStatus === 'active';
      const transfersPending = transfersStatus === 'pending';

      await this.stripeConnectedAccountModel.findOneAndUpdate(
        { accountId: account.id },
        {
          onBoardingComplete,
          transfersStatus,
          transfersActive,
          transfersPending,
        },
        { new: true },
      );

      this.logger.log(
        `Updated connected account ${account.id} - Onboarding: ${onBoardingComplete}, Transfers: ${transfersStatus}`,
      );
    } catch (error) {
      this.logger.error('Error handling account.updated event', error);
      throw error;
    }
  }
}
