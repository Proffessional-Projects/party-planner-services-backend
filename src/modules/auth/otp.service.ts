import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { HttpStatus, Injectable } from '@nestjs/common';
import { Otp } from './otp.schema';
import { EmailService } from '../email/email.service';
import {
  CONFIG,
  DEFAULT_TOKEN_VALIDITY,
  EMAIL_TOKEN_VALIDITY,
  OTP_EXPIRY_MINUTES,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  USE_TOTP,
} from 'src/constants/config.constant';
import { OtpDto } from './dto/otp.dto';
import { OTP_TYPE } from 'src/types/otp.type';
import { EMAIL_SUBJECT } from 'src/types/email.type';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { AUTH_ERRORS } from 'src/constants/api-response/auth.response';
import {
  generateSecureOTP,
  generateTOTP,
  generateTOTPSecret,
  verifyTOTP,
} from 'src/utils/auth.util';
import { ITemplates } from 'src/types/templates.type';
import {
  OTP_ERROR,
  OTP_SUCCESS,
} from 'src/constants/api-response/otp.response';
import { TOKEN_TYPES } from 'src/constants/auth.constant';
import { JwtService } from '@nestjs/jwt';
import { UserEmailDto } from './dto/forgot-password.dto';
import { User } from '../user/user.schema';
import { SESMailService } from '../email/ses-email.service';
import { USER_STATUS } from 'src/constants/user.constant';
import { RefreshTokenService } from './refresh-token.service';
import { AUTH_SUCCESS } from 'src/constants/api-response/auth.response';

