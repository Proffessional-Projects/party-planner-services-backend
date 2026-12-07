import { Injectable } from '@nestjs/common';
import { StripeCustomerService } from './customer.service';
import { ConnectedAccountService } from './connectedAccount.service';

@Injectable()
export class StripeService {
  customer: StripeCustomerService;
  connectedAccount: ConnectedAccountService;

  constructor(
    stripeCustomerService: StripeCustomerService,
    connectedAccountService: ConnectedAccountService,
  ) {
    this.customer = stripeCustomerService;
    this.connectedAccount = connectedAccountService;
  }
}
