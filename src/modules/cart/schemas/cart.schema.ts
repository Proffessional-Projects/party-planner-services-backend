import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { RATE_TYPE } from '../../listing-management/constants/enums';

export class Location {
  @Prop({ required: true, type: Number })
  latitude: number;

  @Prop({ required: true, type: Number })
  longitude: number;

  @Prop({ required: true, type: String, trim: true })
  address: string;
}

@Schema({ timestamps: true })
export class Cart {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User', index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'Listing' })
  listingId: Types.ObjectId;

  @Prop({
    required: true,
    type: String,
    enum: Object.values(RATE_TYPE),
  })
  rateType: RATE_TYPE;

  @Prop({ required: true, type: Date })
  date: Date;

  @Prop({ type: String, trim: true })
  time?: string;

  @Prop({ type: String, trim: true })
  duration?: string;

  @Prop({ type: Object })
  perHeadCounts?: Record<string, number>;

  @Prop({ required: true, type: Location })
  customerAddress: Location;

  @Prop({ type: String, trim: true })
  specialRequests?: string;

  @Prop({ required: true, type: Number, min: 0 })
  price: number;

  createdAt: Date;

  updatedAt: Date;
}

export const CartSchema = SchemaFactory.createForClass(Cart);

// Create compound index to prevent duplicate listing for same user, date, and time
// This allows adding the same listing for different dates/times
CartSchema.index(
  { userId: 1, listingId: 1, date: 1, time: 1 },
  { unique: true },
);

export type CartDocument = Cart & Document;
