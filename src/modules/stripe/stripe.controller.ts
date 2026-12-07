import {
  Controller,
  Delete,
  Get,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { StripeService } from './services/stripe.service';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { ConfigService } from '@nestjs/config';
import { CONFIG } from 'src/constants/config.constant';
import { DeleteCustomerPaymentMethod, GetCustomerTransactions } from './dto';
import { USER_ROLES } from 'src/constants/user.constant';
import { STRIPE_ERROR, STRIPE_SUCCESS } from './constants';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from 'src/modules/user/user.schema';
import {
  StripeConnectedAccount,
  StripeConnectedAccountDocument,
} from './schemas/stripe-connected-account.schema';
import {
  StripeCustomer,
  StripeCustomerDocument,
} from './schemas/stripe-customer.schema';
import { Roles } from 'src/decorator/roles.decorator';
import { RolesGuard } from 'src/guards/roles.guard';

interface CustomRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
}

@ApiBearerAuth()
@ApiTags('Stripe')
@Controller('stripe')
export class StripeController {
  constructor(
    private readonly stripeService: StripeService,
    private readonly configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(StripeConnectedAccount.name)
    private readonly stripeConnectedAccountModel: Model<StripeConnectedAccountDocument>,
  ) {}

  @Get('connected-account/onboarding-link')
  @UseGuards(JwtAuthGuard)
  async createConnectedAccount(
    @Res() res: Response,
    @Req() req: CustomRequest,
  ) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('role stripeConnectedAccountId');

