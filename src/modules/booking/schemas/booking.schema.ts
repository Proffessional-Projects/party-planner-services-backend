import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BOOKING_STATUS, PAYMENT_STATUS } from '../constants/enums';
import { Location } from '../../listing-management/schemas/listing.schema';

@Schema({ timestamps: true })
export class Booking {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  customerId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  vendorId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'Listing' })
  listingId: Types.ObjectId;

  @Prop({ required: true, type: Date })
  date: Date;

  @Prop({ type: String, trim: true })
  time: string;

  @Prop({ type: String, trim: true })
  duration: string;

  @Prop({ type: Object })
  perHeadCounts: Record<string, number>;

  @Prop({ required: true, type: Location })
  customerAddress: Location;

  @Prop({ type: String, trim: true })
  specialRequests: string;

  @Prop({ required: true, type: String, trim: true })
  listingRateType: string;

  @Prop({ required: true, type: Number, min: 0 })
  price: number;

  @Prop({ required: true, default: false, type: Boolean })
  isPaid: boolean;

  @Prop({
    required: true,
    type: String,
    enum: Object.values(PAYMENT_STATUS),
    default: PAYMENT_STATUS.PENDING,
  })
  paymentStatus: string;

  @Prop({ type: String, trim: true })
  paymentId: string;

  @Prop({
    required: true,
    type: String,
    enum: Object.values(BOOKING_STATUS),
    default: BOOKING_STATUS.NEW_REQUESTS,
  })
  status: BOOKING_STATUS;

  @Prop({ required: true, type: String, trim: true })
  listingTitle: string;

  @Prop({ required: true, type: String, trim: true })
  listingDescription: string;

  @Prop({ required: true, type: String, trim: true })
  listingDeliveryOptions: string;

  @Prop({ required: true, type: [String], trim: true })
  listingCategory: string[];

  @Prop({ required: true, type: Location })
  listingLocation: Location;

  createdAt: Date;

  updatedAt: Date;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);

export type BookingDocument = Booking & Document;
