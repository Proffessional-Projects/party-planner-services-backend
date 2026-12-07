import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

// import { LoggerService } from 'src/shared/logger/logger.service';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';
import { User, UserSchema } from '../user/user.schema';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
  controllers: [MediaController],
  providers: [MediaService, ConfigService],
  exports: [MediaService],
})
export class MediaModule {}