      if (!user) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.USER_NOT_FOUND,
            ),
          );
      }

      if (user.role !== USER_ROLES.VENDOR && user.role !== USER_ROLES.ADMIN) {
        return res
          .status(HttpStatus.BAD_REQUEST)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.BAD_REQUEST,
              STRIPE_ERROR.USER_ROLE_INVALID,
            ),
          );
      }

      let connectedAccount: StripeConnectedAccountDocument | null = null;
      if (user.stripeConnectedAccountId) {
        connectedAccount = await this.stripeConnectedAccountModel.findById(
          user.stripeConnectedAccountId,
        );
      }

      if (!connectedAccount) {
        const accountRes = await this.stripeService.connectedAccount.create(
          req.user.id,
          user.role,
        );
        if (!accountRes.data) {
          return res.status(accountRes.status).json(accountRes);
        }
        connectedAccount =
          accountRes.data as unknown as StripeConnectedAccountDocument;
      }

      if (!connectedAccount) {
        return res
          .status(HttpStatus.INTERNAL_SERVER_ERROR)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.INTERNAL_SERVER_ERROR,
              STRIPE_ERROR.FAILED_TO_CREATE_ACCOUNT,
            ),
          );
      }

      const frontendUrl = this.configService.get<string>(CONFIG.FRONTEND_URL);

      if (!frontendUrl) {
        return res
          .status(HttpStatus.INTERNAL_SERVER_ERROR)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.INTERNAL_SERVER_ERROR,
              STRIPE_ERROR.FRONTEND_URL_NOT_CONFIGURED,
            ),
          );
      }

      // Ensure the URL has a protocol
      const baseUrl =
        frontendUrl.startsWith('http://') || frontendUrl.startsWith('https://')
          ? frontendUrl
          : `https://${frontendUrl}`;

      const returnUrl = `${baseUrl}/settings`;
      const refreshUrl = `${baseUrl}/settings`;

      const onboardingRes =
        await this.stripeService.connectedAccount.createOnboardingLink(
          connectedAccount.accountId,
          returnUrl,
          refreshUrl,
        );

      return res.status(onboardingRes.status).json(onboardingRes);
    } catch (error) {
      console.error('createConnectedAccount.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Get('connected-account/login-link')
  @UseGuards(JwtAuthGuard)
  async getAccountLoginLink(@Res() res: Response, @Req() req: CustomRequest) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('stripeConnectedAccountId');

      if (!user || !user.stripeConnectedAccountId) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_FOUND,
            ),
          );
      }

      const connectedAccount = await this.stripeConnectedAccountModel.findById(
        user.stripeConnectedAccountId,
      );

      if (!connectedAccount) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_FOUND,
            ),
          );
      }

      const loginRes = await this.stripeService.connectedAccount.getLoginLink(
        connectedAccount.accountId,
      );
      return res.status(loginRes.status).json(loginRes);
    } catch (error) {
      console.error('getAccountLoginLink.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Get('connected-account/current-balance')
  @UseGuards(JwtAuthGuard)
  async getCurrentBalance(@Res() res: Response, @Req() req: CustomRequest) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('stripeConnectedAccountId');

      if (!user || !user.stripeConnectedAccountId) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.OK,
              STRIPE_ERROR.PAYOUT_NOT_SETUP,
            ),
          );
      }

      const connectedAccount = await this.stripeConnectedAccountModel.findById(
        user.stripeConnectedAccountId,
      );

      if (!connectedAccount) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.OK,
              STRIPE_ERROR.PAYOUT_NOT_SETUP,
            ),
          );
      }

      const balanceRes =
        await this.stripeService.connectedAccount.getCurrentBalance(
          connectedAccount.accountId,
        );
      return res.status(balanceRes.status).json(balanceRes);
    } catch (error) {
      console.error('getCurrentBalance.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Post('connected-account/mark-onboarding-complete')
  @UseGuards(JwtAuthGuard)
  async updateConnectedAccount(
    @Res() res: Response,
    @Req() req: CustomRequest,
  ) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('stripeConnectedAccountId');

      if (!user || !user.stripeConnectedAccountId) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_FOUND,
            ),
          );
      }

      const connectedAccount = await this.stripeConnectedAccountModel.findById(
        user.stripeConnectedAccountId,
      );

      if (!connectedAccount) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.CONNECTED_ACCOUNT_NOT_FOUND,
            ),
          );
      }

      const result =
        await this.stripeService.connectedAccount.markOnboardingCompleted(
          connectedAccount.accountId,
        );
      return res.status(result.status).json(result);
    } catch (error) {
      console.error('updateConnectedAccount.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Get('connected-account/onboarding-status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Check vendor onboarding completion status',
    description:
      'Returns the onboarding completion status and transfers capability status for the authenticated vendor',
  })
  async getOnboardingStatus(@Res() res: Response, @Req() req: CustomRequest) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('role stripeConnectedAccountId');

      if (!user) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.USER_NOT_FOUND,
            ),
          );
      }

      if (user.role !== USER_ROLES.VENDOR && user.role !== USER_ROLES.ADMIN) {
        return res
          .status(HttpStatus.BAD_REQUEST)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.BAD_REQUEST,
              STRIPE_ERROR.USER_ROLE_INVALID,
            ),
          );
      }

      if (!user.stripeConnectedAccountId) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              { onBoardingComplete: false },
              HttpStatus.OK,
              STRIPE_SUCCESS.ONBOARDING_STATUS,
            ),
          );
      }

      const connectedAccount = await this.stripeConnectedAccountModel.findById(
        user.stripeConnectedAccountId,
      );

      if (!connectedAccount) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              { onBoardingComplete: false },
              HttpStatus.OK,
              STRIPE_SUCCESS.ONBOARDING_STATUS,
            ),
          );
      }

      return res.status(HttpStatus.OK).json(
        SerializeHttpResponse(
          {
            onBoardingComplete: connectedAccount.onBoardingComplete,
            transfersStatus: connectedAccount.transfersStatus,
            transfersActive: connectedAccount.transfersActive,
            transfersPending: connectedAccount.transfersPending,
          },
          HttpStatus.OK,
          STRIPE_SUCCESS.ONBOARDING_STATUS,
        ),
      );
    } catch (error) {
      console.error('getOnboardingStatus.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Get('customer/payment-method')
  @UseGuards(JwtAuthGuard)
  async getPaymentMethods(@Res() res: Response, @Req() req: CustomRequest) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('role stripeCustomerId');

      if (!user) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.USER_NOT_FOUND,
            ),
          );
      }

      if (user.role !== USER_ROLES.CUSTOMER) {
        return res
          .status(HttpStatus.BAD_REQUEST)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.BAD_REQUEST,
              STRIPE_ERROR.USER_ROLE_INVALID,
            ),
          );
      }

      if (!user.stripeCustomerId) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              [],
              HttpStatus.OK,
              STRIPE_ERROR.NO_PAYMENT_METHODS,
            ),
          );
      }

      const stripeCustomer =
        await this.stripeService.customer.getCustomerByUserId(req.user.id);

      if (!stripeCustomer.data || !stripeCustomer.data.id) {
        return res
          .status(HttpStatus.OK)
          .json(
            SerializeHttpResponse(
              [],
              HttpStatus.OK,
              STRIPE_ERROR.NO_PAYMENT_METHODS,
            ),
          );
      }

      const result =
        await this.stripeService.customer.getCustomerPaymentMethods(
          stripeCustomer.data.id,
        );
      return res.status(result.status).json(result);
    } catch (error) {
      console.error('getPaymentMethods.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Patch('customer/payment-method')
  @UseGuards(JwtAuthGuard)
  async addPaymentMethod(@Res() res: Response, @Req() req: CustomRequest) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel
        .findById(req.user.id)
        .select('role stripeCustomerId');

      if (!user) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.USER_NOT_FOUND,
            ),
          );
      }

      if (user.role !== USER_ROLES.CUSTOMER) {
        return res
          .status(HttpStatus.BAD_REQUEST)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.BAD_REQUEST,
              STRIPE_ERROR.USER_ROLE_INVALID,
            ),
          );
      }

      let customerId: string | undefined;
      if (user.stripeCustomerId) {
        const stripeCustomer =
          await this.stripeService.customer.getCustomerByUserId(req.user.id);
        if (stripeCustomer.data && stripeCustomer.data.id) {
          customerId = stripeCustomer.data.id;
        }
      }

      if (!customerId) {
        const customerRes = await this.stripeService.customer.create(
          req.user.id,
        );
        if (!customerRes.data) {
          return res.status(customerRes.status).json(customerRes);
        }
        customerId = customerRes.data.id;
      }

      const result =
        await this.stripeService.customer.createSetupIntent(customerId);
      return res.status(result.status).json(result);
    } catch (error) {
      console.error('addPaymentMethod.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Delete('customer/payment-method')
  @UseGuards(JwtAuthGuard)
  async deletePaymentMethod(
    @Res() res: Response,
    @Req() req: CustomRequest,
    @Query() query: DeleteCustomerPaymentMethod,
  ) {
    try {
      // TODO: check if the payment method belongs to the user

      const result =
        await this.stripeService.customer.deleteCustomerPaymentMethod(
          query.paymentMethodId,
        );
      return res.status(result.status).json(result);
    } catch (error) {
      console.error('deletePaymentMethod.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }

  @Get('customer/transactions')
  @UseGuards(JwtAuthGuard)
  async getTransactions(
    @Res() res: Response,
    @Req() req: CustomRequest,
    @Query() query: GetCustomerTransactions,
  ) {
    try {
      if (!req.user?.id) {
        return res
          .status(HttpStatus.UNAUTHORIZED)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.UNAUTHORIZED,
              STRIPE_ERROR.USER_NOT_AUTHENTICATED,
            ),
          );
      }

      const user = await this.userModel.findById(req.user.id).select('role');

      if (!user) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.USER_NOT_FOUND,
            ),
          );
      }

      if (user.role !== USER_ROLES.CUSTOMER) {
        return res
          .status(HttpStatus.BAD_REQUEST)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.BAD_REQUEST,
              STRIPE_ERROR.USER_ROLE_INVALID,
            ),
          );
      }

      const stripeCustomer =
        await this.stripeService.customer.getCustomerByUserId(req.user.id);

      if (!stripeCustomer.data || !stripeCustomer.data.id) {
        return res
          .status(HttpStatus.NOT_FOUND)
          .json(
            SerializeHttpResponse(
              null,
              HttpStatus.NOT_FOUND,
              STRIPE_ERROR.STRIPE_CUSTOMER_NOT_FOUND,
            ),
          );
      }

      const result =
        await this.stripeService.customer.getTransactionsForCustomer(
          stripeCustomer.data.id,
          query,
        );
      return res.status(result.status).json(result);
    } catch (error) {
      console.error('getTransactions.Error ==>', error);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json(
          SerializeHttpResponse(
            null,
            HttpStatus.INTERNAL_SERVER_ERROR,
            STRIPE_ERROR.INTERNAL_SERVER_ERROR,
          ),
        );
    }
  }
}
