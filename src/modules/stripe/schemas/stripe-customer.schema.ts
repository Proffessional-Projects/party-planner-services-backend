import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class StripeCustomer {
  @Prop({ required: true, unique: true, type: String })
  customerId: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const StripeCustomerSchema =
  SchemaFactory.createForClass(StripeCustomer);
export type StripeCustomerDocument = StripeCustomer & Document;
