import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { User, UserDocument } from '../user/user.schema';
import {
  Listing,
  ListingDocument,
} from '../listing-management/schemas/listing.schema';
import { Cart, CartDocument } from './schemas/cart.schema';
import { BookingService } from '../booking/booking.service';
import { AddToCartDto } from './dto/add-to-cart.dto';
import { UpdateCartDto } from './dto/update-cart.dto';
import { BookAllDto } from './dto/book-all.dto';
import { CreateBookingDto } from '../booking/dto/create-booking.dto';
import { CART_SUCCESS } from './constants/success';
import { CART_ERRORS } from './constants/errors';

@Injectable()
export class CartService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Listing.name)
    private readonly listingModel: Model<ListingDocument>,
    @InjectModel(Cart.name) private readonly cartModel: Model<CartDocument>,
    private readonly bookingService: BookingService,
  ) {}

  async addToCart(userId: string, addToCartDto: AddToCartDto) {
    try {
      // Verify user exists
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.USER_NOT_FOUND,
        );
      }

      // Verify listing exists and is available
      const listing = await this.listingModel.findById(addToCartDto.listingId);
      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.LISTING_NOT_FOUND,
        );
      }

      // Check if listing is active and not deleted
      if (!listing.isActive) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CART_ERRORS.LISTING_NOT_ACTIVE,
        );
      }
      if (listing.isDeleted) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CART_ERRORS.LISTING_DELETED,
        );
      }

      // Validate rate type matches listing
      if (addToCartDto.rateType !== listing.rateType) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Rate type does not match the listing rate type',
        );
      }

      // Check if same listing with same date and time already exists in cart
      const existingCartItem = await this.cartModel.findOne({
        userId: new Types.ObjectId(userId),
        listingId: new Types.ObjectId(addToCartDto.listingId),
        date: new Date(addToCartDto.date),
        time: addToCartDto.time || null,
      });

      if (existingCartItem) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CART_ERRORS.ITEM_ALREADY_IN_CART,
        );
      }

      // Create cart item
      const cartItem = new this.cartModel({
        userId: new Types.ObjectId(userId),
        listingId: new Types.ObjectId(addToCartDto.listingId),
        rateType: addToCartDto.rateType,
        date: new Date(addToCartDto.date),
        time: addToCartDto.time,
        duration: addToCartDto.duration,
        perHeadCounts: addToCartDto.perHeadCounts,
        customerAddress: addToCartDto.customerAddress,
        specialRequests: addToCartDto.specialRequests,
        price: addToCartDto.price,
      });

      await cartItem.save();

      // Populate listing details
      await cartItem.populate(
        'listingId',
        'title description rate rateType images category listingType vendorId minimumHours maximumHours',
      );

      return SerializeHttpResponse(
        cartItem,
        HttpStatus.CREATED,
        CART_SUCCESS.ITEM_ADDED,
      );
    } catch (error) {
      console.error('Add to cart error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.ADD_TO_CART_FAILED,
      );
    }
  }

  async getCart(userId: string) {
    try {
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.USER_NOT_FOUND,
        );
      }

      // return vendor name as well using aggregation
      const cartItems = await this.cartModel.aggregate([
        { $match: { userId: new Types.ObjectId(userId) } },
        { $sort: { createdAt: -1 } },
        // Lookup listing
        {
          $lookup: {
            from: 'listings',
            localField: 'listingId',
            foreignField: '_id',
            as: 'listing',
          },
        },
        { $unwind: { path: '$listing', preserveNullAndEmptyArrays: true } },
        // Lookup vendor from listing's vendorId
        {
          $lookup: {
            from: 'users',
            localField: 'listing.vendorId',
            foreignField: '_id',
            as: 'vendor',
          },
        },
        { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
        // Project fields with vendorName and vendorAvatar added to listing
        {
          $addFields: {
            listingId: {
              _id: '$listing._id',
              vendorId: '$listing.vendorId',
              vendorName: { $ifNull: ['$vendor.name', ''] },
              vendorAvatar: { $ifNull: ['$vendor.avatar', null] },
              listingType: '$listing.listingType',
              category: '$listing.category',
              description: '$listing.description',
              title: '$listing.title',
              images: '$listing.images',
              rate: '$listing.rate',
              rateType: '$listing.rateType',
              minimumHours: { $ifNull: ['$listing.minimumHours', null] },
              maximumHours: { $ifNull: ['$listing.maximumHours', null] },
            },
          },
        },
        // Remove temporary fields
        { $project: { listing: 0, vendor: 0 } },
      ]);

      return SerializeHttpResponse(
        cartItems,
        HttpStatus.OK,
        CART_SUCCESS.CART_RETRIEVED,
      );
    } catch (error) {
      console.error('Get cart error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.RETRIEVE_CART_FAILED,
      );
    }
  }

  async getCartItem(userId: string, cartId: string) {
    try {
      const cartItem = await this.cartModel
        .findOne({
          _id: new Types.ObjectId(cartId),
          userId: new Types.ObjectId(userId),
        })
        .populate(
          'listingId',
          'title description rate rateType images category listingType vendorId deliveryOptions location minimumHours maximumHours',
        );

      if (!cartItem) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.CART_ITEM_NOT_FOUND,
        );
      }

      return SerializeHttpResponse(
        cartItem,
        HttpStatus.OK,
        CART_SUCCESS.CART_ITEM_RETRIEVED,
      );
    } catch (error) {
      console.error('Get cart item error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.RETRIEVE_CART_ITEM_FAILED,
      );
    }
  }

  async getCartCount(userId: string) {
    try {
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.USER_NOT_FOUND,
        );
      }

      const count = await this.cartModel.countDocuments({
        userId: new Types.ObjectId(userId),
      });

      return SerializeHttpResponse(
        { count },
        HttpStatus.OK,
        CART_SUCCESS.CART_COUNT_RETRIEVED,
      );
    } catch (error) {
      console.error('Get cart count error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.RETRIEVE_COUNT_FAILED,
      );
    }
  }

  async updateCartItem(
    userId: string,
    cartId: string,
    updateCartDto: UpdateCartDto,
  ) {
    try {
      const cartItem = await this.cartModel.findOne({
        _id: new Types.ObjectId(cartId),
        userId: new Types.ObjectId(userId),
      });

      if (!cartItem) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.CART_ITEM_NOT_FOUND,
        );
      }

      // Update only provided fields
      if (updateCartDto.date) {
        cartItem.date = new Date(updateCartDto.date);
      }
      if (updateCartDto.time !== undefined) {
        cartItem.time = updateCartDto.time;
      }
      if (updateCartDto.duration !== undefined) {
        cartItem.duration = updateCartDto.duration;
      }
      if (updateCartDto.perHeadCounts !== undefined) {
        cartItem.perHeadCounts = updateCartDto.perHeadCounts;
      }
      if (updateCartDto.customerAddress) {
        cartItem.customerAddress = {
          ...cartItem.customerAddress,
          ...updateCartDto.customerAddress,
        };
      }
      if (updateCartDto.specialRequests !== undefined) {
        cartItem.specialRequests = updateCartDto.specialRequests;
      }
      if (updateCartDto.price !== undefined) {
        cartItem.price = updateCartDto.price;
      }

      await cartItem.save();

      // Populate listing details
      await cartItem.populate(
        'listingId',
        'title description rate rateType images category listingType vendorId minimumHours maximumHours',
      );

      return SerializeHttpResponse(
        cartItem,
        HttpStatus.OK,
        CART_SUCCESS.ITEM_UPDATED,
      );
    } catch (error) {
      console.error('Update cart item error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.UPDATE_CART_FAILED,
      );
    }
  }

  async removeFromCart(userId: string, cartId: string) {
    try {
      const cartItem = await this.cartModel.findOneAndDelete({
        _id: new Types.ObjectId(cartId),
        userId: new Types.ObjectId(userId),
      });

      if (!cartItem) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.CART_ITEM_NOT_FOUND,
        );
      }

      return SerializeHttpResponse(
        { _id: cartId },
        HttpStatus.OK,
        CART_SUCCESS.ITEM_REMOVED,
      );
    } catch (error) {
      console.error('Remove from cart error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.REMOVE_FROM_CART_FAILED,
      );
    }
  }

  async bookAll(userId: string, bookAllDto: BookAllDto) {
    try {
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CART_ERRORS.USER_NOT_FOUND,
        );
      }

      // Build query to get cart items
      const query: any = { userId: new Types.ObjectId(userId) };

      // If specific cart item IDs are provided, filter by them
      if (bookAllDto.cartItemIds && bookAllDto.cartItemIds.length > 0) {
        query._id = {
          $in: bookAllDto.cartItemIds.map((id) => new Types.ObjectId(id)),
        };
      }

      // Get cart items for the user
      const cartItems = await this.cartModel.find(query);

      if (!cartItems || cartItems.length === 0) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CART_ERRORS.CART_EMPTY,
        );
      }

      // Verify all listings still exist and are valid
      const listingIds: Types.ObjectId[] = [];
      cartItems.forEach((item) => {
        listingIds.push(item.listingId as Types.ObjectId);
      });
      const listings = await this.listingModel.find({
        _id: { $in: listingIds },
        isDeleted: false,
        isActive: true,
      });

      // if (listings.length !== cartItems.length) {
      //   return SerializeHttpResponse(
      //     null,
      //     HttpStatus.BAD_REQUEST,
      //     'Some listings in cart are no longer available',
      //   );
      // }

      // Create bookings for each cart item
      const bookingResults: Array<{
        cartId: string;
        booking: any;
      }> = [];
      const errors: Array<{
        cartId: string;
        error: string;
      }> = [];

      for (let i = 0; i < cartItems.length; i++) {
        const cartItem: any = cartItems[i];
        const cartItemId = (cartItem._id as Types.ObjectId).toString();

        try {
          // Use cart item's existing booking details
          const createBookingDto: CreateBookingDto = {
            listingId: (cartItem.listingId as Types.ObjectId).toString(),
            rateType: cartItem.rateType as any,
            date: cartItem.date.toISOString().split('T')[0],
            time: cartItem.time,
            duration: cartItem.duration,
            perHeadCounts: cartItem.perHeadCounts,
            customerAddress: cartItem.customerAddress,
            specialRequests: cartItem.specialRequests,
            price: cartItem.price,
          };

          // Create booking using BookingService
          const bookingResponse = await this.bookingService.create(
            userId,
            createBookingDto,
          );

          if (bookingResponse.status === HttpStatus.CREATED) {
            bookingResults.push({
              cartId: cartItemId,
              booking: bookingResponse.data,
            });

            // Remove cart item after successful booking
            await this.cartModel.findByIdAndDelete(cartItem._id);
          } else {
            errors.push({
              cartId: cartItemId,
              error: bookingResponse.message,
            });
          }
        } catch (error) {
          errors.push({
            cartId: cartItemId,
            error: (error as Error).message || 'Failed to create booking',
          });
        }
      }

      const totalItems = cartItems.length;

      return SerializeHttpResponse(
        {
          successful: bookingResults,
          failed: errors,
          total: totalItems,
          successfulCount: bookingResults.length,
          failedCount: errors.length,
        },
        bookingResults.length > 0 ? HttpStatus.OK : HttpStatus.BAD_REQUEST,
        bookingResults.length === totalItems
          ? CART_SUCCESS.ALL_ITEMS_BOOKED
          : `Successfully booked ${bookingResults.length} out of ${totalItems} items`,
      );
    } catch (error) {
      console.error('Book all error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CART_ERRORS.BOOK_ALL_FAILED,
      );
    }
  }
}
