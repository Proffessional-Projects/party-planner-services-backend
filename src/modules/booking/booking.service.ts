import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { Booking, BookingDocument } from './schemas/booking.schema';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { GetBookingsDto } from './dto/get-bookings.dto';
import { GetMonthBookingsDto } from './dto/get-month-bookings.dto';
import { CreateBookingCheckoutDto } from './dto/create-booking-checkout.dto';
import { BOOKING_ERRORS } from './constants/errors';
import { BOOKING_SUCCESS } from './constants/success';
import {
  BOOKING_SORT,
  BOOKING_STATUS,
  PAYMENT_STATUS,
} from './constants/enums';
import { USER_ROLES } from 'src/constants/user.constant';
import { User, UserDocument, Availability } from '../user/user.schema';
import {
  Listing,
  ListingDocument,
} from '../listing-management/schemas/listing.schema';
import {
  StripeConnectedAccount,
  StripeConnectedAccountDocument,
} from '../stripe/schemas/stripe-connected-account.schema';
import { CONFIG } from 'src/constants/config.constant';
import { StripeService } from '../stripe/services/stripe.service';
import Stripe from 'stripe';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from 'src/constants/notification';

@Injectable()
export class BookingService {
  private stripe: Stripe;

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Listing.name)
    private readonly listingModel: Model<ListingDocument>,
    @InjectModel(StripeConnectedAccount.name)
    private readonly stripeConnectedAccountModel: Model<StripeConnectedAccountDocument>,
    private readonly stripeService: StripeService,
    private readonly configService: ConfigService,
    private readonly notificationsService: NotificationsService,
  ) {
    const stripeSecretKey = this.configService.get<string>(
      CONFIG.STRIPE_SECRET_KEY,
    );
    if (stripeSecretKey) {
      this.stripe = new Stripe(stripeSecretKey, {
        apiVersion: '2024-06-20' as Stripe.LatestApiVersion,
      });
    }
  }

  /**
   * Checks if vendor is available for the given date and time
   * @param vendor - The vendor user object
   * @param bookingDate - The booking date
   * @param bookingTime - Optional booking time (HH:mm format)
   * @returns true if vendor is available, false otherwise
   */
  private isVendorAvailable(
    vendor: any,
    bookingDate: Date,
    bookingTime?: string,
  ): boolean {
    // Check if vendor has isAvailable flag set to false
    if (vendor.isAvailable === false) {
      return false;
    }

    // If vendor has no availability set, consider them unavailable
    if (!vendor.availability) {
      return false;
    }

    // Get the day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
    const dayOfWeek = bookingDate.getDay();
    // Convert to our day name format (monday, tuesday, etc.)
    let dayName: keyof Availability;
    switch (dayOfWeek) {
      case 0:
        dayName = 'sunday';
        break;
      case 1:
        dayName = 'monday';
        break;
      case 2:
        dayName = 'tuesday';
        break;
      case 3:
        dayName = 'wednesday';
        break;
      case 4:
        dayName = 'thursday';
        break;
      case 5:
        dayName = 'friday';
        break;
      case 6:
        dayName = 'saturday';
        break;
      default:
        return false;
    }

    // Get availability for the specific day
    const dayAvailability = vendor.availability?.[dayName];

    // Check if day availability exists and has time slots
    if (
      !dayAvailability ||
      !dayAvailability.timeSlots ||
      !Array.isArray(dayAvailability.timeSlots) ||
      dayAvailability.timeSlots.length === 0
    ) {
      return false;
    }

    // If no time is specified, check if there are any time slots for that day
    // (already verified above that timeSlots.length > 0, so return true)
    if (!bookingTime) {
      return true;
    }

    // Parse booking time (HH:mm format)
    const timeParts = bookingTime.split(':');
    if (timeParts.length !== 2) {
      return false; // Invalid time format
    }

    const bookingHour = parseInt(timeParts[0], 10);
    const bookingMinute = parseInt(timeParts[1], 10);

    // Validate parsed time
    if (
      isNaN(bookingHour) ||
      isNaN(bookingMinute) ||
      bookingHour < 0 ||
      bookingHour > 23 ||
      bookingMinute < 0 ||
      bookingMinute > 59
    ) {
      return false; // Invalid time values
    }

    const bookingTimeMinutes = bookingHour * 60 + bookingMinute;

    // Check if booking time falls within any time slot
    return dayAvailability.timeSlots.some((slot) => {
      if (!slot.startTime || !slot.endTime) {
        return false; // Invalid slot
      }

      const startParts = slot.startTime.split(':');
      const endParts = slot.endTime.split(':');

      if (startParts.length !== 2 || endParts.length !== 2) {
        return false; // Invalid time format in slot
      }

      const startHour = parseInt(startParts[0], 10);
      const startMinute = parseInt(startParts[1], 10);
      const endHour = parseInt(endParts[0], 10);
      const endMinute = parseInt(endParts[1], 10);

      // Validate parsed slot times
      if (
        isNaN(startHour) ||
        isNaN(startMinute) ||
        isNaN(endHour) ||
        isNaN(endMinute) ||
        startHour < 0 ||
        startHour > 23 ||
        startMinute < 0 ||
        startMinute > 59 ||
        endHour < 0 ||
        endHour > 23 ||
        endMinute < 0 ||
        endMinute > 59
      ) {
        return false; // Invalid time values in slot
      }

      const startTimeMinutes = startHour * 60 + startMinute;
      const endTimeMinutes = endHour * 60 + endMinute;

      // Validate that end time is after start time
      if (endTimeMinutes <= startTimeMinutes) {
        return false; // Invalid slot (end time must be after start time)
      }

      // Check if booking time is within the slot (inclusive of start, exclusive of end)
      return (
        bookingTimeMinutes >= startTimeMinutes &&
        bookingTimeMinutes < endTimeMinutes
      );
    });
  }

  async create(customerId: string, createBookingDto: CreateBookingDto) {
    try {
      const listing = await this.listingModel.findById(
        createBookingDto.listingId,
      );

      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.INVALID_LISTING,
        );
      }

      // Validate rateType matches listing's rateType
      if (createBookingDto.rateType !== listing.rateType) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Rate type does not match the listing rate type',
        );
      }

      // Validate that all required listing fields are present
      if (
        !listing.title ||
        !listing.description ||
        !listing.deliveryOptions ||
        !listing.category ||
        !listing.location ||
        !listing.location.address
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Listing is missing required fields',
        );
      }

      // Check vendor availability
      const vendor = await this.userModel.findById(listing.vendorId);
      if (!vendor) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'Vendor not found',
        );
      }

      const bookingDate = new Date(createBookingDto.date);
      const bookingTime = createBookingDto.time;
      const isAvailable = this.isVendorAvailable(
        vendor,
        bookingDate,
        bookingTime,
      );

      if (!isAvailable) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          BOOKING_ERRORS.VENDOR_NOT_AVAILABLE,
        );
      }

      const booking = new this.bookingModel({
        customerId: new Types.ObjectId(customerId),
        vendorId: listing.vendorId,
        listingId: new Types.ObjectId(createBookingDto.listingId),
        date: new Date(createBookingDto.date),
        time: createBookingDto.time,
        duration: createBookingDto.duration,
        perHeadCounts: createBookingDto.perHeadCounts,
        customerAddress: createBookingDto.customerAddress,
        specialRequests: createBookingDto.specialRequests,
        price: createBookingDto.price,
        paymentStatus: PAYMENT_STATUS.PENDING,
        status: createBookingDto.status || BOOKING_STATUS.NEW_REQUESTS,
        listingTitle: listing.title || '',
        listingDescription: listing.description || '',
        listingDeliveryOptions: listing.deliveryOptions || '',
        listingCategory: listing.category || [],
        listingLocation: listing.location || {
          latitude: 0,
          longitude: 0,
          address: '',
        },
        listingRateType: listing.rateType || '',
      });

      const savedBooking = await booking.save();
      await savedBooking.populate('customerId', 'name email phone');
      await savedBooking.populate('vendorId', 'name email businessName');
      await savedBooking.populate('listingId', 'title category listingType');

      // Send notification to vendor about new booking
      try {
        let vendorId: string;
        if (savedBooking.vendorId instanceof Types.ObjectId) {
          vendorId = savedBooking.vendorId.toString();
        } else if ((savedBooking.vendorId as any)?._id) {
          vendorId =
            (savedBooking.vendorId as any)._id instanceof Types.ObjectId
              ? (savedBooking.vendorId as any)._id.toString()
              : String((savedBooking.vendorId as any)._id);
        } else {
          vendorId = String(savedBooking.vendorId);
        }
        await this.notificationsService.sendToUser(vendorId, {
          type: NotificationType.BOOKING_CREATED,
          title: 'New Booking Request',
          message: `You have received a new booking request for "${listing.title}"`,
          data: {
            bookingId:
              savedBooking._id instanceof Types.ObjectId
                ? savedBooking._id.toString()
                : String(savedBooking._id),
            listingId:
              listing._id instanceof Types.ObjectId
                ? listing._id.toString()
                : String(listing._id),
            listingTitle: listing.title,
            customerName: (savedBooking.customerId as any)?.name || 'Customer',
            date: createBookingDto.date,
            time: createBookingDto.time,
            price: createBookingDto.price,
            paymentStatus: savedBooking.paymentStatus,
          },
        });
      } catch (error) {
        console.error('Failed to send notification to vendor:', error);
        // Don't fail the booking creation if notification fails
      }

      // Send notification to all admins about new booking
      try {
        await this.notificationsService.sendToAllAdmins({
          type: NotificationType.ADMIN_NEW_BOOKING_CREATED,
          title: 'New Booking Created',
          message: `New booking created for "${listing.title}" by ${(savedBooking.customerId as any)?.name || 'Customer'}`,
          data: {
            bookingId:
              savedBooking._id instanceof Types.ObjectId
                ? savedBooking._id.toString()
                : String(savedBooking._id),
            listingId:
              listing._id instanceof Types.ObjectId
                ? listing._id.toString()
                : String(listing._id),
            listingTitle: listing.title,
            customerName: (savedBooking.customerId as any)?.name || 'Customer',
            customerId:
              savedBooking.customerId instanceof Types.ObjectId
                ? savedBooking.customerId.toString()
                : (savedBooking.customerId as any)?._id
                  ? (savedBooking.customerId as any)._id.toString()
                  : String(savedBooking.customerId),
            vendorName:
              (savedBooking.vendorId as any)?.name ||
              (savedBooking.vendorId as any)?.businessName ||
              'Vendor',
            date: createBookingDto.date,
            time: createBookingDto.time,
            price: createBookingDto.price,
            paymentStatus: savedBooking.paymentStatus,
          },
        });
      } catch (error) {
        console.error('Failed to send notification to admins:', error);
        // Don't fail the booking creation if notification fails
      }

      return SerializeHttpResponse(
        savedBooking,
        HttpStatus.CREATED,
        BOOKING_SUCCESS.BOOKING_CREATED,
      );
    } catch (error) {
      console.log(error.message);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.CREATE_FAILED,
      );
    }
  }

  async findOne(id: string) {
    try {
      const booking = await this.bookingModel
        .findById(id)
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName pinLocation phone')
        .populate('listingId', 'title category listingType rate')
        .lean();

      if (!booking) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.NOT_FOUND,
        );
      }

      return SerializeHttpResponse(
        booking,
        HttpStatus.OK,
        BOOKING_SUCCESS.BOOKING_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async findBookings(userId: string, getBookingsDto: GetBookingsDto) {
    try {
      const {
        page = 1,
        limit = 10,
        vendorId,
        customerId,
        date,
        sort,
        status,
        search,
        excludeNewRequests,
      } = getBookingsDto;
      const skip = (page - 1) * limit;

      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.RETRIEVE_FAILED,
        );
      }

      const filter: Record<string, unknown> = {};

      if (user.role === USER_ROLES.CUSTOMER) {
        filter.customerId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.VENDOR) {
        filter.vendorId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.ADMIN) {
        if (vendorId) {
          filter.vendorId = new Types.ObjectId(vendorId);
        }
        if (customerId) {
          filter.customerId = new Types.ObjectId(customerId);
        }
      }

      if (date) {
        const filterDate = new Date(date);
        const startOfDay = new Date(filterDate);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(filterDate);
        endOfDay.setHours(23, 59, 59, 999);
        filter.date = {
          $gte: startOfDay,
          $lte: endOfDay,
        };
      }
      if (status) {
        filter.status = status;
      }
      // Handle status filter and excludeNewRequests
      if (excludeNewRequests) {
        filter.status = { $ne: BOOKING_STATUS.NEW_REQUESTS };
      }

      if (search && search.trim().length > 0) {
        const searchRegex = new RegExp(search.trim(), 'i');
        filter.$or = [
          { listingTitle: searchRegex },
          { listingDescription: searchRegex },
        ];
      }

      let sortOption: Record<string, 1 | -1> = { createdAt: -1 };

      if (sort) {
        switch (sort) {
          case BOOKING_SORT.MOST_URGENT:
            // When a status filter is provided, keep it (already set above)
            // Otherwise exclude terminal statuses for urgent sorting
            if (!status) {
              filter.status = {
                $nin: [
                  BOOKING_STATUS.CANCELLED,
                  BOOKING_STATUS.COMPLETED,
                  BOOKING_STATUS.DELIVERED,
                  BOOKING_STATUS.REFUNDED,
                ],
              };
            }
            sortOption = { date: 1, time: 1 };
            break;
          case BOOKING_SORT.NEWEST:
            sortOption = { createdAt: -1 };
            break;
          case BOOKING_SORT.OLDEST:
            sortOption = { createdAt: 1 };
            break;
          case BOOKING_SORT.HIGHEST_PRICE:
            sortOption = { price: -1 };
            break;
          case BOOKING_SORT.LOWEST_PRICE:
            sortOption = { price: 1 };
            break;
          case BOOKING_SORT.STATUS_PRIORITY:
            sortOption = { isPaid: 1, date: 1, time: 1 };
            break;
          default:
            sortOption = { createdAt: -1 };
        }
      }

      const bookings = await this.bookingModel
        .find(filter)
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName')
        .populate('listingId', 'title category listingType rate')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean();

      const totalCount = await this.bookingModel.countDocuments(filter);
      const totalPages = Math.ceil(totalCount / limit);

      // Create base filter for counts (without date and status filters to show overall counts)
      const baseFilterForCounts: Record<string, unknown> = {};
      if (user.role === USER_ROLES.CUSTOMER) {
        baseFilterForCounts.customerId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.VENDOR) {
        baseFilterForCounts.vendorId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.ADMIN) {
        if (vendorId) {
          baseFilterForCounts.vendorId = new Types.ObjectId(vendorId);
        }
        if (customerId) {
          baseFilterForCounts.customerId = new Types.ObjectId(customerId);
        }
      }

      // Note: We exclude status and date filters from counts to show overall statistics
      // Search filter is also excluded to show overall counts

      // Calculate active bookings count (not cancelled or completed)
      const activeBookingsFilter = {
        ...baseFilterForCounts,
        status: {
          $nin: [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.COMPLETED],
        },
      };
      const activeBookingsCount =
        await this.bookingModel.countDocuments(activeBookingsFilter);

      // Calculate urgent bookings count (upcoming within 48 hours)
      const now = new Date();
      const urgentDateThreshold = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const urgentBookingsFilter = {
        ...baseFilterForCounts,
        status: {
          $nin: [
            BOOKING_STATUS.NEW_REQUESTS,
            BOOKING_STATUS.CANCELLED,
            BOOKING_STATUS.COMPLETED,
          ],
        },
        date: {
          $gte: now,
          $lte: urgentDateThreshold,
        },
      };
      const urgentBookingsCount =
        await this.bookingModel.countDocuments(urgentBookingsFilter);

      return SerializeHttpResponse(
        {
          bookings,
          counts: {
            totalBookings: totalCount,
            activeBookings: activeBookingsCount,
            urgentBookings: urgentBookingsCount,
          },
          pagination: {
            currentPage: page,
            totalPages,
            totalItems: totalCount,
            itemsPerPage: limit,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          },
        },
        HttpStatus.OK,
        BOOKING_SUCCESS.BOOKINGS_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async findMonthWiseBookings(
    userId: string,
    getMonthBookingsDto: GetMonthBookingsDto,
  ) {
    try {
      const { month, year } = getMonthBookingsDto;

      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.RETRIEVE_FAILED,
        );
      }

      const filter: Record<string, unknown> = {};

      if (user.role === USER_ROLES.CUSTOMER) {
        filter.customerId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.VENDOR) {
        filter.vendorId = new Types.ObjectId(userId);
      }

      const startOfMonth = new Date(year, month - 1, 1);
      startOfMonth.setHours(0, 0, 0, 0);

      const firstDayOfNextMonth = new Date(year, month, 1);
      const endOfMonth = new Date(firstDayOfNextMonth.getTime() - 1);
      endOfMonth.setHours(23, 59, 59, 999);

      filter.date = {
        $gte: startOfMonth,
        $lte: endOfMonth,
      };

      const bookingsByDate = await this.bookingModel.aggregate([
        { $match: filter },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$date' },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        {
          $project: {
            _id: 0,
            date: '$_id',
            count: 1,
          },
        },
      ]);

      const dateCountMap: Record<string, number> = {};
      bookingsByDate.forEach((item) => {
        dateCountMap[item.date] = item.count;
      });

      const lastDayOfMonth = new Date(firstDayOfNextMonth.getTime() - 1);
      const totalDays = lastDayOfMonth.getDate();
      const dateCounts: Array<{ date: string; count: number }> = [];

      for (let day = 1; day <= totalDays; day++) {
        const currentDate = new Date(year, month - 1, day);
        const yearStr = currentDate.getFullYear();
        const monthStr = String(currentDate.getMonth() + 1).padStart(2, '0');
        const dayStr = String(currentDate.getDate()).padStart(2, '0');
        const dateString = `${yearStr}-${monthStr}-${dayStr}`;
        dateCounts.push({
          date: dateString,
          count: dateCountMap[dateString] || 0,
        });
      }

      const totalBookings = bookingsByDate.reduce(
        (sum, item) => sum + item.count,
        0,
      );

      return SerializeHttpResponse(
        {
          dateCounts,
          month,
          year,
          totalBookings,
        },
        HttpStatus.OK,
        BOOKING_SUCCESS.BOOKINGS_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async update(
    id: string,
    customerId: string,
    updateBookingDto: UpdateBookingDto,
  ) {
    try {
      const booking = await this.bookingModel.findById(id);

      if (!booking) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.NOT_FOUND,
        );
      }

      // if (booking.customerId.toString() !== customerId) {
      //   return SerializeHttpResponse(
      //     null,
      //     HttpStatus.FORBIDDEN,
      //     BOOKING_ERRORS.UNAUTHORIZED_ACCESS,
      //   );
      // }

      const updateData: Record<string, unknown> = { ...updateBookingDto };

      if (updateBookingDto.date) {
        updateData.date = new Date(updateBookingDto.date);
      }

      // Check if status is being changed to CONFIRMED
      const isStatusChangedToConfirmed =
        updateBookingDto.status === BOOKING_STATUS.CONFIRMED &&
        booking.status !== BOOKING_STATUS.CONFIRMED;

      // Check if status is being changed to COMPLETED
      const isStatusChangedToCompleted =
        updateBookingDto.status === BOOKING_STATUS.COMPLETED &&
        booking.status !== BOOKING_STATUS.COMPLETED;

      const updatedBooking = await this.bookingModel
        .findByIdAndUpdate(
          id,
          { $set: updateData },
          { new: true, runValidators: true },
        )
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName')
        .populate('listingId', 'title category listingType rate')
        .lean();

      // Send notification to customer when vendor confirms booking
      if (isStatusChangedToConfirmed && updatedBooking) {
        try {
          let customerId: string | undefined;
          if (updatedBooking.customerId instanceof Types.ObjectId) {
            customerId = updatedBooking.customerId.toString();
          } else if ((updatedBooking.customerId as any)?._id) {
            customerId =
              (updatedBooking.customerId as any)._id instanceof Types.ObjectId
                ? (updatedBooking.customerId as any)._id.toString()
                : String((updatedBooking.customerId as any)._id);
          } else if (updatedBooking.customerId) {
            customerId = String(updatedBooking.customerId);
          }
          if (customerId) {
            await this.notificationsService.sendToUser(customerId, {
              type: NotificationType.BOOKING_CONFIRMED,
              title: 'Booking Confirmed',
              message: `Your booking for "${(updatedBooking.listingId as any)?.title || 'listing'}" has been confirmed by the vendor`,
              data: {
                bookingId: id,
                listingId:
                  (updatedBooking.listingId as any)?._id instanceof
                  Types.ObjectId
                    ? (updatedBooking.listingId as any)._id.toString()
                    : (updatedBooking.listingId as any)?._id?.toString() ||
                      String((updatedBooking.listingId as any)?._id),
                listingTitle: (updatedBooking.listingId as any)?.title,
                vendorName:
                  (updatedBooking.vendorId as any)?.businessName ||
                  (updatedBooking.vendorId as any)?.name ||
                  'Vendor',
                date: updatedBooking.date,
                time: updatedBooking.time,
                price: updatedBooking.price,
                paymentStatus: updatedBooking.paymentStatus,
              },
            });
          }
        } catch (error) {
          console.error(
            'Failed to send confirmation notification to customer:',
            error,
          );
          // Don't fail the update if notification fails
        }
      }

      // Send notification to customer when vendor marks booking as completed
      // This notifies them about the 2-day dispute window
      if (isStatusChangedToCompleted && updatedBooking) {
        try {
          let customerId: string | undefined;
          if (updatedBooking.customerId instanceof Types.ObjectId) {
            customerId = updatedBooking.customerId.toString();
          } else if ((updatedBooking.customerId as any)?._id) {
            customerId =
              (updatedBooking.customerId as any)._id instanceof Types.ObjectId
                ? (updatedBooking.customerId as any)._id.toString()
                : String((updatedBooking.customerId as any)._id);
          } else if (updatedBooking.customerId) {
            customerId = String(updatedBooking.customerId);
          }
          if (customerId) {
            await this.notificationsService.sendToUser(customerId, {
              type: NotificationType.BOOKING_COMPLETED,
              title: 'Booking Completed',
              message: `Your booking for "${(updatedBooking.listingId as any)?.title || 'listing'}" has been marked as completed. You have 2 days to open a dispute if needed.`,
              data: {
                bookingId: id,
                listingId:
                  (updatedBooking.listingId as any)?._id instanceof
                  Types.ObjectId
                    ? (updatedBooking.listingId as any)._id.toString()
                    : (updatedBooking.listingId as any)?._id?.toString() ||
                      String((updatedBooking.listingId as any)?._id),
                listingTitle: (updatedBooking.listingId as any)?.title,
                vendorName:
                  (updatedBooking.vendorId as any)?.businessName ||
                  (updatedBooking.vendorId as any)?.name ||
                  'Vendor',
                date: updatedBooking.date,
                time: updatedBooking.time,
                price: updatedBooking.price,
                paymentStatus: updatedBooking.paymentStatus,
                disputeWindowDays: 2,
                canOpenDispute: true,
              },
            });
          }
        } catch (error) {
          console.error(
            'Failed to send completion notification to customer:',
            error,
          );
          // Don't fail the update if notification fails
        }
      }

      return SerializeHttpResponse(
        updatedBooking,
        HttpStatus.OK,
        BOOKING_SUCCESS.BOOKING_UPDATED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.UPDATE_FAILED,
      );
    }
  }

  async remove(id: string, customerId: string) {
    try {
      const booking = await this.bookingModel.findById(id);

      if (!booking) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.NOT_FOUND,
        );
      }

      if (booking.customerId.toString() !== customerId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          BOOKING_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }

      await this.bookingModel.findByIdAndDelete(id);

      return SerializeHttpResponse(
        null,
        HttpStatus.OK,
        BOOKING_SUCCESS.BOOKING_DELETED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        BOOKING_ERRORS.DELETE_FAILED,
      );
    }
  }

  async createCheckoutSession(
    customerId: string,
    createCheckoutDto: CreateBookingCheckoutDto,
  ) {
    try {
      const booking = await this.bookingModel.findById(
        createCheckoutDto.bookingId,
      );

      if (!booking) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          BOOKING_ERRORS.NOT_FOUND,
        );
      }

      if (booking.customerId.toString() !== customerId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          BOOKING_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }

      if (booking.paymentStatus === PAYMENT_STATUS.PAID) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Booking is already paid',
        );
      }

      const user = await this.userModel.findById(customerId).select('email');
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'User not found',
        );
      }

      // Get vendor's Stripe connected account
      const vendor = await this.userModel
        .findById(booking.vendorId)
        .select('stripeConnectedAccountId name businessName');

      if (!vendor) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'Vendor not found',
        );
      }

      if (!vendor.stripeConnectedAccountId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Vendor has not set up payment receiving. Please contact the vendor.',
        );
      }

      // Get the vendor's Stripe connected account details
      const connectedAccount = await this.stripeConnectedAccountModel.findById(
        vendor.stripeConnectedAccountId,
      );

      if (!connectedAccount) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Vendor payment account not found. Please contact the vendor.',
        );
      }

      // Check if the connected account is active and can receive transfers
      if (!connectedAccount.transfersActive) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Vendor payment account is not active. Please contact the vendor to complete their account setup.',
        );
      }

      // Calculate platform fee (10%) and vendor amount (90%)
      const totalAmount = Math.round(booking.price * 100); // Convert to cents
      const platformFeeAmount =
        Math.round(totalAmount * 0.1) + 30 + Math.round(totalAmount * 0.029); // 10% to platform + $0.30 processing fee (stripe) + 0.290% processing fee (stripe)

      const frontendUrl = this.configService.get<string>(CONFIG.FRONTEND_URL);

      if (!frontendUrl) {
        return SerializeHttpResponse(
          null,
          HttpStatus.INTERNAL_SERVER_ERROR,
          'Frontend URL is not configured. Please set FRONTEND_URL in environment variables.',
        );
      }

      const successUrl = `${frontendUrl}/dashboard/my-events?payment_success=true`;
      const cancelUrl = `${frontendUrl}/dashboard/my-events?payment_success=false`;

      // Create checkout session with Stripe Connect payment split
      const session = await this.stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: booking.listingTitle,
                description: booking.listingDescription,
              },
              unit_amount: totalAmount,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: successUrl,
        cancel_url: cancelUrl,
        customer_email: user.email,
        payment_intent_data: {
          application_fee_amount: platformFeeAmount, // 10% platform fee
          transfer_data: {
            destination: connectedAccount.accountId, // Vendor's connected account
          },
        },
        metadata: {
          bookingId: (booking._id as Types.ObjectId).toString(),
          customerId: customerId,
          vendorId: booking.vendorId.toString(),
          platformFee: platformFeeAmount.toString(),
          vendorAmount: (totalAmount - platformFeeAmount).toString(),
        },
      });

      return SerializeHttpResponse(
        { url: session.url, sessionId: session.id },
        HttpStatus.CREATED,
        'Checkout session created successfully',
      );
    } catch (error) {
      console.error('createCheckoutSession error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'Failed to create checkout session',
      );
    }
  }
}
