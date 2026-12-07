import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { SerializeHttpResponse } from 'src/utils/serializer';
import Stripe from 'stripe';
import { STRIPE_ERROR, STRIPE_SUCCESS } from '../constants';
import { CONFIG } from 'src/constants/config.constant';
import { User, UserDocument } from 'src/modules/user/user.schema';
import {
  StripeConnectedAccount,
  StripeConnectedAccountDocument,
} from '../schemas/stripe-connected-account.schema';
import { USER_ROLES } from 'src/constants/user.constant';

@Injectable()
export class ConnectedAccountService {
  private stripe: Stripe;

  constructor(
    private readonly configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(StripeConnectedAccount.name)
    private readonly stripeConnectedAccountModel: Model<StripeConnectedAccountDocument>,
  ) {
    const stripeSecretKey = this.configService.get<string>(
      CONFIG.STRIPE_SECRET_KEY,
    );
    if (!stripeSecretKey) {
      throw new Error('STRIPE_SECRET_KEY is not configured');
    }
    this.stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2024-06-20' as Stripe.LatestApiVersion,
    });
  }

  async create(userId: string, userRole: USER_ROLES) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select('id email name stripeConnectedAccountId');

      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'User not found',
        );
      }

      if (user.stripeConnectedAccountId) {
        const existingAccount = await this.stripeConnectedAccountModel.findById(
          user.stripeConnectedAccountId,
        );
        if (existingAccount) {
          return SerializeHttpResponse(
            null,
            HttpStatus.BAD_REQUEST,
            STRIPE_ERROR.CONNECTED_ACCOUNT_ALREADY_EXIST,
          );
        }
      }

      const account = await this.stripe.accounts.create({
        email: user.email,
        capabilities: {
          transfers: { requested: true },
        },
        metadata: {
          userId: user.id,
          email: user.email,
          name: user.name,
        },
        controller: {
          fees: { payer: 'application' },
          losses: { payments: 'application' },
          stripe_dashboard: { type: 'express' },
        },
      });

      const capabilities = account.capabilities || {};
      const transfersStatus = capabilities?.transfers || null;
      const transfersActive = transfersStatus === 'active';
      const transfersPending = transfersStatus === 'pending';

      const connectedAccount = await this.stripeConnectedAccountModel.create({
        accountId: account.id,
        userId: new Types.ObjectId(userId),
        onBoardingComplete: false,
        transfersStatus,
        transfersActive,
        transfersPending,
      });

      await this.userModel.findByIdAndUpdate(userId, {
        stripeConnectedAccountId: (
          connectedAccount._id as Types.ObjectId
        ).toString(),
      });

      return SerializeHttpResponse(
        connectedAccount,
        HttpStatus.OK,
        STRIPE_SUCCESS.CONNECTED,
      );
    } catch (error) {
      console.error('create.Error ==>', JSON.stringify(error, null, 2));
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.CONNECTED,
      );
    }
  }

  async findOneById(accountId: string) {
    try {
      const account = await this.stripe.accounts.retrieve(accountId);
      return SerializeHttpResponse(
        account,
        HttpStatus.OK,
        STRIPE_SUCCESS.GET_CONNECTED_ACCOUNT,
      );
    } catch (error) {
      console.error('findOneById.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.GET_CONNECTED_ACCOUNT,
      );
    }
  }

  async findOneByUserId(userId: string) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select('stripeConnectedAccountId');

      if (!user || !user.stripeConnectedAccountId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_CREATED,
        );
      }

      const connectedAccountDoc =
        await this.stripeConnectedAccountModel.findById(
          user.stripeConnectedAccountId,
        );

      if (!connectedAccountDoc) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_CREATED,
        );
      }

      const account = await this.stripe.accounts.retrieve(
        connectedAccountDoc.accountId,
      );
      return SerializeHttpResponse(
        account,
        HttpStatus.OK,
        STRIPE_SUCCESS.GET_CONNECTED_ACCOUNT,
      );
    } catch (error) {
      console.error(
        'findOneByUserId.Error ==>',
        JSON.stringify(error, null, 2),
      );
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.GET_CONNECTED_ACCOUNT,
      );
    }
  }

  async getLoginLink(accountId: string) {
    try {
      const loginLink = await this.stripe.accounts.createLoginLink(accountId);
      return SerializeHttpResponse(
        { loginLink: loginLink.url },
        HttpStatus.OK,
        STRIPE_SUCCESS.ACCOUNT_LOGIN_LINK,
      );
    } catch (error) {
      console.error('getLoginLink.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.ACCOUNT_LOGIN_LINK,
      );
    }
  }

  async getCurrentBalance(accountId: string) {
    try {
      const balance = await this.stripe.balance.retrieve({
        stripeAccount: accountId,
      });
      return SerializeHttpResponse(
        {
          available: balance.available.map((b) => ({
            ...b,
            amount: b.amount / 100,
          })),
          pending: balance.pending.map((b) => ({
            ...b,
            amount: b.amount / 100,
          })),
        },
        HttpStatus.OK,
        STRIPE_SUCCESS.CURRENT_BALANCE,
      );
    } catch (error) {
      console.error('getCurrentBalance.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.CURRENT_BALANCE,
      );
    }
  }

  async createOnboardingLink(
    accountId: string,
    returnUrl: string,
    refreshUrl: string,
  ) {
    try {
      const accountLink = await this.stripe.accountLinks.create({
        account: accountId,
        return_url: returnUrl,
        refresh_url: refreshUrl,
        type: 'account_onboarding',
      });
      return SerializeHttpResponse(
        { onboardingLink: accountLink.url },
        HttpStatus.OK,
        STRIPE_SUCCESS.ACCOUNT_LINK,
      );
    } catch (error) {
      console.error(
        'createOnboardingLink.Error ==>',
        JSON.stringify(error, null, 2),
      );
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.ACCOUNT_LINK,
      );
    }
  }

  async markOnboardingCompleted(accountId: string) {
    try {
      const account = await this.stripe.accounts.retrieve(accountId);
      const onBoardingComplete =
        account.charges_enabled &&
        account.details_submitted &&
        account.payouts_enabled;

      const capabilities = account.capabilities || {};
      const transfersStatus = capabilities?.transfers || null;
      const transfersActive = transfersStatus === 'active';
      const transfersPending = transfersStatus === 'pending';

      const connectedAccount =
        await this.stripeConnectedAccountModel.findOneAndUpdate(
          { accountId },
          {
            onBoardingComplete,
            transfersStatus,
            transfersActive,
            transfersPending,
          },
          { new: true },
        );

      if (!connectedAccount) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_CREATED,
        );
      }

      return SerializeHttpResponse(
        connectedAccount,
        HttpStatus.OK,
        STRIPE_SUCCESS.UPDATE_CONNECTED_ACCOUNT,
      );
    } catch (error: any) {
      if (error.type === 'StripePermissionError') {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          STRIPE_ERROR.INVALID_ACCOUNT_ID,
        );
      }
      console.error('markOnboardingCompleted.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.UPDATE_CONNECTED_ACCOUNT,
      );
    }
  }

  async getTransfersCapabilityStatus(accountId: string) {
    try {
      const account = await this.stripe.accounts.retrieve(accountId);

      const capabilities = account.capabilities || {};

      const transfersStatus = capabilities?.transfers;

      const transfersActive = transfersStatus === 'active';

      const transfersPending = transfersStatus === 'pending';

      return SerializeHttpResponse(
        {
          transfersStatus,
          transfersActive,
          transfersPending,
          capabilities,
        },
        HttpStatus.OK,
        STRIPE_SUCCESS.GET_CONNECTED_ACCOUNT,
      );
    } catch (error: any) {
      if (error.type === 'StripePermissionError') {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          STRIPE_ERROR.INVALID_ACCOUNT_ID,
        );
      }
      console.error('getTransfersCapabilityStatus.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.GET_CONNECTED_ACCOUNT,
      );
    }
  }

  async transferPaymentToAccount(
    connectedAccountId: string,
    amount: number,
    metadata?: Stripe.MetadataParam,
  ) {
    try {
      const transfer = await this.stripe.transfers.create({
        amount: amount * 100,
        currency: 'usd',
        destination: connectedAccountId,
        description: 'Transfer to connected account',
        metadata,
      });
      return SerializeHttpResponse(
        transfer,
        HttpStatus.OK,
        STRIPE_SUCCESS.TRANSFER_PAYMENT,
      );
    } catch (error) {
      console.error(
        'transferPaymentToAccount.Error ==>',
        JSON.stringify(error, null, 2),
      );
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.TRANSFER_PAYMENT,
      );
    }
  }
}
