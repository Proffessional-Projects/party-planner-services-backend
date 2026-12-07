import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DisputeService } from './dispute.service';
import { DisputeController } from './dispute.controller';
import { Dispute, DisputeSchema } from './schemas/dispute.schema';
import { User, UserSchema } from '../user/user.schema';
import { Booking, BookingSchema } from '../booking/schemas/booking.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Dispute.name, schema: DisputeSchema },
      { name: User.name, schema: UserSchema },
      { name: Booking.name, schema: BookingSchema },
    ]),
    NotificationsModule,
    EmailModule,
  ],
  controllers: [DisputeController],
  providers: [DisputeService],
  exports: [DisputeService],
})
export class DisputeModule {}
