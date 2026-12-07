import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import {
  USER_ROLES,
  USER_STATUS,
  VENDOR_TYPE,
} from 'src/constants/user.constant';
import { AUTH_PROVIDER } from 'src/constants/auth.constant';
import { MediaFile } from 'src/schemas/media-file.schema';

@Schema({ _id: false })
export class PinLocation {
  @Prop({ required: true, type: Number })
  latitude: number;

  @Prop({ required: true, type: Number })
  longitude: number;

  @Prop({ required: true, type: String })
  address: string;
}

@Schema({ _id: false })
export class TimeSlot {
  @Prop({ required: true, type: String })
  startTime: string;

  @Prop({ required: true, type: String })
  endTime: string;
}

@Schema({ _id: false })
export class DayAvailability {
  @Prop({ type: [TimeSlot], default: [] })
  timeSlots: TimeSlot[];
}

@Schema({ _id: false })
export class Availability {
  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  monday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  tuesday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  wednesday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  thursday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  friday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  saturday: DayAvailability;

  @Prop({
    type: DayAvailability,
    default: () => ({ timeSlots: [] }),
  })
  sunday: DayAvailability;
}

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, trim: true, type: String })
  name: string;

  @Prop({
    trim: true,
    unique: true,
    type: String,
    required: true,
    lowercase: true,
  })
  email: string;

  @Prop({ required: true, trim: true, type: String })
  phone: string;

  @Prop({ required: true, enum: Object.values(USER_ROLES), type: String })
  role: USER_ROLES;

  @Prop({ required: true, type: String })
  password: string;

  @Prop({ required: true, default: false, type: Boolean })
  emailVerified: boolean;

  @Prop({
    required: true,
    type: String,
    default: USER_STATUS.PENDING,
    enum: Object.values(USER_STATUS),
  })
  status: USER_STATUS;

  @Prop({ type: MediaFile })
  avatar: MediaFile;

  @Prop({
    type: String,
    enum: Object.values(AUTH_PROVIDER),
    default: AUTH_PROVIDER.CUSTOM,
  })
  provider: AUTH_PROVIDER;

  @Prop({ type: String })
  stripeCustomerId: string;

  @Prop({ type: String })
  stripeConnectedAccountId: string;

  @Prop({ type: String })
  paypalCustomerId: string;

  @Prop({ type: String })
  paypalSubscriptionId: string;

  // Vendor-specific fields
  @Prop({ type: String, trim: true })
  businessName: string;

  @Prop({ type: PinLocation })
  pinLocation: PinLocation;

  @Prop({
    type: String,
    trim: true,
  })
  vendorType: VENDOR_TYPE;

  @Prop({ type: [MediaFile], default: [] })
  verificationId: MediaFile[];

  @Prop({ type: Boolean, default: false })
  isAvailable: boolean;

  @Prop({ type: Availability })
  availability: Availability;

  @Prop({ type: Boolean, default: false })
  isProfileCompleted: boolean;

  // Common optional fields
  @Prop({ type: String, trim: true })
  bio: string;

  // Favorites - array of listing IDs
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Listing' }], default: [] })
  favorites: Types.ObjectId[];

  // Cart - array of listing IDs
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Listing' }], default: [] })
  cart: Types.ObjectId[];
}

export const UserSchema = SchemaFactory.createForClass(User);

export type UserDocument = User & Document;

UserSchema.methods.toJSON = function () {
  const user = this.toObject();
  delete user.password;
  return user;
};
