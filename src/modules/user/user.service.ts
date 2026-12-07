import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import {
  UserSuccessMessages,
  UserErrorMessages,
} from 'src/constants/api-response/user.response';
import {
  User,
  UserDocument,
  Availability,
  DayAvailability,
} from './user.schema';
import { Injectable, HttpStatus } from '@nestjs/common';
import {
  createHashPassword,
  comparePassword,
  generatePassword,
} from 'src/utils/auth.util';
import { SerializeHttpResponse } from 'src/utils/serializer';
import {
  CreateUserDto,
  UpdateUserDto,
  ChangeEmailDto,
  SetAvailabilityDto,
  ToggleAvailabilityDto,
} from './dto/user.dto';
import { OnboardingDto } from './dto/onboarding.dto';
import {
  USER_STATUS,
  USER_ROLES,
  WEEK_DAYS,
} from 'src/constants/user.constant';
import { MediaService } from '../media/media.service';
import { FOLDER_NAME } from 'src/constants/media.constant';
import { SESMailService } from '../email/ses-email.service';
import { ITemplates } from 'src/types/templates.type';

@Injectable()
export class UserService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly mediaService: MediaService,
    private readonly sesEmailService: SESMailService,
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

  async create(createUserDto: CreateUserDto) {
    const existingUser = await this.userModel.findOne({
      email: createUserDto.email.toLowerCase(),
    });

    if (existingUser) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        UserErrorMessages.ALREADY_EXISTS,
      );
    }

    const password = generatePassword();
    const hashedPassword = await createHashPassword(password);
    const payload: any = {
      ...createUserDto,
      password: hashedPassword,
      status: USER_STATUS.PENDING,
      availability: this.getDefaultAvailability(),
    };

    if (createUserDto.organization) {
      payload.organization = new Types.ObjectId(createUserDto.organization);
    }

    const user = await this.userModel.create(payload);

    const emailPayload = {
      email: user.email,
      invitedUserName: user.name,
      password: password,
      userRole: user.role.toLocaleLowerCase(),
    };

    await this.sendOnBoardingEmail(emailPayload);

    return SerializeHttpResponse(
      user,
      HttpStatus.CREATED,
      UserSuccessMessages.CREATED,
    );
  }

  async sendOnBoardingEmail(payload: {
    email: string;
    invitedUserName: string;
    password: string;
  }) {
    const template = await this.sesEmailService.loadTemplate(
      ITemplates.NEW_USER,
      payload,
    );

    const subject = 'Welcome to "Platform Name"';
    await this.sesEmailService.sendEmail(payload.email, subject, template);
  }

  async findAll() {
    const users = await this.userModel.find().select('-password');
    return SerializeHttpResponse(
      users,
      HttpStatus.OK,
      UserSuccessMessages.RETRIEVED_ALL,
    );
  }

  async findAllUsers(organizationId: string) {
    const users = await this.userModel
      .find({ organization: new Types.ObjectId(organizationId) })
      .select('-password');

    return SerializeHttpResponse(
      users,
      HttpStatus.OK,
      UserSuccessMessages.RETRIEVED_ALL,
    );
  }

  async findOne(id: string) {
    const user = await this.userModel.findById(id).select('-password');

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    return SerializeHttpResponse(
      user,
      HttpStatus.OK,
      UserSuccessMessages.RETRIEVED,
    );
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const user = await this.userModel.findById(id);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    const payload: any = { ...updateUserDto };

    if (updateUserDto.password) {
      payload.password = await createHashPassword(updateUserDto.password);
    }

    const updatedUser = await this.userModel
      .findByIdAndUpdate(id, payload, { new: true })
      .select('-password');

    return SerializeHttpResponse(
      updatedUser,
      HttpStatus.OK,
      UserSuccessMessages.UPDATED,
    );
  }

  async remove(id: string) {
    const user = await this.userModel.findById(id);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    await this.userModel.findByIdAndDelete(id);

    return SerializeHttpResponse(
      null,
      HttpStatus.OK,
      UserSuccessMessages.DELETED,
    );
  }

  async changeEmail(userId: string, changeEmailDto: ChangeEmailDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    const isPasswordValid = await comparePassword(
      changeEmailDto.password,
      user.password,
    );

    if (!isPasswordValid) {
      return SerializeHttpResponse(
        null,
        HttpStatus.UNAUTHORIZED,
        UserErrorMessages.INVALID_PASSWORD,
      );
    }

    const existingUser = await this.userModel.findOne({
      email: changeEmailDto.email.toLowerCase(),
    });

    if (existingUser) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        UserErrorMessages.ALREADY_EXISTS,
      );
    }

    user.email = changeEmailDto.email.toLowerCase();
    user.emailVerified = false;
    await user.save();

    return SerializeHttpResponse(
      user,
      HttpStatus.OK,
      UserSuccessMessages.EMAIL_UPDATED,
    );
  }

  async toggleAvailability(userId: string, toggleDto: ToggleAvailabilityDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    if (user.role !== USER_ROLES.VENDOR) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        UserErrorMessages.UNAUTHORIZED,
      );
    }

    if (toggleDto.isAvailable) {
      const hasTimeSlots = this.hasAnyTimeSlots(user.availability);
      if (!hasTimeSlots) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          UserErrorMessages.NO_TIME_SLOTS_SET,
        );
      }
    }

    user.isAvailable = toggleDto.isAvailable;
    await user.save();

    return SerializeHttpResponse(
      { isAvailable: user.isAvailable },
      HttpStatus.OK,
      UserSuccessMessages.AVAILABILITY_TOGGLED,
    );
  }

  async setAvailability(userId: string, availabilityDto: SetAvailabilityDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    if (user.role !== USER_ROLES.VENDOR) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        UserErrorMessages.UNAUTHORIZED,
      );
    }

    if (!user.availability) {
      const initialAvailability: Partial<Availability> = {};
      WEEK_DAYS.forEach((day) => {
        const dayKey = day as keyof Availability;
        initialAvailability[dayKey] = { timeSlots: [] } as DayAvailability;
      });
      user.availability = initialAvailability as Availability;
    }

    const availability = user.availability!;

    WEEK_DAYS.forEach((day) => {
      if (availabilityDto[day]) {
        availability[day] = {
          timeSlots: availabilityDto[day]!.timeSlots || [],
        };
      }
    });

    await user.save();

    return SerializeHttpResponse(
      user.availability,
      HttpStatus.OK,
      UserSuccessMessages.AVAILABILITY_UPDATED,
    );
  }

  private hasAnyTimeSlots(availability: any): boolean {
    if (!availability) {
      return false;
    }

    return WEEK_DAYS.some(
      (day) =>
        availability[day]?.timeSlots && availability[day].timeSlots.length > 0,
    );
  }

  async getAvailability(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select('isAvailable availability role');

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    if (user.role !== USER_ROLES.VENDOR) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        UserErrorMessages.UNAUTHORIZED,
      );
    }

    return SerializeHttpResponse(
      {
        isAvailable: user.isAvailable || false,
        availability: user.availability || null,
      },
      HttpStatus.OK,
      UserSuccessMessages.AVAILABILITY_RETRIEVED,
    );
  }

  async completeOnboarding(userId: string, onboardingDto: OnboardingDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        UserErrorMessages.NOT_FOUND,
      );
    }

    if (user.role !== USER_ROLES.VENDOR) {
      return SerializeHttpResponse(
        null,
        HttpStatus.FORBIDDEN,
        UserErrorMessages.UNAUTHORIZED,
      );
    }

    const updateData: any = {
      businessName: onboardingDto.businessName,
      pinLocation: onboardingDto.pinLocation,
      isProfileCompleted: true,
    };

    if (onboardingDto.verificationId) {
      updateData.verificationId = onboardingDto.verificationId;
    }

    const updatedUser = await this.userModel
      .findByIdAndUpdate(userId, updateData, { new: true })
      .select('-password');

    return SerializeHttpResponse(
      updatedUser,
      HttpStatus.OK,
      UserSuccessMessages.UPDATED,
    );
  }
}
