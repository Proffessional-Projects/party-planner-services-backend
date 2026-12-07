import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OneSignalModule } from './modules/onesignal/onesignal.module';
import { UserModule } from './modules/user/user.module';
import { AuthModule } from './modules/auth/auth.module';
import { MediaModule } from './modules/media/media.module';
import { EmailModule } from './modules/email/email.module';
import { CONFIG } from './constants/config.constant';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ListingModule } from './modules/listing-management/listing.module';
import { BookingModule } from './modules/booking/booking.module';
import { ChatModule } from './modules/chat/chat.module';
import { StripeModule } from './modules/stripe/stripe.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AdminModule } from './modules/admin/admin.module';
import { CartModule } from './modules/cart/cart.module';
import { DisputeModule } from './modules/dispute-management/dispute.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>(CONFIG.MONGODB_URI),
      }),
      inject: [ConfigService],
    }),
    OneSignalModule,
    UserModule,
    AuthModule,
    MediaModule,
    EmailModule,
    NotificationsModule,
    ListingModule,
    BookingModule,
    ChatModule,
    StripeModule,
    AnalyticsModule,
    AdminModule,
    CartModule,
    DisputeModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
