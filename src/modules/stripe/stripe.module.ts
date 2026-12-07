import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { StripeService } from './services/stripe.service';
import { StripeController } from './stripe.controller';
import { StripeCustomerService } from './services/customer.service';
import { ConnectedAccountService } from './services/connectedAccount.service';
import {
  StripeCustomer,
  StripeCustomerSchema,
} from './schemas/stripe-customer.schema';
import {
  StripeConnectedAccount,
  StripeConnectedAccountSchema,
} from './schemas/stripe-connected-account.schema';
import { User, UserSchema } from '../user/user.schema';
import { StripeWebhookModule } from './webhook/webhook.module';

const STRIPE_SCHEMAS = [
  { name: StripeCustomer.name, schema: StripeCustomerSchema },
  { name: StripeConnectedAccount.name, schema: StripeConnectedAccountSchema },
];

const USER_SCHEMA = [{ name: User.name, schema: UserSchema }];

@Module({
  imports: [
    MongooseModule.forFeature(STRIPE_SCHEMAS),
    MongooseModule.forFeature(USER_SCHEMA),
    StripeWebhookModule,
  ],
  controllers: [StripeController],
  providers: [StripeService, StripeCustomerService, ConnectedAccountService],
  exports: [StripeService],
})
export class StripeModule {}
