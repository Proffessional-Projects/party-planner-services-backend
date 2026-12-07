import {
  UserEmailDto,
  VerifyResetPasswordDto,
} from './dto/forgot-password.dto';
import { OtpDto } from './dto/otp.dto';
import { OtpService } from './otp.service';
import { SignupDto } from './dto/signup.dto';
import { SignInDto } from './dto/signin.dto';
import { AppleDto } from './dto/apple.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { AuthService } from './auth.service';
import { RefreshTokenService } from './refresh-token.service';
import { OTP_TYPE } from 'src/types/otp.type';
import { UserService } from '../user/user.service';
import { GetUser } from 'src/decorator/user.decorator';
import { EMAIL_SUBJECT } from '../../types/email.type';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Body, Controller, Get, Post, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { OnboardingDto } from '../user/dto/onboarding.dto';
import { USER_ROLES } from 'src/constants/user.constant';

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private readonly otpService: OtpService,
    private readonly userService: UserService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  @ApiBearerAuth()
  @Get('get-authenticated-user')
  @UseGuards(JwtAuthGuard)
  getAuthenticatedUser(@GetUser('id') userId: string) {
    return this.userService.findOne(userId);
  }

  @Post('signup')
  signup(@Body() signUpDto: SignupDto) {
    return this.authService.signup(signUpDto);
  }

  @Post('login')
  async login(@Body() signInDto: SignInDto) {
    return this.authService.signIn(signInDto);
  }

  @Post('forgot-password')
  async forgotPassword(@Body() data: UserEmailDto) {
    return this.otpService.generateOTP(
      data,
      OTP_TYPE.FORGOT_PASSWORD,
      EMAIL_SUBJECT.FORGOT_PASSWORD_OTP,
    );
  }

  @Post('verify-forgot-password-otp')
  async verifyForgotPasswordOtp(@Body() userInput: OtpDto) {
    return this.otpService.validateOTP(userInput, OTP_TYPE.FORGOT_PASSWORD);
  }

  @Post('verify-reset-password')
  async verifyResetPassword(@Body() data: VerifyResetPasswordDto) {
    return this.authService.verifyResetPassword(data);
  }

  @Post('verify-signup-otp')
  async verifySignupOtp(@Body() userInput: OtpDto) {
    return this.otpService.verifySignupOtp(userInput);
  }

  @ApiBearerAuth()
  @Post('resend-otp')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Resend OTP',
    description: 'Resend OTP to the provided email address. Requires authentication.',
  })
  async resendOtp(@Body() data: UserEmailDto) {
    return this.otpService.generateOTP(
      data,
      OTP_TYPE.SIGNUP,
      EMAIL_SUBJECT.SIGNUP_OTP,
    );
  }

  @ApiBearerAuth()
  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @GetUser('id') userId: string,
    @Body() data: ChangePasswordDto,
  ) {
    return this.authService.changePassword(userId, data);
  }

  @Post('apple/callback')
  async handleAppleAuth(@Body() appleDto: AppleDto, @Res() res: Response) {
    const response = await this.authService.handleAppleAuth(appleDto);
    return res.status(response.status).json(response);
  }

  @Post('refresh-token')
  async refreshToken(@Body() refreshTokenDto: RefreshTokenDto) {
    return this.refreshTokenService.refreshAccessToken(
      refreshTokenDto.refreshToken,
    );
  }

  @ApiBearerAuth()
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  async logout(@Body() refreshTokenDto: RefreshTokenDto) {
    return this.refreshTokenService.revokeRefreshToken(
      refreshTokenDto.refreshToken,
    );
  }

  @ApiBearerAuth()
  @Post('logout-all-devices')
  @UseGuards(JwtAuthGuard)
  async logoutAllDevices(@GetUser('id') userId: string) {
    return this.refreshTokenService.revokeAllUserTokens(userId);
  }

  @ApiBearerAuth()
  @Get('active-sessions')
  @UseGuards(JwtAuthGuard)
  async getActiveSessions(@GetUser('id') userId: string) {
    return this.refreshTokenService.getUserActiveTokens(userId);
  }

  @Post('onboarding')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Complete vendor onboarding',
    description:
      'Update vendor profile with businessName, pinLocation, and verificationId. Marks isProfileCompleted as true',
  })
  async completeOnboarding(
    @GetUser('id') userId: string,
    @Body() onboardingDto: OnboardingDto,
  ) {
    return this.userService.completeOnboarding(userId, onboardingDto);
  }
}
