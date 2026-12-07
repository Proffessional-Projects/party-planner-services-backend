import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { MediaFile } from 'src/schemas/media-file.schema';

@Schema({ _id: false })
export class Location {
  @Prop({ required: true, type: Number })
  latitude: number;

  @Prop({ required: true, type: Number })
  longitude: number;

  @Prop({ required: true, type: String, trim: true })
  address: string;
}

@Schema({ timestamps: true })
export class Listing {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  vendorId: Types.ObjectId;

  @Prop({
    required: true,
    type: String,
    enum: ['service', 'equipment', 'package'],
  })
  listingType: string;

  @Prop({ required: true, type: [String], trim: true })
  category: string[];

  @Prop({ required: true, type: String, trim: true })
  description: string;

  @Prop({ required: true, type: Location })
  location: Location;

  @Prop({ type: Number })
  minimumHours: number;

  @Prop({ type: Number })
  maximumHours: number;

  @Prop({ required: true, type: String, trim: true })
  title: string;

  @Prop({ required: true, type: [MediaFile], default: [] })
  images: MediaFile[];

  @Prop({ required: true, type: String, trim: true })
  deliveryOptions: string;

  @Prop({
    required: true,
    type: String,
    enum: ['fixed', 'perHead', 'perHour'],
  })
  rateType: string;

  @Prop({ type: Number })
  rate: number;

  @Prop({ type: Object })
  perHeadPrices: Record<string, number>;

  // @Prop({ type: Number, default: null })
  // initialQuantity: number;

  @Prop({ type: Number, default: 0, min: 0, max: 5 })
  averageRating: number;

  @Prop({ type: Number, default: 0, min: 0 })
  totalReviews: number;

  @Prop({
    required: true,
    type: String,
    default: 'PENDING',
    enum: ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'],
  })
  status: string;

  @Prop({ required: true, default: true, type: Boolean })
  isActive: boolean;

  @Prop({ required: true, default: false, type: Boolean })
  isDeleted: boolean;

  createdAt: Date;

  updatedAt: Date;
}

export const ListingSchema = SchemaFactory.createForClass(Listing);

// Create geospatial index for location-based queries
// Using 2dsphere index for efficient geospatial queries
ListingSchema.index(
  { 'location.longitude': 1, 'location.latitude': 1 },
  { name: 'location_2dsphere' },
);

export type ListingDocument = Listing & Document;
