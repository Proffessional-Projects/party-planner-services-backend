import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { Booking, BookingDocument } from '../booking/schemas/booking.schema';
import { User, UserDocument } from '../user/user.schema';
import {
  Listing,
  ListingDocument,
} from '../listing-management/schemas/listing.schema';
import { ANALYTICS_ERRORS } from './constants/errors';
import { ANALYTICS_SUCCESS } from './constants/success';
import {
  CustomerAnalyticsResponse,
  VendorAnalyticsResponse,
} from './types/analytics-response.type';
import { BOOKING_STATUS } from '../booking/constants/enums';
import { PAYMENT_STATUS } from '../booking/constants/enums';
import { USER_ROLES } from 'src/constants/user.constant';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Listing.name)
    private readonly listingModel: Model<ListingDocument>,
  ) {}

  async getCustomerAnalytics(customerId: string): Promise<{
    status: number;
    data: CustomerAnalyticsResponse | null;
    message: string;
  }> {
    try {
      const user = await this.userModel.findById(customerId);

      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          ANALYTICS_ERRORS.USER_NOT_FOUND,
        );
      }

      const customerObjectId = new Types.ObjectId(customerId);

      // Get all bookings for the customer
      const allBookings = await this.bookingModel
        .find({ customerId: customerObjectId })
        .lean();

      // Calculate total events
      const totalEvents = allBookings.length;

      // Calculate average bookings per month
      let averageBookings = 0;
      if (totalEvents > 0) {
        // Group bookings by month-year
        const bookingsByMonth = new Map<string, number>();

        allBookings.forEach((booking) => {
          const date = new Date(booking.createdAt);
          const monthYear = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          bookingsByMonth.set(
            monthYear,
            (bookingsByMonth.get(monthYear) || 0) + 1,
          );
        });

        // Calculate average bookings across all months
        const totalMonths = bookingsByMonth.size;
        averageBookings =
          totalMonths > 0 ? Number((totalEvents / totalMonths).toFixed(2)) : 0;
      }

      // Calculate total spent (sum of prices where paymentStatus = PAID)
      const totalSpent = allBookings
        .filter((booking) => booking.paymentStatus === PAYMENT_STATUS.PAID)
        .reduce((sum, booking) => sum + booking.price, 0);

      // Get favourite services count from user
      const favouriteServicesCount = user.favorites?.length || 0;

      // Calculate completed events (count where status = COMPLETED)
      const completedEvents = allBookings.filter(
        (booking) =>
          booking.status === BOOKING_STATUS.COMPLETED ||
          booking.status === BOOKING_STATUS.DELIVERED,
      ).length;

      // Get new bookings (latest bookings, limit to 10)
      const newBookings = await this.bookingModel
        .find({ customerId: customerObjectId })
        .populate('listingId', 'title category listingType')
        .populate('vendorId', 'name businessName')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();

      const formattedNewBookings = newBookings.map((booking) => {
        const listingId =
          booking.listingId && typeof booking.listingId === 'object'
            ? {
                _id:
                  (booking.listingId as any)._id instanceof Types.ObjectId
                    ? (booking.listingId as any)._id.toString()
                    : String((booking.listingId as any)._id),
                title: (booking.listingId as any).title || '',
                category: (booking.listingId as any).category || [],
                listingType: (booking.listingId as any).listingType || '',
              }
            : {
                _id: '',
                title: '',
                category: [],
                listingType: '',
              };

        const vendorId =
          booking.vendorId && typeof booking.vendorId === 'object'
            ? {
                _id:
                  (booking.vendorId as any)._id instanceof Types.ObjectId
                    ? (booking.vendorId as any)._id.toString()
                    : String((booking.vendorId as any)._id),
                name: (booking.vendorId as any).name || '',
                businessName: (booking.vendorId as any).businessName,
              }
            : {
                _id: '',
                name: '',
                businessName: undefined,
              };

        return {
          _id: (booking._id as Types.ObjectId).toString(),
          listingTitle: booking.listingTitle,
          date: booking.date,
          time: booking.time,
          price: booking.price,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
          createdAt: booking.createdAt,
          listingId,
          vendorId,
        };
      });

      const analytics: CustomerAnalyticsResponse = {
        averageBookings,
        totalEvents,
        keyMetrics: {
          totalSpent,
          favouriteServicesCount,
          completedEvents,
        },
        newBookings: formattedNewBookings,
      };

      return SerializeHttpResponse(
        analytics,
        HttpStatus.OK,
        ANALYTICS_SUCCESS.ANALYTICS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error retrieving analytics:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ANALYTICS_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async getVendorAnalytics(vendorId: string): Promise<{
    status: number;
    data: VendorAnalyticsResponse | null;
    message: string;
  }> {
    try {
      const user = await this.userModel.findById(vendorId);

      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          ANALYTICS_ERRORS.USER_NOT_FOUND,
        );
      }

      const vendorObjectId = new Types.ObjectId(vendorId);

      // Get all bookings for the vendor
      const allBookings = await this.bookingModel
        .find({ vendorId: vendorObjectId })
        .lean();

      // Calculate total customers (unique customerIds)
      const uniqueCustomerIds = new Set<string>();
      allBookings.forEach((booking) => {
        const customerIdStr =
          booking.customerId instanceof Types.ObjectId
            ? booking.customerId.toString()
            : String(booking.customerId);
        uniqueCustomerIds.add(customerIdStr);
      });
      const totalCustomers = uniqueCustomerIds.size;

      // Calculate repeat customers (customers with more than 1 booking)
      const customerBookingCounts: Record<string, number> = {};
      allBookings.forEach((booking) => {
        const customerIdStr =
          booking.customerId instanceof Types.ObjectId
            ? booking.customerId.toString()
            : String(booking.customerId);
        customerBookingCounts[customerIdStr] =
          (customerBookingCounts[customerIdStr] || 0) + 1;
      });
      const repeatCustomers = Object.values(customerBookingCounts).filter(
        (count) => count > 1,
      ).length;

      // Calculate total revenue (sum of prices where paymentStatus = PAID)
      const totalRevenue = allBookings
        .filter((booking) => booking.paymentStatus === PAYMENT_STATUS.PAID)
        .reduce((sum, booking) => sum + booking.price, 0);

      // Calculate average CLV (Customer Lifetime Value)
      // CLV = Total revenue / Total unique customers
      const averageCLV =
        totalCustomers > 0
          ? Number((totalRevenue / totalCustomers).toFixed(2))
          : 0;

      // Calculate monthly bookings (current month)
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      startOfMonth.setHours(0, 0, 0, 0);
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endOfMonth.setHours(23, 59, 59, 999);

      const monthlyBookings = allBookings.filter((booking) => {
        const bookingDate = new Date(booking.createdAt);
        return bookingDate >= startOfMonth && bookingDate <= endOfMonth;
      }).length;

      // Calculate average rating from vendor's listings
      const vendorListings = await this.listingModel
        .find({ vendorId: vendorObjectId })
        .select('averageRating totalReviews')
        .lean();

      let averageRating = 0;
      if (vendorListings.length > 0) {
        const listingsWithRatings = vendorListings.filter(
          (listing) => listing.averageRating > 0,
        );
        if (listingsWithRatings.length > 0) {
          const totalRating = listingsWithRatings.reduce(
            (sum, listing) => sum + listing.averageRating,
            0,
          );
          averageRating = Number(
            (totalRating / listingsWithRatings.length).toFixed(2),
          );
        }
      }

      // Calculate repeat rate (repeat customers / total customers * 100)
      const repeatRate =
        totalCustomers > 0
          ? Number(((repeatCustomers / totalCustomers) * 100).toFixed(2))
          : 0;

      // Get new bookings (latest bookings, limit to 10)
      const newBookings = await this.bookingModel
        .find({ vendorId: vendorObjectId })
        .populate('customerId', 'name email')
        .populate('listingId', 'title category listingType')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();

      const formattedNewBookings = newBookings.map((booking) => {
        const customerId =
          booking.customerId && typeof booking.customerId === 'object'
            ? {
                _id:
                  (booking.customerId as any)._id instanceof Types.ObjectId
                    ? (booking.customerId as any)._id.toString()
                    : String((booking.customerId as any)._id),
                name: (booking.customerId as any).name || '',
                email: (booking.customerId as any).email || '',
              }
            : {
                _id: '',
                name: '',
                email: '',
              };

        const listingId =
          booking.listingId && typeof booking.listingId === 'object'
            ? {
                _id:
                  (booking.listingId as any)._id instanceof Types.ObjectId
                    ? (booking.listingId as any)._id.toString()
                    : String((booking.listingId as any)._id),
                title: (booking.listingId as any).title || '',
                category: (booking.listingId as any).category || [],
                listingType: (booking.listingId as any).listingType || '',
              }
            : {
                _id: '',
                title: '',
                category: [],
                listingType: '',
              };

        return {
          _id: (booking._id as Types.ObjectId).toString(),
          listingTitle: booking.listingTitle,
          date: booking.date,
          time: booking.time,
          price: booking.price,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
          createdAt: booking.createdAt,
          customerId,
          listingId,
        };
      });

      const analytics: VendorAnalyticsResponse = {
        totalCustomers,
        repeatCustomers,
        averageCLV,
        keyMetrics: {
          totalRevenue,
          monthlyBookings,
          averageRating,
          repeatRate,
        },
        newBookings: formattedNewBookings,
      };

      return SerializeHttpResponse(
        analytics,
        HttpStatus.OK,
        ANALYTICS_SUCCESS.ANALYTICS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error retrieving vendor analytics:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ANALYTICS_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async getAnalytics(userId: string): Promise<{
    status: number;
    data: CustomerAnalyticsResponse | VendorAnalyticsResponse | null;
    message: string;
  }> {
    try {
      const user = await this.userModel.findById(userId);

      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          ANALYTICS_ERRORS.USER_NOT_FOUND,
        );
      }

      if (user.role === USER_ROLES.VENDOR) {
        return this.getVendorAnalytics(userId);
      } else if (user.role === USER_ROLES.CUSTOMER) {
        return this.getCustomerAnalytics(userId);
      } else {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          ANALYTICS_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }
    } catch (error) {
      console.error('Error retrieving analytics:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ANALYTICS_ERRORS.RETRIEVE_FAILED,
      );
    }
  }
}
