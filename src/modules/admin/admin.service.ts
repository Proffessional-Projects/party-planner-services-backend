import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { User, UserDocument } from '../user/user.schema';
import {
  Listing,
  ListingDocument,
} from '../listing-management/schemas/listing.schema';
import { Booking, BookingDocument } from '../booking/schemas/booking.schema';
import { USER_ROLES, USER_STATUS } from 'src/constants/user.constant';
import { UpdateVendorStatusDto } from './dto/update-vendor-status.dto';
import { UpdateListingStatusDto } from './dto/update-listing-status.dto';
import { ADMIN_ERRORS } from './constants/errors';
import { ADMIN_SUCCESS } from './constants/success';
import { LISTING_STATUS } from '../listing-management/constants/enums';
import { BOOKING_STATUS, PAYMENT_STATUS } from '../booking/constants/enums';
import { SESMailService } from '../email/ses-email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from 'src/constants/notification';

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Listing.name)
    private readonly listingModel: Model<ListingDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly emailService: SESMailService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async getPendingVendors(page = 1, limit = 10) {
    const skip = (page - 1) * limit;

    const vendors = await this.userModel
      .find({
        role: USER_ROLES.VENDOR,
        status: USER_STATUS.UNAPPROVED,
      })
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const totalCount = await this.userModel.countDocuments({
      role: USER_ROLES.VENDOR,
      status: USER_STATUS.UNAPPROVED,
    });

    const totalPages = Math.ceil(totalCount / limit);

    return SerializeHttpResponse(
      {
        vendors,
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
      ADMIN_SUCCESS.VENDORS_RETRIEVED,
    );
  }

  async getAllUsers(
    page = 1,
    limit = 10,
    filter: 'ALL' | USER_ROLES = 'ALL',
    searchFilters?: {
      search?: string;
      status?: USER_STATUS;
      isAvailableVendor?: boolean;
    },
  ) {
    const skip = (page - 1) * limit;

    // Build query based on filter
    const query: any = {};

    // Role filter
    if (filter !== 'ALL') {
      query.role = filter;
    }

    // Single search field that searches across name, email, and businessName
    if (searchFilters?.search) {
      // Escape special regex characters (e.g., "+", ".", etc.)
      const searchString = searchFilters.search.replace(
        /[.*+?^=!:${}()|\[\]\/\\]/g,
        '\\$&',
      );
      const searchRegex = { $regex: searchString, $options: 'i' };

      query.$or = [
        { name: searchRegex },
        { email: searchRegex },
        { businessName: searchRegex },
      ];
    }

    // Status filter for vendors
    if (searchFilters?.status) {
      query.status = searchFilters.status;
    }

    // Availability filter for vendors (DTO Transform handles string-to-boolean conversion)
    if (searchFilters?.isAvailableVendor !== undefined) {
      query.isAvailable = searchFilters.isAvailableVendor;
    }

    const users = await this.userModel
      .find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const totalCount = await this.userModel.countDocuments(query);
    const totalPages = Math.ceil(totalCount / limit);

    return SerializeHttpResponse(
      {
        users,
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
      'Users retrieved successfully',
    );
  }

  async updateVendorStatus(
    vendorId: string,
    updateStatusDto: UpdateVendorStatusDto,
  ) {
    const vendor = await this.userModel.findById(vendorId);

    if (!vendor) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        ADMIN_ERRORS.VENDOR_NOT_FOUND,
      );
    }

    if (vendor.role !== USER_ROLES.VENDOR) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        ADMIN_ERRORS.INVALID_USER_ROLE,
      );
    }

    if (vendor.status === updateStatusDto.status) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        `Vendor is already ${updateStatusDto.status}`,
      );
    }

    vendor.status = updateStatusDto.status;
    await vendor.save();

    // Send email notification based on status change
    try {
      await this.sendVendorStatusEmail(
        vendor as any,
        updateStatusDto.status,
        updateStatusDto.reason,
      );
    } catch (error) {
      console.error('Failed to send vendor status email:', error);
      // Don't fail the request if email fails
    }

    const statusMessages: Record<string, string> = {
      [USER_STATUS.VERIFIED]: ADMIN_SUCCESS.VENDOR_APPROVED,
      [USER_STATUS.REJECTED]: ADMIN_SUCCESS.VENDOR_REJECTED,
      [USER_STATUS.SUSPENDED]: ADMIN_SUCCESS.USER_SUSPENDED,
    };

    return SerializeHttpResponse(
      { vendor: vendor.toObject() },
      HttpStatus.OK,
      statusMessages[updateStatusDto.status] ||
        'Vendor status updated successfully',
    );
  }

  /**
   * Sends email notification to vendor based on status change
   */
  private async sendVendorStatusEmail(
    vendor: UserDocument,
    newStatus: USER_STATUS,
    reason?: string,
  ): Promise<void> {
    const vendorName = vendor.name || vendor.businessName || 'Vendor';
    const currentYear = new Date().getFullYear();
    const dashboardUrl = process.env.FRONTEND_URL
      ? `${process.env.FRONTEND_URL}/vendor/dashboard`
      : 'https://your-app.com/vendor/dashboard';
    const supportUrl = process.env.FRONTEND_URL
      ? `${process.env.FRONTEND_URL}/support`
      : 'https://your-app.com/support';

    const context = {
      vendorName,
      reason: reason || '',
      year: currentYear,
      dashboardUrl,
      supportUrl,
    };

    let template: string;
    let subject: string;

    switch (newStatus) {
      case USER_STATUS.VERIFIED:
        template = 'vendor-approved';
        subject = '🎉 Your Vendor Account Has Been Approved!';
        break;

      case USER_STATUS.REJECTED:
        template = 'vendor-rejected';
        subject = 'Update on Your Vendor Application';
        break;

      case USER_STATUS.SUSPENDED:
        template = 'vendor-suspended';
        subject = '⚠️ Your Vendor Account Has Been Suspended';
        break;

      default:
        // No email for other status changes
        return;
    }

    const html = await this.emailService.loadTemplate(template, context);

    await this.emailService.sendEmail(vendor.email, subject, html);
  }

  async updateListingStatus(
    listingId: string,
    updateStatusDto: UpdateListingStatusDto,
  ) {
    const listing = await this.listingModel.findOne({
      _id: new Types.ObjectId(listingId),
      isDeleted: false,
    });

    if (!listing) {
      return SerializeHttpResponse(
        null,
        HttpStatus.NOT_FOUND,
        ADMIN_ERRORS.LISTING_NOT_FOUND,
      );
    }

    if (listing.status === updateStatusDto.status) {
      return SerializeHttpResponse(
        null,
        HttpStatus.BAD_REQUEST,
        `Listing is already ${updateStatusDto.status}`,
      );
    }

    listing.status = updateStatusDto.status;

    if (updateStatusDto.status === LISTING_STATUS.APPROVED) {
      listing.status = LISTING_STATUS.APPROVED;
    } else if (updateStatusDto.status === LISTING_STATUS.SUSPENDED) {
      listing.status = LISTING_STATUS.SUSPENDED;
    } else if (updateStatusDto.status === LISTING_STATUS.REJECTED) {
      listing.status = LISTING_STATUS.REJECTED;
    }

    await listing.save();

    // Get vendor information for email and notification
    const vendor = await this.userModel
      .findById(listing.vendorId)
      .select('name businessName email')
      .lean();

    // Send email and notification to vendor based on status change
    try {
      await this.sendListingStatusEmailAndNotification(
        listing as any,
        vendor as any,
        updateStatusDto.status,
        updateStatusDto.reason,
      );
    } catch (error) {
      console.error('Failed to send listing status notification:', error);
      // Don't fail the request if notification fails
    }

    const statusMessages: Record<string, string> = {
      [LISTING_STATUS.APPROVED]: ADMIN_SUCCESS.LISTING_APPROVED,
      [LISTING_STATUS.SUSPENDED]: ADMIN_SUCCESS.LISTING_SUSPENDED,
      [LISTING_STATUS.REJECTED]: ADMIN_SUCCESS.LISTING_REJECTED,
      [LISTING_STATUS.PENDING]: 'Listing status updated to pending',
    };

    return SerializeHttpResponse(
      { listing: listing.toObject() },
      HttpStatus.OK,
      statusMessages[updateStatusDto.status] ||
        'Listing status updated successfully',
    );
  }

  /**
   * Sends email and in-app notification to vendor based on listing status change
   */
  private async sendListingStatusEmailAndNotification(
    listing: ListingDocument,
    vendor: UserDocument,
    newStatus: LISTING_STATUS,
    reason?: string,
  ): Promise<void> {
    const vendorName = vendor.name || vendor.businessName || 'Vendor';
    const currentYear = new Date().getFullYear();
    const dashboardUrl = process.env.FRONTEND_URL
      ? `${process.env.FRONTEND_URL}/vendor/listings`
      : 'https://partygo.app/vendor/listings';
    const supportUrl = process.env.FRONTEND_URL
      ? `${process.env.FRONTEND_URL}/support`
      : 'https://partygo.app/support';

    const listingId =
      listing._id instanceof Types.ObjectId
        ? listing._id.toString()
        : String(listing._id);
    const vendorId =
      listing.vendorId instanceof Types.ObjectId
        ? listing.vendorId.toString()
        : String(listing.vendorId);

    const context = {
      vendorName,
      listingTitle: listing.title,
      listingType: listing.listingType,
      category: Array.isArray(listing.category)
        ? listing.category.join(', ')
        : listing.category,
      price: listing.rate,
      reason: reason || '',
      year: currentYear,
      dashboardUrl,
      supportUrl,
    };

    let template: string;
    let subject: string;
    let notificationType: NotificationType;
    let notificationMessage: string;

    switch (newStatus) {
      case LISTING_STATUS.APPROVED:
        template = 'listing-approved';
        subject = '🎉 Your Listing Has Been Approved!';
        notificationType = NotificationType.LISTING_APPROVED;
        notificationMessage = `Your listing "${listing.title}" has been approved and is now live`;
        break;

      case LISTING_STATUS.REJECTED:
        template = 'listing-rejected';
        subject = 'Update on Your Listing Submission';
        notificationType = NotificationType.LISTING_REJECTED;
        notificationMessage = `Your listing "${listing.title}" has been rejected`;
        break;

      case LISTING_STATUS.SUSPENDED:
        template = 'listing-suspended';
        subject = '⚠️ Your Listing Has Been Suspended';
        notificationType = NotificationType.LISTING_SUSPENDED;
        notificationMessage = `Your listing "${listing.title}" has been suspended`;
        break;

      default:
        // No email or notification for other status changes
        return;
    }

    // Send email
    const html = await this.emailService.loadTemplate(template, context);
    await this.emailService.sendEmail(vendor.email, subject, html);

    // Send in-app notification
    await this.notificationsService.sendToUser(vendorId, {
      type: notificationType,
      title: subject,
      message: notificationMessage,
      data: {
        listingId,
        listingTitle: listing.title,
        listingType: listing.listingType,
        status: newStatus,
        reason: reason || '',
      },
    });
  }

  async getDashboardAnalytics() {
    try {
      const totalVendors = await this.userModel.countDocuments({
        role: USER_ROLES.VENDOR,
      });

      const totalCustomers = await this.userModel.countDocuments({
        role: USER_ROLES.CUSTOMER,
      });

      const totalUsers = totalVendors + totalCustomers;

      const activeListings = await this.listingModel.countDocuments({
        status: LISTING_STATUS.APPROVED,
        isDeleted: false,
      });

      const activeBookings = await this.bookingModel.countDocuments({
        status: {
          $nin: [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.COMPLETED],
        },
      });

      const paidBookings = await this.bookingModel
        .find({
          paymentStatus: PAYMENT_STATUS.PAID,
        })
        .select('price')
        .lean();

      const totalRevenue = paidBookings.reduce(
        (sum, booking) => sum + (booking.price || 0),
        0,
      );

      const pendingVendors = await this.userModel.countDocuments({
        role: USER_ROLES.VENDOR,
        status: USER_STATUS.UNAPPROVED,
      });

      const pendingListings = await this.listingModel.countDocuments({
        status: LISTING_STATUS.PENDING,
        isDeleted: false,
      });

      const pendingApprovals = pendingVendors + pendingListings;

      return SerializeHttpResponse(
        {
          totalUsers,
          totalVendors,
          totalCustomers,
          activeListings,
          activeBookings,
          totalRevenue,
          pendingApprovals,
          pendingVendors,
          pendingListings,
        },
        HttpStatus.OK,
        ADMIN_SUCCESS.DASHBOARD_ANALYTICS_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'Failed to retrieve dashboard analytics',
      );
    }
  }
}
