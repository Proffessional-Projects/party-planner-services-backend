import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { DISPUTE_STATUS } from '../constants/enums';

@Schema({ timestamps: true })
export class Dispute {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Booking' })
  bookingId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  customerId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  vendorId: Types.ObjectId;

  @Prop({ required: true, type: String, trim: true })
  comments: string;

  @Prop({
    required: true,
    type: String,
    enum: Object.values(DISPUTE_STATUS),
    default: DISPUTE_STATUS.OPEN,
  })
  status: DISPUTE_STATUS;

  @Prop({ type: String, trim: true })
  adminNotes: string;

  @Prop({ type: String, trim: true })
  resolution: string;

  @Prop({ type: Date })
  resolvedAt: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  resolvedBy: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  isRefunded: boolean;

  @Prop({ type: String, trim: true })
  refundId: string;

  @Prop({ type: Number })
  refundAmount: number;

  @Prop({ type: Date })
  refundedAt: Date;

  // Deadline for customer to open dispute (2 days after booking completion)
  @Prop({ required: true, type: Date })
  disputeDeadline: Date;

  createdAt: Date;

  updatedAt: Date;
}

export const DisputeSchema = SchemaFactory.createForClass(Dispute);

export type DisputeDocument = Dispute & Document;