@Injectable()
export class OtpService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Otp.name) private readonly otpModel: Model<Otp>,
    private readonly emailService: EmailService,
    private readonly sesEmailService: SESMailService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  async generateOTP(
    userInput: UserEmailDto,
    accessType: OTP_TYPE,
    subject: EMAIL_SUBJECT,
  ) {
    const user = await this.userModel.findOne({ email: userInput.email });

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        AUTH_ERRORS.USER_NOT_FOUND,
      );
    }

    // Check for recent OTP to prevent spam
    const recentOtp = await this.otpModel.findOne({
      email: userInput.email,
      accessType,
      isVerified: false,
      createdAt: {
        $gte: new Date(Date.now() - OTP_RESEND_COOLDOWN_SECONDS * 1000),
      },
    });

    if (recentOtp) {
      return SerializeHttpResponse(
        null,
        HttpStatus.TOO_MANY_REQUESTS,
        `Please wait ${OTP_RESEND_COOLDOWN_SECONDS} seconds before requesting a new OTP`,
      );
    }

    // Generate OTP based on configuration
    let otp: string;
    let secret: string | undefined;

    if (USE_TOTP) {
      // Use TOTP (Time-based OTP) - more secure
      secret = generateTOTPSecret();
      otp = generateTOTP(secret);
    } else {
      // Use cryptographically secure random OTP
      otp = generateSecureOTP(OTP_LENGTH);
    }

    // Calculate expiry time
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    // Mark old OTPs as verified (invalidate them)
    await this.otpModel.updateMany(
      {
        email: userInput.email,
        accessType,
        isVerified: false,
      },
      { isVerified: true },
    );

    // Create new OTP record
    await this.otpModel.create({
      otp,
      accessType,
      isVerified: false,
      email: userInput.email,
      secret,
      expiresAt,
      attempts: 0,
    });

    // Send OTP via email
    const emailData = { otp, name: user.name, email: user.email };
    const template = await this.emailService.loadTemplate(
      ITemplates.OTP,
      emailData,
    );

    await this.sesEmailService.sendEmail(user.email, subject, template);
    return SerializeHttpResponse(true, HttpStatus.OK, OTP_SUCCESS.GENERATE_OTP);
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

  async validateOTP(userInput: OtpDto, accessType: OTP_TYPE) {
    const otpRecord = await this.otpModel.findOne({
      email: userInput.email,
      accessType: accessType,
      isVerified: false,
    });

    if (!otpRecord) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        OTP_ERROR.OTP_NOT_VERIFIED,
      );
    }

    // Check if OTP has expired
    if (otpRecord.expiresAt && new Date() > otpRecord.expiresAt) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        OTP_ERROR.OTP_EXPIRED,
      );
    }

    // Check max attempts
    if (otpRecord.attempts >= OTP_MAX_ATTEMPTS) {
      otpRecord.isVerified = true;
      await otpRecord.save();
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        'Maximum OTP verification attempts exceeded. Please request a new OTP.',
      );
    }

    // Verify OTP
    let isValid = false;

    if (USE_TOTP && otpRecord.secret) {
      // Verify TOTP
      isValid = verifyTOTP(userInput.otp, otpRecord.secret);
    } else {
      // Verify simple OTP
      isValid = otpRecord.otp === userInput.otp;
    }

    // Update attempts
    otpRecord.attempts += 1;
    otpRecord.lastAttemptAt = new Date();

    if (!isValid) {
      await otpRecord.save();
      const remainingAttempts = OTP_MAX_ATTEMPTS - otpRecord.attempts;
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        `Invalid OTP. ${remainingAttempts} attempt(s) remaining.`,
      );
    }

    // OTP is valid
    otpRecord.isVerified = true;
    await otpRecord.save();

    const resetToken = this.generateToken(
      '',
      userInput.email,
      EMAIL_TOKEN_VALIDITY,
      TOKEN_TYPES.RESET_PASSWORD_TOKEN,
    );

    return SerializeHttpResponse(
      { resetToken },
      HttpStatus.OK,
      OTP_SUCCESS.VERIFIED_OTP,
    );
  }

  async verifySignupOtp(userInput: OtpDto) {
    const otpRecord = await this.otpModel.findOne({
      email: userInput.email,
      accessType: OTP_TYPE.SIGNUP,
      isVerified: false,
    });

    if (!otpRecord) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        OTP_ERROR.OTP_NOT_VERIFIED,
      );
    }

    // Check if OTP has expired
    if (otpRecord.expiresAt && new Date() > otpRecord.expiresAt) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        OTP_ERROR.OTP_EXPIRED,
      );
    }

    // Check max attempts
    if (otpRecord.attempts >= OTP_MAX_ATTEMPTS) {
      otpRecord.isVerified = true;
      await otpRecord.save();
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        'Maximum OTP verification attempts exceeded. Please request a new OTP.',
      );
    }

    // Verify OTP
    let isValid = false;

    if (USE_TOTP && otpRecord.secret) {
      isValid = verifyTOTP(userInput.otp, otpRecord.secret);
    } else {
      isValid = otpRecord.otp === userInput.otp;
    }

    // Update attempts
    otpRecord.attempts += 1;
    otpRecord.lastAttemptAt = new Date();

    if (!isValid) {
      await otpRecord.save();
      const remainingAttempts = OTP_MAX_ATTEMPTS - otpRecord.attempts;
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        `Invalid OTP. ${remainingAttempts} attempt(s) remaining.`,
      );
    }

    // OTP is valid
    otpRecord.isVerified = true;
    await otpRecord.save();

    // Update user email verification and status
    const user = await this.userModel.findOne({
      email: userInput.email.toLowerCase(),
    });

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        AUTH_ERRORS.USER_NOT_FOUND,
      );
    }

    user.emailVerified = true;
    // If user is PENDING (non-vendor), activate them
    // If user is UNAPPROVED (vendor), keep them UNAPPROVED for admin approval
    if (user.status === USER_STATUS.PENDING) {
      user.status = USER_STATUS.ACTIVE;
    }
    await user.save();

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
        requiresOtpVerification: false,
        emailVerified: user.emailVerified,
      },
      HttpStatus.OK,
      AUTH_SUCCESS.ACCOUNT_LOGIN,
    );
  }
}
