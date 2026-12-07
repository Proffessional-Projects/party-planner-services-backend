import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { Dispute, DisputeDocument } from './schemas/dispute.schema';
import { CreateDisputeDto } from './dto/create-dispute.dto';
import {
  UpdateDisputeDto,
  ResolveDisputeDto,
  RefundDisputeDto,
} from './dto/update-dispute.dto';
import { GetDisputesDto } from './dto/get-disputes.dto';
import { DISPUTE_ERRORS } from './constants/errors';
import { DISPUTE_SUCCESS } from './constants/success';
import {
  DISPUTE_STATUS,
  DISPUTE_SORT,
  DISPUTE_WINDOW_MS,
  DISPUTE_WINDOW_DAYS,
} from './constants/enums';
import { USER_ROLES } from 'src/constants/user.constant';
import { User, UserDocument } from '../user/user.schema';
import { Booking, BookingDocument } from '../booking/schemas/booking.schema';
import { BOOKING_STATUS, PAYMENT_STATUS } from '../booking/constants/enums';
import { CONFIG } from 'src/constants/config.constant';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from 'src/constants/notification';
import { SESMailService } from '../email/ses-email.service';

@Injectable()
export class DisputeService {
  private stripe: Stripe;

  constructor(
    @InjectModel(Dispute.name)
    private readonly disputeModel: Model<DisputeDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly configService: ConfigService,
    private readonly notificationsService: NotificationsService,
    private readonly sesEmailService: SESMailService,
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
   * Check if a customer is eligible to open a dispute for a booking
   */
  async checkDisputeEligibility(customerId: string, bookingId: string) {
    try {
      const booking = await this.bookingModel.findById(bookingId);

      if (!booking) {
        return SerializeHttpResponse(
          { eligible: false, reason: DISPUTE_ERRORS.BOOKING_NOT_FOUND },
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.BOOKING_NOT_FOUND,
        );
      }

      // Check if customer owns this booking
      if (booking.customerId.toString() !== customerId) {
        return SerializeHttpResponse(
          { eligible: false, reason: DISPUTE_ERRORS.UNAUTHORIZED_ACCESS },
          HttpStatus.FORBIDDEN,
          DISPUTE_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }
      console.log('booking.status', booking.status);
      // Check if booking is completed
      if (
        booking.status == BOOKING_STATUS.NEW_REQUESTS ||
        booking.status == BOOKING_STATUS.IN_PROGRESS
      ) {
        console.log('booking.status not completed');
        return SerializeHttpResponse(
          { eligible: false, reason: DISPUTE_ERRORS.BOOKING_NOT_COMPLETED },
          HttpStatus.BAD_REQUEST,
          DISPUTE_SUCCESS.ELIGIBILITY_CHECKED,
        );
      }

      // Check if booking is paid
      if (booking.paymentStatus !== PAYMENT_STATUS.PAID) {
        return SerializeHttpResponse(
          { eligible: false, reason: DISPUTE_ERRORS.BOOKING_NOT_PAID },
          HttpStatus.BAD_REQUEST,
          DISPUTE_SUCCESS.ELIGIBILITY_CHECKED,
        );
      }

      // Check if dispute already exists
      const existingDispute = await this.disputeModel.findOne({
        bookingId: new Types.ObjectId(bookingId),
      });

      if (existingDispute) {
        return SerializeHttpResponse(
          {
            eligible: false,
            reason: DISPUTE_ERRORS.DISPUTE_ALREADY_EXISTS,
            existingDisputeId: existingDispute._id,
          },
          HttpStatus.BAD_REQUEST,
          DISPUTE_SUCCESS.ELIGIBILITY_CHECKED,
        );
      }

      // Calculate dispute deadline (2 days after booking completion)
      const completedAt = booking.updatedAt || new Date();
      const disputeDeadline = new Date(
        completedAt.getTime() + DISPUTE_WINDOW_MS,
      );
      const now = new Date();

      if (now > disputeDeadline) {
        return SerializeHttpResponse(
          {
            eligible: false,
            reason: DISPUTE_ERRORS.DISPUTE_WINDOW_EXPIRED,
            disputeDeadline,
            completedAt,
          },
          HttpStatus.BAD_REQUEST,
          DISPUTE_SUCCESS.ELIGIBILITY_CHECKED,
        );
      }

      // Calculate remaining time
      const remainingMs = disputeDeadline.getTime() - now.getTime();
      const remainingHours = Math.floor(remainingMs / (1000 * 60 * 60));
      const remainingMinutes = Math.floor(
        (remainingMs % (1000 * 60 * 60)) / (1000 * 60),
      );

      return SerializeHttpResponse(
        {
          eligible: true,
          disputeDeadline,
          remainingTime: {
            hours: remainingHours,
            minutes: remainingMinutes,
            totalMs: remainingMs,
          },
          disputeWindowDays: DISPUTE_WINDOW_DAYS,
        },
        HttpStatus.OK,
        DISPUTE_SUCCESS.ELIGIBILITY_CHECKED,
      );
    } catch (error) {
      console.error('checkDisputeEligibility error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Create a new dispute
   */
  async create(customerId: string, createDisputeDto: CreateDisputeDto) {
    try {
      const { bookingId, comments } = createDisputeDto;

      // Validate comments
      if (!comments || comments.trim().length === 0) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.COMMENTS_REQUIRED,
        );
      }

      // Check eligibility first
      const eligibilityCheck = await this.checkDisputeEligibility(
        customerId,
        bookingId,
      );

      if (
        eligibilityCheck.status !== HttpStatus.OK ||
        !eligibilityCheck.data?.eligible
      ) {
        return eligibilityCheck;
      }

      const booking = await this.bookingModel
        .findById(bookingId)
        .populate('customerId', 'name email')
        .populate('vendorId', 'name email businessName');

      if (!booking) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.BOOKING_NOT_FOUND,
        );
      }

      // Calculate dispute deadline
      const completedAt = booking.updatedAt || new Date();
      const disputeDeadline = new Date(
        completedAt.getTime() + DISPUTE_WINDOW_MS,
      );

      // Create the dispute
      const dispute = new this.disputeModel({
        bookingId: new Types.ObjectId(bookingId),
        customerId: new Types.ObjectId(customerId),
        vendorId:
          booking.vendorId instanceof Types.ObjectId
            ? booking.vendorId
            : new Types.ObjectId((booking.vendorId as any)._id),
        comments: comments.trim(),
        status: DISPUTE_STATUS.OPEN,
        disputeDeadline,
      });

      const savedDispute = await dispute.save();

      // Update booking status to DISPUTE_UNDER_REVIEW
      await this.bookingModel.findByIdAndUpdate(bookingId, {
        $set: { status: BOOKING_STATUS.IN_DISPUTE },
      });

      await savedDispute.populate('customerId', 'name email phone');
      await savedDispute.populate('vendorId', 'name email businessName');
      await savedDispute.populate('bookingId');

      // Send notification to vendor
      try {
        const vendorId =
          booking.vendorId instanceof Types.ObjectId
            ? booking.vendorId.toString()
            : (booking.vendorId as any)._id?.toString() ||
              String(booking.vendorId);

        await this.notificationsService.sendToUser(vendorId, {
          type: NotificationType.DISPUTE_OPENED,
          title: 'Dispute Opened',
          message: `A customer has opened a dispute for booking "${booking.listingTitle}"`,
          data: {
            disputeId:
              savedDispute._id instanceof Types.ObjectId
                ? savedDispute._id.toString()
                : String(savedDispute._id),
            bookingId:
              booking._id instanceof Types.ObjectId
                ? booking._id.toString()
                : String(booking._id),
            bookingTitle: booking.listingTitle,
            customerName: (booking.customerId as any)?.name || 'Customer',
            customerComments: comments,
          },
        });
      } catch (error) {
        console.error('Failed to send notification to vendor:', error);
      }

      // Send notification to all admins
      try {
        await this.notificationsService.sendToAllAdmins({
          type: NotificationType.ADMIN_DISPUTE_OPENED,
          title: 'New Dispute Opened',
          message: `A dispute has been opened for booking "${booking.listingTitle}"`,
          data: {
            disputeId:
              savedDispute._id instanceof Types.ObjectId
                ? savedDispute._id.toString()
                : String(savedDispute._id),
            bookingId:
              booking._id instanceof Types.ObjectId
                ? booking._id.toString()
                : String(booking._id),
            bookingTitle: booking.listingTitle,
            customerName: (booking.customerId as any)?.name || 'Customer',
            customerEmail: (booking.customerId as any)?.email || '',
            vendorName:
              (booking.vendorId as any)?.businessName ||
              (booking.vendorId as any)?.name ||
              'Vendor',
            vendorEmail: (booking.vendorId as any)?.email || '',
            customerComments: comments,
            bookingPrice: booking.price,
          },
        });
      } catch (error) {
        console.error('Failed to send notification to admins:', error);
      }

      return SerializeHttpResponse(
        savedDispute,
        HttpStatus.CREATED,
        DISPUTE_SUCCESS.DISPUTE_CREATED,
      );
    } catch (error) {
      console.error('create dispute error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.CREATE_FAILED,
      );
    }
  }

  /**
   * Get a single dispute by ID
   */
  async findOne(userId: string, disputeId: string) {
    try {
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.RETRIEVE_FAILED,
        );
      }

      const dispute = await this.disputeModel
        .findById(disputeId)
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName phone')
        .populate({
          path: 'bookingId',
          populate: [
            { path: 'listingId', select: 'title category listingType rate' },
          ],
        })
        .populate('resolvedBy', 'name email')
        .lean();

      if (!dispute) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.NOT_FOUND,
        );
      }

      // Check authorization
      if (user.role !== USER_ROLES.ADMIN) {
        const isCustomer =
          dispute.customerId &&
          (dispute.customerId as any)._id?.toString() === userId;
        const isVendor =
          dispute.vendorId &&
          (dispute.vendorId as any)._id?.toString() === userId;

        if (!isCustomer && !isVendor) {
          return SerializeHttpResponse(
            null,
            HttpStatus.FORBIDDEN,
            DISPUTE_ERRORS.UNAUTHORIZED_ACCESS,
          );
        }
      }

      return SerializeHttpResponse(
        dispute,
        HttpStatus.OK,
        DISPUTE_SUCCESS.DISPUTE_RETRIEVED,
      );
    } catch (error) {
      console.error('findOne dispute error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Get disputes with pagination and filtering
   */
  async findDisputes(userId: string, getDisputesDto: GetDisputesDto) {
    try {
      const {
        page = 1,
        limit = 10,
        status,
        vendorId,
        customerId,
        bookingId,
        sort = DISPUTE_SORT.NEWEST,
        search,
      } = getDisputesDto;
      const skip = (page - 1) * limit;

      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.RETRIEVE_FAILED,
        );
      }

      const filter: Record<string, unknown> = {};

      // Role-based filtering
      if (user.role === USER_ROLES.CUSTOMER) {
        filter.customerId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.VENDOR) {
        filter.vendorId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.ADMIN) {
        // Admin can filter by vendorId and customerId
        if (vendorId) {
          filter.vendorId = new Types.ObjectId(vendorId);
        }
        if (customerId) {
          filter.customerId = new Types.ObjectId(customerId);
        }
      }

      if (status) {
        filter.status = status;
      }

      if (bookingId) {
        filter.bookingId = new Types.ObjectId(bookingId);
      }

      if (search && search.trim().length > 0) {
        const searchRegex = new RegExp(search.trim(), 'i');
        const searchConditions: Array<Record<string, unknown>> = [
          { comments: searchRegex },
          { adminNotes: searchRegex },
        ];

        // Search in User collection for matching customer/vendor names
        const matchingUsers = await this.userModel
          .find({
            $or: [
              { name: searchRegex },
              { businessName: searchRegex },
              { email: searchRegex },
            ],
          })
          .select('_id')
          .lean();

        const matchingUserIds = matchingUsers.map((user) => user._id);

        // Search in Booking collection for matching listing titles
        const matchingBookings = await this.bookingModel
          .find({
            listingTitle: searchRegex,
          })
          .select('_id')
          .lean();

        const matchingBookingIds = matchingBookings.map(
          (booking) => booking._id,
        );

        // Add ID-based search conditions if matches found
        if (matchingUserIds.length > 0) {
          searchConditions.push({ customerId: { $in: matchingUserIds } });
          searchConditions.push({ vendorId: { $in: matchingUserIds } });
        }

        if (matchingBookingIds.length > 0) {
          searchConditions.push({ bookingId: { $in: matchingBookingIds } });
        }

        filter.$or = searchConditions;
      }

      // Sorting
      let sortOption: Record<string, 1 | -1> = { createdAt: -1 };

      switch (sort) {
        case DISPUTE_SORT.NEWEST:
          sortOption = { createdAt: -1 };
          break;
        case DISPUTE_SORT.OLDEST:
          sortOption = { createdAt: 1 };
          break;
        case DISPUTE_SORT.STATUS_PRIORITY:
          // Open disputes first, then under review, then others
          sortOption = { status: 1, createdAt: -1 };
          break;
        default:
          sortOption = { createdAt: -1 };
      }

      const disputes = await this.disputeModel
        .find(filter)
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName')
        .populate('bookingId', 'listingTitle price date status paymentStatus')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean();

      const totalCount = await this.disputeModel.countDocuments(filter);
      const totalPages = Math.ceil(totalCount / limit);

      // Calculate counts for different statuses
      const baseFilter: Record<string, unknown> = {};
      if (user.role === USER_ROLES.CUSTOMER) {
        baseFilter.customerId = new Types.ObjectId(userId);
      } else if (user.role === USER_ROLES.VENDOR) {
        baseFilter.vendorId = new Types.ObjectId(userId);
      }

      const statusCounts = await this.disputeModel.aggregate([
        { $match: baseFilter },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]);

      const counts = {
        total: totalCount,
        open: 0,
        underReview: 0,
        resolved: 0,
        refunded: 0,
        closed: 0,
      };

      statusCounts.forEach((item) => {
        switch (item._id) {
          case DISPUTE_STATUS.OPEN:
            counts.open = item.count;
            break;
          case DISPUTE_STATUS.UNDER_REVIEW:
            counts.underReview = item.count;
            break;
          case DISPUTE_STATUS.RESOLVED:
            counts.resolved = item.count;
            break;
          case DISPUTE_STATUS.REFUNDED:
            counts.refunded = item.count;
            break;
          case DISPUTE_STATUS.CLOSED:
            counts.closed = item.count;
            break;
        }
      });

      return SerializeHttpResponse(
        {
          disputes,
          counts,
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
        DISPUTE_SUCCESS.DISPUTES_RETRIEVED,
      );
    } catch (error) {
      console.error('findDisputes error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Get dispute by booking ID
   */
  async findByBookingId(userId: string, bookingId: string) {
    try {
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.RETRIEVE_FAILED,
        );
      }

      const dispute = await this.disputeModel
        .findOne({ bookingId: new Types.ObjectId(bookingId) })
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName phone')
        .populate('bookingId')
        .populate('resolvedBy', 'name email')
        .lean();

      if (!dispute) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.NOT_FOUND,
        );
      }

      // Check authorization
      if (user.role !== USER_ROLES.ADMIN) {
        const isCustomer =
          dispute.customerId &&
          (dispute.customerId as any)._id?.toString() === userId;
        const isVendor =
          dispute.vendorId &&
          (dispute.vendorId as any)._id?.toString() === userId;

        if (!isCustomer && !isVendor) {
          return SerializeHttpResponse(
            null,
            HttpStatus.FORBIDDEN,
            DISPUTE_ERRORS.UNAUTHORIZED_ACCESS,
          );
        }
      }

      return SerializeHttpResponse(
        dispute,
        HttpStatus.OK,
        DISPUTE_SUCCESS.DISPUTE_RETRIEVED,
      );
    } catch (error) {
      console.error('findByBookingId error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Update a dispute (admin only)
   */
  async update(
    adminId: string,
    disputeId: string,
    updateDisputeDto: UpdateDisputeDto,
  ) {
    try {
      const dispute = await this.disputeModel.findById(disputeId);

      if (!dispute) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.NOT_FOUND,
        );
      }

      // Check if dispute is already resolved or refunded
      if (
        dispute.status === DISPUTE_STATUS.RESOLVED ||
        dispute.status === DISPUTE_STATUS.REFUNDED ||
        dispute.status === DISPUTE_STATUS.CLOSED
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.DISPUTE_ALREADY_RESOLVED,
        );
      }

      const updateData: Record<string, unknown> = { ...updateDisputeDto };

      const updatedDispute = await this.disputeModel
        .findByIdAndUpdate(disputeId, { $set: updateData }, { new: true })
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName')
        .populate('bookingId')
        .lean();

      return SerializeHttpResponse(
        updatedDispute,
        HttpStatus.OK,
        DISPUTE_SUCCESS.DISPUTE_UPDATED,
      );
    } catch (error) {
      console.error('update dispute error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.UPDATE_FAILED,
      );
    }
  }

  /**
   * Resolve a dispute (admin only)
   */
  async resolve(
    adminId: string,
    disputeId: string,
    resolveDisputeDto: ResolveDisputeDto,
  ) {
    try {
      const dispute = await this.disputeModel
        .findById(disputeId)
        .populate('customerId', 'name email')
        .populate('vendorId', 'name email businessName')
        .populate('bookingId');

      if (!dispute) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.NOT_FOUND,
        );
      }

      if (
        dispute.status === DISPUTE_STATUS.RESOLVED ||
        dispute.status === DISPUTE_STATUS.REFUNDED ||
        dispute.status === DISPUTE_STATUS.CLOSED
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.DISPUTE_ALREADY_RESOLVED,
        );
      }

      dispute.status = DISPUTE_STATUS.RESOLVED;
      dispute.resolution = resolveDisputeDto.resolution;
      dispute.resolvedAt = new Date();
      dispute.resolvedBy = new Types.ObjectId(adminId);

      if (resolveDisputeDto.adminNotes) {
        dispute.adminNotes = resolveDisputeDto.adminNotes;
      }

      await dispute.save();

      // Update booking status to dispute resolved
      await this.bookingModel.findByIdAndUpdate(dispute.bookingId, {
        $set: { status: BOOKING_STATUS.DISPUTE_RESOLVED },
      });

      // Notify customer
      try {
        const customerId =
          dispute.customerId instanceof Types.ObjectId
            ? dispute.customerId.toString()
            : (dispute.customerId as any)._id?.toString();

        if (customerId) {
          await this.notificationsService.sendToUser(customerId, {
            type: NotificationType.DISPUTE_RESOLVED,
            title: 'Dispute Resolved',
            message: `Your dispute has been resolved: ${resolveDisputeDto.resolution}`,
            data: {
              disputeId:
                dispute._id instanceof Types.ObjectId
                  ? dispute._id.toString()
                  : String(dispute._id),
              resolution: resolveDisputeDto.resolution,
              lisitingTitle: (dispute.bookingId as any)?.listingTitle || '',
              vendorName: (dispute.vendorId as any)?.name || '',
              customerName: (dispute.customerId as any)?.name || '',
            },
          });
        }
      } catch (error) {
        console.error(
          'Failed to send resolution notification to customer:',
          error,
        );
      }

      // Notify vendor
      try {
        const vendorId =
          dispute.vendorId instanceof Types.ObjectId
            ? dispute.vendorId.toString()
            : (dispute.vendorId as any)._id?.toString();

        if (vendorId) {
          await this.notificationsService.sendToUser(vendorId, {
            type: NotificationType.DISPUTE_RESOLVED,
            title: 'Dispute Resolved',
            message: `A dispute on your booking has been resolved`,
            data: {
              disputeId:
                dispute._id instanceof Types.ObjectId
                  ? dispute._id.toString()
                  : String(dispute._id),
              resolution: resolveDisputeDto.resolution,
              lisitingTitle: (dispute.bookingId as any)?.listingTitle || '',
              vendorName: (dispute.vendorId as any)?.name || '',
              customerName: (dispute.customerId as any)?.name || '',
            },
          });
        }
      } catch (error) {
        console.error(
          'Failed to send resolution notification to vendor:',
          error,
        );
      }

      // Send emails to customer and vendor
      try {
        const customerEmail = (dispute.customerId as any)?.email;
        const vendorEmail = (dispute.vendorId as any)?.email;
        const customerName = (dispute.customerId as any)?.name || 'Customer';
        const vendorName =
          (dispute.vendorId as any)?.businessName ||
          (dispute.vendorId as any)?.name ||
          'Vendor';
        const bookingTitle = (dispute.bookingId as any)?.listingTitle || '';

        // Email to customer
        if (customerEmail) {
          const customerEmailHtml = `
            <h2>Dispute Resolved</h2>
            <p>Dear ${customerName},</p>
            <p>Your dispute for booking "${bookingTitle}" has been resolved.</p>
            <p><strong>Resolution:</strong> ${resolveDisputeDto.resolution}</p>
            ${resolveDisputeDto.adminNotes ? `<p><strong>Admin Comments:</strong> ${resolveDisputeDto.adminNotes}</p>` : ''}
            <p>Thank you for your patience.</p>
          `;
          await this.sesEmailService.sendEmail(
            customerEmail,
            'Dispute Resolved',
            customerEmailHtml,
          );
        }

        // Email to vendor
        if (vendorEmail) {
          const vendorEmailHtml = `
            <h2>Dispute Resolved</h2>
            <p>Dear ${vendorName},</p>
            <p>The dispute for booking "${bookingTitle}" has been resolved.</p>
            <p><strong>Resolution:</strong> ${resolveDisputeDto.resolution}</p>
            ${resolveDisputeDto.adminNotes ? `<p><strong>Admin Comments:</strong> ${resolveDisputeDto.adminNotes}</p>` : ''}
            <p>Thank you for your cooperation.</p>
          `;
          await this.sesEmailService.sendEmail(
            vendorEmail,
            'Dispute Resolved',
            vendorEmailHtml,
          );
        }
      } catch (error) {
        console.error('Failed to send dispute resolution emails:', error);
      }

      const updatedDispute = await this.disputeModel
        .findById(disputeId)
        .populate('customerId', 'name email phone')
        .populate('vendorId', 'name email businessName')
        .populate('bookingId')
        .populate('resolvedBy', 'name email')
        .lean();

      return SerializeHttpResponse(
        updatedDispute,
        HttpStatus.OK,
        DISPUTE_SUCCESS.DISPUTE_RESOLVED,
      );
    } catch (error) {
      console.error('resolve dispute error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.UPDATE_FAILED,
      );
    }
  }

  /**
   * Refund a dispute (admin only)
   */
  async refund(
    adminId: string,
    disputeId: string,
    refundDisputeDto: RefundDisputeDto,
  ) {
    try {
      const dispute = await this.disputeModel
        .findById(disputeId)
        .populate('customerId', 'name email')
        .populate('vendorId', 'name email businessName')
        .populate('bookingId');

      if (!dispute) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          DISPUTE_ERRORS.NOT_FOUND,
        );
      }

      if (dispute.status === DISPUTE_STATUS.REFUNDED) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.DISPUTE_ALREADY_REFUNDED,
        );
      }

      if (
        dispute.status === DISPUTE_STATUS.RESOLVED ||
        dispute.status === DISPUTE_STATUS.CLOSED
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.DISPUTE_ALREADY_RESOLVED,
        );
      }

      const booking = await this.bookingModel.findById(dispute.bookingId);

      if (!booking || !booking.paymentId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.NO_PAYMENT_FOUND,
        );
      }

      // Use the same formula as booking checkout: platform keeps 10% + Stripe fee, vendor receives the rest.
      // Refund/reverse only what was actually transferred to the vendor (so we don't deduct the fee from the connected account).
      const totalAmountCents = Math.round(booking.price * 100);
      const platformFeeAmountCents =
        Math.round(totalAmountCents * 0.1) +
        30 +
        Math.round(totalAmountCents * 0.029); // 10% + $0.30 + 2.9% (must match booking.service.ts)
      const vendorReceivedCents = totalAmountCents - platformFeeAmountCents;
      const vendorReceivedAmount = vendorReceivedCents / 100;

      // Refund to customer = amount that was transferred to vendor (customer gets booking - 10% - Stripe fee)
      const refundAmount =
        refundDisputeDto.refundAmount ?? vendorReceivedAmount;
      const finalRefundAmount = Math.min(refundAmount, vendorReceivedAmount);
      const refundAmountCents = Math.round(finalRefundAmount * 100);

      if (refundAmountCents <= 0) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          DISPUTE_ERRORS.REFUND_AMOUNT_WOULD_BE_ZERO_OR_NEGATIVE,
        );
      }

      // Process refund via Stripe
      // reverse_transfer: true will automatically reverse the transfer from vendor's connected account
      // This ensures the refund comes from the vendor's account, and platform keeps the 10% fee
      try {
        const refund = await this.stripe.refunds.create({
          payment_intent: booking.paymentId,
          amount: refundAmountCents,
          reason: 'requested_by_customer',
          reverse_transfer: true, // Reverse the transfer from vendor's connected account
          metadata: {
            disputeId:
              dispute._id instanceof Types.ObjectId
                ? dispute._id.toString()
                : String(dispute._id),
            bookingId:
              booking._id instanceof Types.ObjectId
                ? booking._id.toString()
                : String(booking._id),
            adminId,
          },
        });

        // Update dispute
        dispute.status = DISPUTE_STATUS.REFUNDED;
        dispute.resolution = refundDisputeDto.resolution;
        dispute.resolvedAt = new Date();
        dispute.resolvedBy = new Types.ObjectId(adminId);
        dispute.isRefunded = true;
        dispute.refundId = refund.id;
        dispute.refundAmount = finalRefundAmount;
        dispute.refundedAt = new Date();

        if (refundDisputeDto.adminNotes) {
          dispute.adminNotes = refundDisputeDto.adminNotes;
        }

        await dispute.save();

        // Update booking status and payment status
        booking.status = BOOKING_STATUS.REFUNDED;
        booking.paymentStatus = PAYMENT_STATUS.REFUNDED;
        await booking.save();

        // Notify customer about refund
        try {
          const customerId =
            dispute.customerId instanceof Types.ObjectId
              ? dispute.customerId.toString()
              : (dispute.customerId as any)._id?.toString();

          if (customerId) {
            await this.notificationsService.sendToUser(customerId, {
              type: NotificationType.DISPUTE_REFUNDED,
              title: 'Refund Processed',
              message: `Your refund of $${finalRefundAmount.toFixed(2)} has been processed for your dispute`,
              data: {
                disputeId:
                  dispute._id instanceof Types.ObjectId
                    ? dispute._id.toString()
                    : String(dispute._id),
                refundAmount: finalRefundAmount,
                refundId: refund.id,
                lisitingTitle: booking.listingTitle || '',
                vendorName: (dispute.vendorId as any)?.name || '',
                customerName: (dispute.customerId as any)?.name || '',
              },
            });
          }
        } catch (error) {
          console.error(
            'Failed to send refund notification to customer:',
            error,
          );
        }

        // Notify vendor about refund
        try {
          const vendorId =
            dispute.vendorId instanceof Types.ObjectId
              ? dispute.vendorId.toString()
              : (dispute.vendorId as any)._id?.toString();

          if (vendorId) {
            await this.notificationsService.sendToUser(vendorId, {
              type: NotificationType.DISPUTE_REFUNDED,
              title: 'Dispute Refunded',
              message: `A refund of $${finalRefundAmount.toFixed(2)} has been processed for a dispute on your booking. The transfer to your account has been reversed.`,
              data: {
                disputeId:
                  dispute._id instanceof Types.ObjectId
                    ? dispute._id.toString()
                    : String(dispute._id),
                refundAmount: finalRefundAmount,
                lisitingTitle: booking.listingTitle || '',
                vendorName: (dispute.vendorId as any)?.name || '',
                customerName: (dispute.customerId as any)?.name || '',
              },
            });
          }
        } catch (error) {
          console.error('Failed to send refund notification to vendor:', error);
        }

        // Send emails to customer and vendor
        try {
          const customerEmail = (dispute.customerId as any)?.email;
          const vendorEmail = (dispute.vendorId as any)?.email;
          const customerName = (dispute.customerId as any)?.name || 'Customer';
          const vendorName =
            (dispute.vendorId as any)?.businessName ||
            (dispute.vendorId as any)?.name ||
            'Vendor';
          const bookingTitle = (dispute.bookingId as any)?.listingTitle || '';

          // Email to customer
          if (customerEmail) {
            const platformFeeAmount = platformFeeAmountCents / 100;
            const customerEmailHtml = `
              <h2>Refund Processed</h2>
              <p>Dear ${customerName},</p>
              <p>Your refund for dispute on booking "${bookingTitle}" has been processed.</p>
              <p><strong>Original Booking Amount:</strong> $${booking.price.toFixed(2)}</p>
              <p><strong>Refund Amount:</strong> $${finalRefundAmount.toFixed(2)}</p>
              <p><strong>Platform Fee (10% + processing fee):</strong> $${platformFeeAmount.toFixed(2)} (retained by platform)</p>
              <p><strong>Resolution:</strong> ${refundDisputeDto.resolution}</p>
              ${refundDisputeDto.adminNotes ? `<p><strong>Admin Comments:</strong> ${refundDisputeDto.adminNotes}</p>` : ''}
              <p>The refund will be credited to your original payment method within 5-10 business days.</p>
              <p>Thank you for your patience.</p>
            `;
            await this.sesEmailService.sendEmail(
              customerEmail,
              'Refund Processed - Dispute Resolved',
              customerEmailHtml,
            );
          }

          // Email to vendor
          if (vendorEmail) {
            const vendorEmailHtml = `
              <h2>Dispute Refunded</h2>
              <p>Dear ${vendorName},</p>
              <p>A refund has been processed for the dispute on booking "${bookingTitle}".</p>
              <p><strong>Refund Amount to Customer:</strong> $${finalRefundAmount.toFixed(2)}</p>
              <p><strong>Original Booking Amount:</strong> $${booking.price.toFixed(2)}</p>
              <p><strong>Resolution:</strong> ${refundDisputeDto.resolution}</p>
              ${refundDisputeDto.adminNotes ? `<p><strong>Admin Comments:</strong> ${refundDisputeDto.adminNotes}</p>` : ''}
              <p><strong>Important:</strong> The transfer to your connected account has been reversed. The customer has been refunded ${((finalRefundAmount / booking.price) * 100).toFixed(1)}% of the booking amount, and the platform fee (10%) has been retained.</p>
            `;
            await this.sesEmailService.sendEmail(
              vendorEmail,
              'Dispute Refunded',
              vendorEmailHtml,
            );
          }
        } catch (error) {
          console.error('Failed to send dispute refund emails:', error);
        }

        const updatedDispute = await this.disputeModel
          .findById(disputeId)
          .populate('customerId', 'name email phone')
          .populate('vendorId', 'name email businessName')
          .populate('bookingId')
          .populate('resolvedBy', 'name email')
          .lean();

        return SerializeHttpResponse(
          updatedDispute,
          HttpStatus.OK,
          DISPUTE_SUCCESS.DISPUTE_REFUNDED,
        );
      } catch (stripeError) {
        console.error('Stripe refund error:', stripeError);
        return SerializeHttpResponse(
          null,
          HttpStatus.INTERNAL_SERVER_ERROR,
          DISPUTE_ERRORS.REFUND_FAILED,
        );
      }
    } catch (error) {
      console.error('refund dispute error:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        DISPUTE_ERRORS.REFUND_FAILED,
      );
    }
  }
}
