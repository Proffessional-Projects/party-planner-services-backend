import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class StripeConnectedAccount {
  @Prop({ required: true, unique: true, type: String })
  accountId: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  onBoardingComplete: boolean;

  @Prop({ type: String, enum: ['active', 'pending', 'inactive'], default: null })
  transfersStatus: string | null;

  @Prop({ type: Boolean, default: false })
  transfersActive: boolean;

  @Prop({ type: Boolean, default: false })
  transfersPending: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const StripeConnectedAccountSchema = SchemaFactory.createForClass(
  StripeConnectedAccount,
);
export type StripeConnectedAccountDocument = StripeConnectedAccount & Document;
