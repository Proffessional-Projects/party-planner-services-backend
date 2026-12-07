import { Types } from 'mongoose';

export interface ListingFilter {
  status?: string;
  isDeleted: boolean;
  _id?: { $in: Types.ObjectId[] };
  listingType?: string;
  category?: string;
  deliveryOptions?: string;
  'location.address'?: { $regex: string; $options: string };
  $or?: Array<
    | { title: { $regex: string; $options: string } }
    | { description: { $regex: string; $options: string } }
  >;
  isActive?: boolean;
  rate?: {
    $gte?: number;
    $lte?: number;
  };
  averageRating?: {
    $gte: number;
  };
  vendorId?: Types.ObjectId | { $in: Types.ObjectId[] };
}

export type ListingSortOption = Record<string, 1 | -1>;
