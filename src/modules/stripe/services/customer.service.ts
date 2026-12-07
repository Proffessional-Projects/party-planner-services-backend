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
  StripeCustomer,
  StripeCustomerDocument,
} from '../schemas/stripe-customer.schema';

@Injectable()
export class StripeCustomerService {
  private stripe: Stripe;

  constructor(
    private readonly configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(StripeCustomer.name)
    private readonly stripeCustomerModel: Model<StripeCustomerDocument>,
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

  async create(userId: string) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select('id email name phone');

      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'User not found',
        );
      }

      const stripeCustomer = await this.stripe.customers.create({
        email: user.email,
        name: user.name,
        phone: user.phone || undefined,
      });

      const dbCustomer = await this.stripeCustomerModel.create({
        customerId: stripeCustomer.id,
        userId: new Types.ObjectId(userId),
      });

      await this.userModel.findByIdAndUpdate(userId, {
        stripeCustomerId: (dbCustomer._id as Types.ObjectId).toString(),
      });

      return SerializeHttpResponse(
        stripeCustomer,
        HttpStatus.OK,
        STRIPE_SUCCESS.CREATE_CUSTOMER,
      );
    } catch (error) {
      console.error('create.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.CUSTOMER,
      );
    }
  }

  async getCustomerByUserId(userId: string) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select('stripeCustomerId');

      if (!user || !user.stripeCustomerId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'Stripe customer not found',
        );
      }

      const stripeCustomerDoc = await this.stripeCustomerModel.findById(
        user.stripeCustomerId,
      );

      if (!stripeCustomerDoc) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'Stripe customer not found',
        );
      }

      const customer = await this.stripe.customers.retrieve(
        stripeCustomerDoc.customerId,
      );

      if (customer.deleted) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'Customer not found',
        );
      }

      return SerializeHttpResponse(
        customer,
        HttpStatus.OK,
        STRIPE_SUCCESS.CUSTOMER,
      );
    } catch (error) {
      console.error('getCustomerByUserId.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.CUSTOMER,
      );
    }
  }

  async getCustomerPaymentMethods(customerId: string) {
    try {
      const paymentMethods = await this.stripe.paymentMethods.list({
        customer: customerId,
        limit: 100,
      });
      return SerializeHttpResponse(
        paymentMethods.data,
        HttpStatus.OK,
        STRIPE_SUCCESS.PAYMENT_METHODS,
      );
    } catch (error) {
      console.error('getCustomerPaymentMethods.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.FETCH_PAYMENT_METHODS,
      );
    }
  }

  async deleteCustomerPaymentMethod(
    paymentMethodId: Stripe.PaymentMethod['id'],
  ) {
    try {
      const paymentMethod =
        await this.stripe.paymentMethods.detach(paymentMethodId);
      return SerializeHttpResponse(
        paymentMethod,
        HttpStatus.OK,
        STRIPE_SUCCESS.PAYMENT_METHODS,
      );
    } catch (error) {
      console.error('deleteCustomerPaymentMethod.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.FETCH_PAYMENT_METHODS,
      );
    }
  }

  async createSetupIntent(customerId: string) {
    try {
      const setupIntent = await this.stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ['card'],
        usage: 'off_session',
      });

      return SerializeHttpResponse(
        { id: setupIntent.id, client_secret: setupIntent.client_secret },
        HttpStatus.OK,
        STRIPE_SUCCESS.SETUP_INTENT,
      );
    } catch (error) {
      console.error('createSetupIntent.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.SETUP_INTENT,
      );
    }
  }

  async getTransactionsForCustomer(
    customerId: string,
    paginationParams: { limit?: number; nextToken?: string },
  ) {
    try {
      const { limit, nextToken } = paginationParams;

      const params: Stripe.PaymentIntentListParams = {
        customer: customerId,
        limit: limit || 10,
      };

      if (nextToken) {
        params.starting_after = nextToken;
      }

      const paymentIntents = await this.stripe.paymentIntents.list(params);

      return SerializeHttpResponse(
        {
          data: paymentIntents.data,
          hasMore: paymentIntents.has_more,
          nextToken:
            paymentIntents.data.length > 0
              ? paymentIntents.data[paymentIntents.data.length - 1].id
              : null,
        },
        HttpStatus.OK,
        STRIPE_SUCCESS.TRANSACTIONS,
      );
    } catch (error) {
      console.error('Error fetching transactions:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.TRANSACTIONS,
      );
    }
  }

  async createRefundForTransaction(
    paymentIntentId: string,
    params: { reason?: string; metadata?: Stripe.MetadataParam },
  ) {
    try {
      const refund = await this.stripe.refunds.create({
        payment_intent: paymentIntentId,
        ...params,
        reason: 'requested_by_customer',
      });
      return SerializeHttpResponse(
        refund,
        HttpStatus.OK,
        STRIPE_SUCCESS.REFUND,
      );
    } catch (error) {
      console.error('createRefundForTransaction.Error ==>', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        STRIPE_ERROR.REFUND,
      );
    }
  }
}
