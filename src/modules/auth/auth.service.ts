import * as bcrypt from 'bcrypt';
import { Model, Types } from 'mongoose';
import { JwtService } from '@nestjs/jwt';
import { OtpService } from './otp.service';
import { SignupDto } from './dto/signup.dto';
import { AppleDto } from './dto/apple.dto';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import {
  UserEmailDto,
  VerifyResetPasswordDto,
} from './dto/forgot-password.dto';
import {
  CONFIG,
  DEFAULT_TOKEN_VALIDITY,
  EMAIL_TOKEN_VALIDITY,
  USE_REFRESH_TOKEN,
} from 'src/constants/config.constant';

import { SignInDto } from './dto/signin.dto';
import {
  AUTH_ERRORS,
  AUTH_SUCCESS,
} from 'src/constants/api-response/auth.response';

import { createHashPassword } from 'src/utils/auth.util';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';

import { ITemplates } from 'src/types/templates.type';
import { TOKEN_TYPES } from 'src/constants/auth.constant';
import { User, Availability, DayAvailability } from '../user/user.schema';
import {
  USER_ROLES,
  USER_STATUS,
  WEEK_DAYS,
} from 'src/constants/user.constant';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SESMailService } from '../email/ses-email.service';
import { SocialAuthService } from './social-auth.service';
import { RefreshTokenService } from './refresh-token.service';
import { OTP_TYPE } from 'src/types/otp.type';
import { EMAIL_SUBJECT } from 'src/types/email.type';
import { AUTH_MODULE_ERRORS } from './constants/errors';
import { AUTH_MODULE_SUCCESS } from './constants/success';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from 'src/constants/notification';

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly jwtService: JwtService,
    private readonly otpService: OtpService,
    private readonly sesEmailService: SESMailService,
    private readonly configService: ConfigService,
    private readonly socialAuthService: SocialAuthService,
    private readonly refreshTokenService: RefreshTokenService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private getDefaultAvailability(): Availability {
    const defaultTimeSlot = {
      startTime: '09:00',
      endTime: '17:00',
    };

    const availability: Partial<Availability> = {};
    WEEK_DAYS.forEach((day) => {
      const dayKey = day as keyof Availability;
      availability[dayKey] = {
        timeSlots: [defaultTimeSlot],
      } as DayAvailability;
    });

    return availability as Availability;
  }

  async verifyPassword(plainTextPassword: string, hashedPassword: string) {
    return bcrypt.compare(plainTextPassword, hashedPassword);
  }

  async validateUser(email: string, password: string): Promise<any> {
    const user = await this.userModel.findOne({ email });
    if (user && (await bcrypt.compare(password, user.password))) {
      if (user.emailVerified) {
        throw new UnauthorizedException(AUTH_ERRORS.EMAIL_NOT_VERIFIED);
      }

      const { password, ...result } = user.toObject();
      return result;
    }
    return null;
  }

  async verifyToken(token: string, type: TOKEN_TYPES) {
    try {
      const secret = this.configService.get<string>(CONFIG.JWT_SECRET);
      const response = await this.jwtService.verify(token, { secret });
      if (response.type !== type) {
        return { success: false, message: AUTH_ERRORS.INVALID_TOKEN };
      }
      return { success: true, message: AUTH_SUCCESS.VALID_TOKEN };
    } catch {
      return { success: false, message: AUTH_ERRORS.INVALID_TOKEN };
    }
  }

  generateToken(
    userId: string,
    email: string,
    expiresIn: string | number,
    type: TOKEN_TYPES,
  ) {
    const payload = { sub: userId, email, type };
    const secret = this.configService.get<string>(CONFIG.JWT_SECRET);

    return this.jwtService.sign(payload, {
      secret,
      expiresIn: expiresIn as any, // Accepts both string ("7d") and number (in seconds)
    });
  }

  async signup(data: SignupDto) {
    const user = await this.userModel.findOne({
      email: data.email.toLowerCase(),
    });

    if (user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        AUTH_ERRORS.DUPLICATE_EMAIL,
      );
    }

    const hashedPassword = await createHashPassword(data.password);

    // Determine initial status based on role
    const initialStatus =
      data.role === USER_ROLES.VENDOR
        ? USER_STATUS.UNAPPROVED // Vendors need admin approval
        : USER_STATUS.PENDING; // Other roles just need email verification

    // Map DTO fields to User schema fields
    const userData: any = {
      name: data.fullName,
      email: data.email.toLowerCase(),
      phone: data.phoneNumber,
      password: hashedPassword,
      role: data.role,
      status: initialStatus,
      isProfileCompleted: false,
      availability: this.getDefaultAvailability(),
    };

    const createdUser = await this.userModel.create(userData);

    const otpData = { email: data.email };

    await this.otpService.generateOTP(
      otpData,
      OTP_TYPE.SIGNUP,
      EMAIL_SUBJECT.SIGNUP_OTP,
    );

    // Send notification to all admins about new user registration
    try {
      if (data.role === USER_ROLES.VENDOR) {
        await this.notificationsService.sendToAllAdmins({
          type: NotificationType.ADMIN_NEW_VENDOR_REGISTERED,
          title: 'New Vendor Registration',
          message: `A new vendor requires approval: ${data.fullName} (${data.email})`,
          data: {
            userId: createdUser._id.toString(),
            userName: data.fullName,
            userEmail: data.email,
            userPhone: data.phoneNumber,
            userRole: data.role,
            userStatus: initialStatus,
          },
        });
      } else {
        await this.notificationsService.sendToAllAdmins({
          type: NotificationType.ADMIN_NEW_USER_REGISTERED,
          title: 'New User Registration',
          message: `A new user has registered: ${data.fullName} (${data.email})`,
          data: {
            userId: createdUser._id.toString(),
            userName: data.fullName,
            userEmail: data.email,
            userRole: data.role,
            userStatus: initialStatus,
          },
        });
      }
    } catch (error) {
      console.error('Failed to send admin notification for new user:', error);
      // Don't fail registration if notification fails
    }

    return SerializeHttpResponse(
      true,
      HttpStatus.CREATED,
      AUTH_SUCCESS.ACCOUNT_CREATION,
    );
  }

  async signIn(data: SignInDto) {
    const user = await this.userModel.findOne({
      email: data.email.toLowerCase(),
    });

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.UNAUTHORIZED,
        AUTH_ERRORS.INCORRECT_CREDENTIALS,
      );
    }

    const verify = await this.verifyPassword(data.password, user.password);

    if (!verify) {
      return SerializeHttpResponse(
        null,
        HttpStatus.UNAUTHORIZED,
        AUTH_ERRORS.INCORRECT_CREDENTIALS,
      );
    }

    // Check if user account is inactive
    if (
      user.status === USER_STATUS.INACTIVE ||
      user.status === USER_STATUS.SUSPENDED
    ) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        AUTH_MODULE_ERRORS.ACCOUNT_DEACTIVATED,
      );
    }

    // If email is not verified, resend OTP
    if (!user.emailVerified) {
      const otpData = { email: user.email };
      await this.otpService.generateOTP(
        otpData,
        OTP_TYPE.SIGNUP,
        EMAIL_SUBJECT.SIGNUP_OTP,
      );
    }

    // Generate token regardless of email verification status
    // Use refresh token feature if enabled, otherwise use old token flow
    if (USE_REFRESH_TOKEN) {
      const tokens = await this.refreshTokenService.generateTokens(
        user._id.toString(),
        user.email,
      );

      return SerializeHttpResponse(
        {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresIn: tokens.expiresIn,
          refreshExpiresIn: tokens.refreshExpiresIn,
          user: user.toJSON(),
          requiresOtpVerification: !user.emailVerified, // Flag for frontend redirect
          emailVerified: user.emailVerified,
        },
        HttpStatus.OK,
        user.emailVerified
          ? AUTH_SUCCESS.ACCOUNT_LOGIN
          : AUTH_MODULE_SUCCESS.LOGIN_VERIFY_EMAIL,
      );
    } else {
      // Old token flow (backward compatible)
      const token = this.generateToken(
        user._id.toString(),
        user.email,
        DEFAULT_TOKEN_VALIDITY,
        TOKEN_TYPES.SIGNIN_TOKEN,
      );

      return SerializeHttpResponse(
        {
          token,
          user: user.toJSON(),
          requiresOtpVerification: !user.emailVerified, // Flag for frontend redirect
          emailVerified: user.emailVerified,
        },
        HttpStatus.OK,
        user.emailVerified
          ? AUTH_SUCCESS.ACCOUNT_LOGIN
          : AUTH_MODULE_SUCCESS.LOGIN_VERIFY_EMAIL,
      );
    }
  }

  async forgotPassword(data: UserEmailDto) {
    const user = await this.userModel.findOne({
      email: data.email.toLowerCase(),
    });

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        AUTH_ERRORS.USER_NOT_FOUND,
      );
    }

    const token = this.generateToken(
      user._id.toString(),
      user.email,
      EMAIL_TOKEN_VALIDITY,
      TOKEN_TYPES.RESET_PASSWORD_TOKEN,
    );

    const emailData = {
      name: user.name,
      email: data.email,
      token: token,
      url: this.configService.get<string>(CONFIG.FRONTEND_URL),
    };

    const template = await this.sesEmailService.loadTemplate(
      ITemplates.FORGOT_PASSWORD,
      emailData,
    );

    const subject = 'Forgot Password';
    await this.sesEmailService.sendEmail(data.email, subject, template);

    return SerializeHttpResponse(
      null,
      HttpStatus.OK,
      AUTH_SUCCESS.FORGOT_PASSWORD,
    );
  }

  async verifyResetPassword(data: VerifyResetPasswordDto) {
    const verifiedToken = await this.verifyToken(
      data.token,
      TOKEN_TYPES.RESET_PASSWORD_TOKEN,
    );

    if (!verifiedToken.success) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        AUTH_ERRORS.INVALID_TOKEN,
      );
    }

    const hashedPassword = await createHashPassword(data.password);

    await this.userModel.findOneAndUpdate(
      { email: data.email.toLowerCase() },
      { password: hashedPassword },
    );

    return SerializeHttpResponse(
      null,
      HttpStatus.OK,
      AUTH_SUCCESS.RESET_PASSWORD,
    );
  }

  async changePassword(userId: string, data: ChangePasswordDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        AUTH_ERRORS.USER_NOT_FOUND,
      );
    }

    // Check if user has a password (social auth users may not have one)
    if (!user.password) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        AUTH_MODULE_ERRORS.NO_PASSWORD_SET,
      );
    }

    const isPasswordValid = await this.verifyPassword(
      data.currentPassword,
      user.password,
    );

    if (!isPasswordValid) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        AUTH_ERRORS.INCORRECT_CURRENT_PASSWORD,
      );
    }

    const hashedPassword = await createHashPassword(data.newPassword);

    // Use findByIdAndUpdate to avoid full document validation (admins don't have pinLocation)
    await this.userModel.findByIdAndUpdate(
      userId,
      { password: hashedPassword },
      { runValidators: false },
    );

    return SerializeHttpResponse(
      null,
      HttpStatus.OK,
      AUTH_SUCCESS.PASSWORD_CHANGED,
    );
  }

  async handleAppleAuth(data: AppleDto) {
    return await this.socialAuthService.verifyAppleToken(data.idToken);
  }
}
