import { Model, Types } from 'mongoose';
import { Injectable, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { Listing, ListingDocument } from './schemas/listing.schema';
import { CreateListingDto } from './dto/create-listing.dto';
import { UpdateListingDto } from './dto/update-listing.dto';
import { GetListingsDto } from './dto/get-listings.dto';
import { LISTING_ERRORS } from './constants/errors';
import { LISTING_SUCCESS } from './constants/success';
import { LISTING_SORT, LISTING_STATUS } from './constants/enums';
import { ListingFilter, ListingSortOption } from './types/listing.types';
import { User, UserDocument } from '../user/user.schema';
import { USER_STATUS, USER_ROLES } from 'src/constants/user.constant';

import { Booking, BookingDocument } from '../booking/schemas/booking.schema';

import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from 'src/constants/notification';

@Injectable()
export class ListingService {
  constructor(
    @InjectModel(Listing.name)
    private readonly listingModel: Model<ListingDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Escapes special regex characters to prevent regex injection
   * @param text - The text to escape
   * @returns Escaped text safe for use in regex
   */
  private escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  async create(vendorId: string, createListingDto: CreateListingDto) {
    try {
      // Validate minimum and maximum hours only for perHour rate type
      if (
        createListingDto.rateType === 'perHour' &&
        createListingDto.minimumHours &&
        createListingDto.maximumHours &&
        createListingDto.minimumHours >= createListingDto.maximumHours
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          LISTING_ERRORS.INVALID_MINIMUM_HOURS,
        );
      }

      const listing = new this.listingModel({
        ...createListingDto,
        //for per head prices sum all of the prices
        rate: createListingDto.perHeadPrices
          ? Object.values(createListingDto.perHeadPrices).reduce(
              (acc, curr) => acc + curr,
              0,
            )
          : createListingDto.rate,
        vendorId: new Types.ObjectId(vendorId),
        status: LISTING_STATUS.PENDING,
      });

      const savedListing = await listing.save();

      // Get vendor information for notification
      const vendor = await this.userModel
        .findById(vendorId)
        .select('name businessName email')
        .lean();

      // Send notification to all admins about new listing
      try {
        await this.notificationsService.sendToAllAdmins({
          type: NotificationType.ADMIN_NEW_LISTING_CREATED,
          title: 'New Listing Created',
          message: `New listing created: "${savedListing.title}" by ${vendor?.businessName || vendor?.name || 'Vendor'}`,
          data: {
            listingId:
              savedListing._id instanceof Types.ObjectId
                ? savedListing._id.toString()
                : String(savedListing._id),
            listingTitle: savedListing.title,
            listingType: savedListing.listingType,
            category: savedListing.category,
            vendorId: vendorId,
            vendorName: vendor?.businessName || vendor?.name || 'Vendor',
            vendorEmail: vendor?.email || '',
            price: savedListing.rate,
            status: savedListing.status,
          },
        });
      } catch (error) {
        console.error('Failed to send notification to admins:', error);
        // Don't fail the listing creation if notification fails
      }

      return SerializeHttpResponse(
        savedListing,
        HttpStatus.CREATED,
        LISTING_SUCCESS.LISTING_CREATED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.CREATE_FAILED,
      );
    }
  }

  async findAll(getListingsDto: GetListingsDto, userId?: string) {
    try {
      const {
        page = 1,
        limit = 10,
        listingType,
        category,
        search,
        minPrice,
        maxPrice,
        minRating,
        sort,
        verifiedOnly,
        deliveryOptions,
        latitude,
        longitude,
        radius,
        favoritesOnly,
        address,
        status,
      } = getListingsDto;
      const skip = (page - 1) * limit;
      console.log('userId', userId);
      // Fetch user role if userId is provided
      let userRole: string | undefined;
      if (userId) {
        const user = await this.userModel
          .findById(userId)
          .select('role')
          .lean();
        userRole = user?.role;
      }

      // Determine if user is admin or vendor (they can see all listings)
      const isAdminOrVendor =
        userRole === USER_ROLES.ADMIN || userRole === USER_ROLES.VENDOR;

      const filter: ListingFilter = {
        isDeleted: false,
        // Only show active listings for non-admin/non-vendor users
        // Admins and vendors can see all listings regardless of isActive status
        ...(isAdminOrVendor
          ? {}
          : { isActive: true, status: LISTING_STATUS.APPROVED }),
        // status: LISTING_STATUS.APPROVED,
      };

      if (listingType) {
        filter.listingType = listingType;
      }

      if (category) {
        filter.category = category;
      }

      if (deliveryOptions) {
        filter.deliveryOptions = deliveryOptions;
      }

      if (address) {
        filter['location.address'] = {
          $regex: this.escapeRegex(address),
          $options: 'i',
        };
      }

      // Note: search filter is applied after $lookup in the aggregation pipeline
      // to also search by vendor email and vendor name
      // Note: price filter is applied in aggregation pipeline after calculating totalPrice

      // Rating filter
      if (minRating !== undefined) {
        filter.averageRating = { $gte: minRating };
      }

      // Determine sort order - will use totalPrice in aggregation pipeline
      let sortOption: ListingSortOption = { createdAt: -1 }; // Default: newest first
      const hasPriceSort =
        sort === LISTING_SORT.PRICE_LOW_TO_HIGH ||
        sort === LISTING_SORT.PRICE_HIGH_TO_LOW;
      const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined;

      if (sort) {
        switch (sort) {
          case LISTING_SORT.NEWEST:
            sortOption = { createdAt: -1 };
            break;
          case LISTING_SORT.PRICE_LOW_TO_HIGH:
            sortOption = { totalPrice: 1 };
            break;
          case LISTING_SORT.PRICE_HIGH_TO_LOW:
            sortOption = { totalPrice: -1 };
            break;
          case LISTING_SORT.TOP_RATED:
            sortOption = { averageRating: -1, totalReviews: -1 };
            break;
          case LISTING_SORT.MOST_BOOKED:
            sortOption = { bookingsCount: 1 };
            break;
          default:
            sortOption = { createdAt: -1 };
        }
      }

      let listings: any[];
      let totalCount: number;
      let availableVendorIdsArray: Types.ObjectId[] | undefined;

      if (status) {
        filter.status = status;
      }

      // Filter vendors by availability and status (for non-admin users or guests)
      if (!userId || (userId && userRole !== USER_ROLES.ADMIN)) {
        // Filter out listings from vendors with isAvailable = false or suspended/unapproved/rejected status
        const availableVendorIds = await this.userModel
          .find({
            role: USER_ROLES.VENDOR,
            isAvailable: true,
            status: {
              $nin: [
                USER_STATUS.SUSPENDED,
                USER_STATUS.UNAPPROVED,
                USER_STATUS.REJECTED,
              ],
            },
          })
          .select('_id')
          .lean();

        availableVendorIdsArray = availableVendorIds.map(
          (vendor) => new Types.ObjectId(vendor._id as string),
        );

        if (availableVendorIdsArray.length === 0) {
          // No available vendors, return empty result
          return SerializeHttpResponse(
            {
              listings: [],
              pagination: {
                currentPage: page,
                totalPages: 0,
                totalItems: 0,
                itemsPerPage: limit,
                hasNextPage: false,
                hasPrevPage: false,
              },
            },
            HttpStatus.OK,
            LISTING_SUCCESS.LISTINGS_RETRIEVED,
          );
        }
      }

      if (verifiedOnly) {
        // Filter listings by vendors with VERIFIED status and exclude suspended/unapproved/rejected
        // For admin: don't filter by isAvailable
        // For non-admin: filter by isAvailable = true
        const vendorFilter: any = {
          status: USER_STATUS.VERIFIED,
          role: USER_ROLES.VENDOR,
        };

        if (userRole !== USER_ROLES.ADMIN) {
          vendorFilter.isAvailable = true;
        }

        const approvedVendorIds = await this.userModel
          .find(vendorFilter)
          .select('_id')
          .lean();

        const approvedVendorIdsArray = approvedVendorIds.map(
          (vendor) => new Types.ObjectId(vendor._id as string),
        );

        if (approvedVendorIdsArray.length === 0) {
          // No verified vendors, return empty result
          return SerializeHttpResponse(
            {
              listings: [],
              pagination: {
                currentPage: page,
                totalPages: 0,
                totalItems: 0,
                itemsPerPage: limit,
                hasNextPage: false,
                hasPrevPage: false,
              },
            },
            HttpStatus.OK,
            LISTING_SUCCESS.LISTINGS_RETRIEVED,
          );
        }

        filter.vendorId = { $in: approvedVendorIdsArray };
      } else if (availableVendorIdsArray) {
        // Apply isAvailable and status filter for non-admin users
        filter.vendorId = { $in: availableVendorIdsArray };
      }

      // Handle favorites filter
      let favoriteListingIds: Types.ObjectId[] | null = null;
      if (favoritesOnly && userId) {
        const user = await this.userModel
          .findById(userId)
          .select('favorites')
          .lean();
        if (user && user.favorites && user.favorites.length > 0) {
          favoriteListingIds = user.favorites.map((id) => {
            if (id instanceof Types.ObjectId) {
              return id;
            }
            return new Types.ObjectId(String(id));
          });
          filter._id = { $in: favoriteListingIds };
        } else {
          // User has no favorites, return empty result
          return SerializeHttpResponse(
            {
              listings: [],
              pagination: {
                currentPage: page,
                totalPages: 0,
                totalItems: 0,
                itemsPerPage: limit,
                hasNextPage: false,
                hasPrevPage: false,
              },
            },
            HttpStatus.OK,
            LISTING_SUCCESS.LISTINGS_RETRIEVED,
          );
        }
      }

      const hasLocationFilter =
        latitude !== undefined &&
        longitude !== undefined &&
        radius !== undefined &&
        radius !== null &&
        !isNaN(Number(latitude)) &&
        !isNaN(Number(longitude)) &&
        !isNaN(Number(radius));

      if (hasLocationFilter) {
        // Convert miles to kilometers (for distance calculation)
        const radiusInKm = Number(radius) * 1.60934;

        const earthRadiusKm = 6371;
        const piOver180 = 0.017453292519943295; // Math.PI / 180

        // Use aggregation pipeline with Haversine formula for distance calculation
        const pipeline: any[] = [
          {
            $match: {
              ...filter,
              'location.latitude': { $exists: true, $ne: null },
              'location.longitude': { $exists: true, $ne: null },
            },
          },
          // Add $lookup to populate vendor BEFORE search filter
          {
            $lookup: {
              from: 'users',
              localField: 'vendorId',
              foreignField: '_id',
              as: 'vendor',
              pipeline: [
                {
                  $project: {
                    name: 1,
                    email: 1,
                    businessName: 1,
                    status: 1,
                    avatar: 1,
                    availability: 1,
                    isAvailable: 1,
                  },
                },
              ],
            },
          },
          // Unwind vendor array
          {
            $unwind: {
              path: '$vendor',
              preserveNullAndEmptyArrays: true,
            },
          },
        ];

        // Apply search filter AFTER $lookup to include vendor fields
        if (search) {
          const escapedSearch = this.escapeRegex(search);
          pipeline.push({
            $match: {
              $or: [
                { title: { $regex: escapedSearch, $options: 'i' } },
                { description: { $regex: escapedSearch, $options: 'i' } },
                { 'vendor.email': { $regex: escapedSearch, $options: 'i' } },
                { 'vendor.name': { $regex: escapedSearch, $options: 'i' } },
                {
                  'vendor.businessName': {
                    $regex: escapedSearch,
                    $options: 'i',
                  },
                },
              ],
            },
          });
        }

        // Calculate minPrice and maxPrice from perHeadPrices, or use rate
        // For sorting: use min for low-to-high, max for high-to-low
        pipeline.push({
          $addFields: {
            minPriceFromPerHead: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: {
                  $min: {
                    $map: {
                      input: { $objectToArray: '$perHeadPrices' },
                      as: 'item',
                      in: '$$item.v',
                    },
                  },
                },
                else: { $ifNull: ['$rate', 0] },
              },
            },
            maxPriceFromPerHead: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: {
                  $max: {
                    $map: {
                      input: { $objectToArray: '$perHeadPrices' },
                      as: 'item',
                      in: '$$item.v',
                    },
                  },
                },
                else: { $ifNull: ['$rate', 0] },
              },
            },
          },
        });

        // Set totalPrice based on sort direction: min for low-to-high, max for high-to-low
        // Determine which field to use based on sort direction
        const useMinForSort = sort === LISTING_SORT.PRICE_LOW_TO_HIGH;
        const priceFieldToUse = useMinForSort
          ? '$minPriceFromPerHead'
          : '$maxPriceFromPerHead';

        pipeline.push({
          $addFields: {
            totalPrice: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: priceFieldToUse,
                else: { $ifNull: ['$rate', 0] },
              },
            },
          },
        });

        // Apply price filter: check min for minPrice filter, max for maxPrice filter
        if (hasPriceFilter) {
          const priceMatch: any = {};
          if (minPrice !== undefined) {
            priceMatch.minPriceFromPerHead = { $gte: minPrice };
          }
          if (maxPrice !== undefined) {
            if (priceMatch.maxPriceFromPerHead) {
              priceMatch.maxPriceFromPerHead.$lte = maxPrice;
            } else {
              priceMatch.maxPriceFromPerHead = { $lte: maxPrice };
            }
          }
          pipeline.push({ $match: priceMatch });
        }

        // Add distance calculation stages
        pipeline.push(
          {
            $addFields: {
              // Convert to radians
              lat1Rad: {
                $multiply: ['$location.latitude', piOver180],
              },
              lon1Rad: {
                $multiply: ['$location.longitude', piOver180],
              },
              lat2Rad: { $multiply: [Number(latitude), piOver180] },
              lon2Rad: { $multiply: [Number(longitude), piOver180] },
            },
          },
          {
            $addFields: {
              // Calculate differences
              dLat: { $subtract: ['$lat2Rad', '$lat1Rad'] },
              dLon: { $subtract: ['$lon2Rad', '$lon1Rad'] },
            },
          },
          {
            $addFields: {
              // Haversine formula: a = sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)
              a: {
                $let: {
                  vars: {
                    calculatedA: {
                      $add: [
                        {
                          $pow: [
                            {
                              $sin: { $divide: ['$dLat', 2] },
                            },
                            2,
                          ],
                        },
                        {
                          $multiply: [
                            { $cos: '$lat1Rad' },
                            { $cos: '$lat2Rad' },
                            {
                              $pow: [
                                {
                                  $sin: { $divide: ['$dLon', 2] },
                                },
                                2,
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  },
                  in: {
                    $min: [1, { $max: [0, '$$calculatedA'] }],
                  },
                },
              },
            },
          },
          {
            $addFields: {
              // c = 2 * atan2(√a, √(1−a))
              c: {
                $multiply: [
                  2,
                  {
                    $atan2: [
                      { $sqrt: '$a' },
                      { $sqrt: { $subtract: [1, '$a'] } },
                    ],
                  },
                ],
              },
            },
          },
          {
            $addFields: {
              // distance = R * c (in kilometers)
              distance: {
                $multiply: [earthRadiusKm, '$c'],
              },
            },
          },
          {
            $match: {
              $and: [
                { distance: { $exists: true } },
                { distance: { $ne: null } },
                { distance: { $type: 'number' } },
                { distance: { $gte: 0 } },
                { distance: { $lte: radiusInKm } },
              ],
            },
          },
          {
            $project: {
              lat1Rad: 0,
              lon1Rad: 0,
              lat2Rad: 0,
              lon2Rad: 0,
              dLat: 0,
              dLon: 0,
              a: 0,
              c: 0,
              // distance field will be included automatically (all other fields pass through)
            },
          },
        );

        // Add sorting
        if (sortOption) {
          pipeline.push({ $sort: sortOption });
        }

        // Get total count for pagination (before skip/limit)
        const countPipeline = [...pipeline, { $count: 'total' }];
        console.log(
          'Executing count pipeline with',
          countPipeline.length,
          'stages',
        );
        let countResult;
        try {
          countResult = await this.listingModel.aggregate(countPipeline);
        } catch (countError) {
          console.error('Count pipeline error:', countError);
          console.error(
            'Count pipeline:',
            JSON.stringify(countPipeline, null, 2),
          );
          throw countError;
        }
        totalCount = countResult[0]?.total || 0;

        // Add pagination
        pipeline.push({ $skip: skip });
        pipeline.push({ $limit: limit });

        // Add $lookup to count total bookings for each listing
        pipeline.push({
          $lookup: {
            from: 'bookings',
            localField: '_id',
            foreignField: 'listingId',
            as: 'bookings',
          },
        });

        // Add totalBookings field with count and rename vendor to vendorId for API consistency
        pipeline.push({
          $addFields: {
            totalBookings: { $size: '$bookings' },
            vendorId: '$vendor',
          },
        });

        // Remove the bookings array and vendor field to keep response clean
        pipeline.push({
          $project: {
            bookings: 0,
            vendor: 0,
          },
        });

        // Execute aggregation
        console.log(
          'Executing aggregation pipeline with',
          pipeline.length,
          'stages',
        );
        let aggregationResult;
        try {
          aggregationResult = await this.listingModel.aggregate(pipeline);
        } catch (aggError) {
          console.error('Aggregation error:', aggError);
          console.error('Pipeline:', JSON.stringify(pipeline, null, 2));
          throw aggError;
        }

        // Log for debugging - remove after verification
        console.log(
          `Location filter applied. Found ${aggregationResult.length} listings within ${radius} miles.`,
        );
        if (aggregationResult.length > 0) {
          aggregationResult.forEach((listing: any) => {
            if (listing.distance) {
              console.log(
                `Listing ${listing._id}: distance=${listing.distance.toFixed(2)} km (${(listing.distance / 1.60934).toFixed(2)} miles)`,
              );
            }
          });
        }

        listings = aggregationResult;
      } else {
        // Standard query without location filtering - use aggregation for consistency
        const pipeline: any[] = [
          {
            $match: filter,
          },
        ];

        // Add $lookup to populate vendorId BEFORE search filter
        pipeline.push({
          $lookup: {
            from: 'users',
            localField: 'vendorId',
            foreignField: '_id',
            as: 'vendor',
            pipeline: [
              {
                $project: {
                  name: 1,
                  email: 1,
                  businessName: 1,
                  status: 1,
                  avatar: 1,
                  availability: 1,
                  isAvailable: 1,
                },
              },
            ],
          },
        });

        // Unwind vendor array
        pipeline.push({
          $unwind: {
            path: '$vendor',
            preserveNullAndEmptyArrays: true,
          },
        });

        // Apply search filter AFTER $lookup to include vendor fields
        if (search) {
          const escapedSearch = this.escapeRegex(search);
          pipeline.push({
            $match: {
              $or: [
                { title: { $regex: escapedSearch, $options: 'i' } },
                { description: { $regex: escapedSearch, $options: 'i' } },
                { 'vendor.email': { $regex: escapedSearch, $options: 'i' } },
                { 'vendor.name': { $regex: escapedSearch, $options: 'i' } },
                {
                  'vendor.businessName': {
                    $regex: escapedSearch,
                    $options: 'i',
                  },
                },
              ],
            },
          });
        }

        // Calculate minPrice and maxPrice from perHeadPrices, or use rate
        // For sorting: use min for low-to-high, max for high-to-low
        pipeline.push({
          $addFields: {
            minPriceFromPerHead: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: {
                  $min: {
                    $map: {
                      input: { $objectToArray: '$perHeadPrices' },
                      as: 'item',
                      in: '$$item.v',
                    },
                  },
                },
                else: { $ifNull: ['$rate', 0] },
              },
            },
            maxPriceFromPerHead: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: {
                  $max: {
                    $map: {
                      input: { $objectToArray: '$perHeadPrices' },
                      as: 'item',
                      in: '$$item.v',
                    },
                  },
                },
                else: { $ifNull: ['$rate', 0] },
              },
            },
          },
        });

        // Set totalPrice based on sort direction: min for low-to-high, max for high-to-low
        // Determine which field to use based on sort direction
        const useMinForSort = sort === LISTING_SORT.PRICE_LOW_TO_HIGH;
        const priceFieldToUse = useMinForSort
          ? '$minPriceFromPerHead'
          : '$maxPriceFromPerHead';

        pipeline.push({
          $addFields: {
            totalPrice: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $type: '$perHeadPrices' }, 'missing'] },
                    { $ne: ['$perHeadPrices', null] },
                    {
                      $gt: [
                        {
                          $size: {
                            $objectToArray: { $ifNull: ['$perHeadPrices', {}] },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
                then: priceFieldToUse,
                else: { $ifNull: ['$rate', 0] },
              },
            },
          },
        });

        // Apply price filter: check min for minPrice filter, max for maxPrice filter
        if (hasPriceFilter) {
          const priceMatch: any = {};
          if (minPrice !== undefined) {
            priceMatch.minPriceFromPerHead = { $gte: minPrice };
          }
          if (maxPrice !== undefined) {
            if (priceMatch.maxPriceFromPerHead) {
              priceMatch.maxPriceFromPerHead.$lte = maxPrice;
            } else {
              priceMatch.maxPriceFromPerHead = { $lte: maxPrice };
            }
          }
          pipeline.push({ $match: priceMatch });
        }

        // Add sorting
        pipeline.push({ $sort: sortOption });

        // Get total count for pagination using facet
        const countPipeline = [...pipeline, { $count: 'total' }];
        const countResult = await this.listingModel.aggregate(countPipeline);
        totalCount = countResult[0]?.total || 0;

        // Add pagination
        pipeline.push({ $skip: skip });
        pipeline.push({ $limit: limit });

        // Add $lookup to count total bookings for each listing
        pipeline.push({
          $lookup: {
            from: 'bookings',
            localField: '_id',
            foreignField: 'listingId',
            as: 'bookings',
          },
        });

        // Add totalBookings field with count and rename vendor to vendorId for API consistency
        pipeline.push({
          $addFields: {
            totalBookings: { $size: '$bookings' },
            vendorId: '$vendor',
          },
        });

        // Remove the bookings array and vendor field to keep response clean
        pipeline.push({
          $project: {
            bookings: 0,
            vendor: 0,
          },
        });

        // Execute aggregation
        listings = await this.listingModel.aggregate(pipeline);
      }
      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      // Add isFavorite field to each listing if userId is provided
      let userFavorites: Types.ObjectId[] = [];
      if (userId) {
        const user = await this.userModel
          .findById(userId)
          .select('favorites')
          .lean();
        if (user && user.favorites && user.favorites.length > 0) {
          userFavorites = user.favorites.map((id) => {
            if (id instanceof Types.ObjectId) {
              return id;
            }
            return new Types.ObjectId(String(id));
          });
        }
      }

      // Add isFavorite to each listing
      const listingsWithFavorite = listings.map((listing: any) => {
        const listingId = listing._id
          ? new Types.ObjectId(listing._id.toString())
          : new Types.ObjectId(listing.id?.toString() || '');
        const isFavorite = userFavorites.some(
          (favId) => favId.toString() === listingId.toString(),
        );
        return {
          ...listing,
          isFavorite,
        };
      });

      return SerializeHttpResponse(
        {
          listings: listingsWithFavorite,
          pagination: {
            currentPage: page,
            totalPages,
            totalItems: totalCount,
            itemsPerPage: limit,
            hasNextPage,
            hasPrevPage,
          },
        },
        HttpStatus.OK,
        LISTING_SUCCESS.LISTINGS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in findAll:', error);
      console.error(
        'Error details:',
        error instanceof Error ? error.message : String(error),
      );
      console.error(
        'Error stack:',
        error instanceof Error ? error.stack : 'No stack trace',
      );
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async toggleFavorite(listingId: string, userId: string) {
    try {
      // Verify listing exists
      const listing = await this.listingModel.findById(listingId);
      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          LISTING_ERRORS.LISTING_NOT_FOUND,
        );
      }

      // Get user's current favorites
      const user = await this.userModel.findById(userId);
      if (!user) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          'User not found',
        );
      }

      const listingObjectId = new Types.ObjectId(listingId);
      const favorites = user.favorites || [];
      const isFavorite = favorites.some(
        (favId) => favId.toString() === listingId,
      );

      let updatedUser;
      if (isFavorite) {
        // Remove from favorites
        updatedUser = await this.userModel.findByIdAndUpdate(
          userId,
          { $pull: { favorites: listingObjectId } },
          { new: true },
        );
        return SerializeHttpResponse(
          { isFavorite: false },
          HttpStatus.OK,
          LISTING_SUCCESS.FAVORITE_REMOVED,
        );
      } else {
        // Add to favorites
        updatedUser = await this.userModel.findByIdAndUpdate(
          userId,
          { $addToSet: { favorites: listingObjectId } },
          { new: true },
        );
        return SerializeHttpResponse(
          { isFavorite: true },
          HttpStatus.OK,
          LISTING_SUCCESS.FAVORITE_ADDED,
        );
      }
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.TOGGLE_FAVORITE_FAILED,
      );
    }
  }

  async findOne(id: string) {
    try {
      const listing = await this.listingModel
        .findOne({ _id: new Types.ObjectId(id), isDeleted: false })
        .populate(
          'vendorId',
          'name email businessName pinLocation phone avatar',
        )
        .lean();

      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          LISTING_ERRORS.LISTING_NOT_FOUND,
        );
      }

      return SerializeHttpResponse(
        listing,
        HttpStatus.OK,
        LISTING_SUCCESS.LISTING_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Check if the user has ever created a listing (includes deleted listings).
   */
  async hasCreatedListing(userId: string) {
    try {
      const count = await this.listingModel.countDocuments({
        vendorId: new Types.ObjectId(userId),
        // No isDeleted filter: count both isDeleted true and false
      });
      return SerializeHttpResponse(
        { hasCreatedListing: count > 0 },
        HttpStatus.OK,
        LISTING_SUCCESS.LISTING_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async findMyListings(vendorId: string, getListingsDto: GetListingsDto) {
    try {
      const {
        page = 1,
        limit = 10,
        listingType,
        category,
        search,
      } = getListingsDto;
      const skip = (page - 1) * limit;

      const filter: ListingFilter = {
        vendorId: new Types.ObjectId(vendorId),
        isDeleted: false,
      };

      if (listingType) {
        filter.listingType = listingType;
      }

      if (category) {
        filter.category = category;
      }

      if (search) {
        filter.$or = [
          { title: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } },
        ];
      }

      const listings = await this.listingModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      const totalCount = await this.listingModel.countDocuments(filter);
      const totalPages = Math.ceil(totalCount / limit);

      return SerializeHttpResponse(
        {
          listings,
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
        LISTING_SUCCESS.LISTINGS_RETRIEVED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.RETRIEVE_FAILED,
      );
    }
  }

  async update(
    id: string,
    vendorId: string,
    updateListingDto: UpdateListingDto,
  ) {
    try {
      const listing = await this.listingModel.findOne({
        _id: new Types.ObjectId(id),
        isDeleted: false,
      });

      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          LISTING_ERRORS.LISTING_NOT_FOUND,
        );
      }

      if (listing.vendorId.toString() !== vendorId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          LISTING_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }

      // Validate minimum and maximum hours only for perHour rate type
      const rateType = updateListingDto.rateType ?? listing.rateType;
      if (rateType === 'perHour') {
        const minHours = updateListingDto.minimumHours ?? listing.minimumHours;
        const maxHours = updateListingDto.maximumHours ?? listing.maximumHours;

        if (minHours && maxHours && minHours >= maxHours) {
          return SerializeHttpResponse(
            null,
            HttpStatus.BAD_REQUEST,
            LISTING_ERRORS.INVALID_MINIMUM_HOURS,
          );
        }
      }

      const updatedListing = await this.listingModel
        .findByIdAndUpdate(
          id,
          { $set: updateListingDto },
          { new: true, runValidators: true },
        )
        .lean();

      return SerializeHttpResponse(
        updatedListing,
        HttpStatus.OK,
        LISTING_SUCCESS.LISTING_UPDATED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.UPDATE_FAILED,
      );
    }
  }

  async remove(id: string, vendorId: string) {
    try {
      const listing = await this.listingModel.findOne({
        _id: new Types.ObjectId(id),
        isDeleted: false,
      });

      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          LISTING_ERRORS.LISTING_NOT_FOUND,
        );
      }

      if (listing.vendorId.toString() !== vendorId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          LISTING_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }

      await this.listingModel.findByIdAndUpdate(id, { isDeleted: true });

      return SerializeHttpResponse(
        null,
        HttpStatus.OK,
        LISTING_SUCCESS.LISTING_DELETED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.DELETE_FAILED,
      );
    }
  }

  async toggleStatus(id: string, vendorId: string) {
    try {
      const listing = await this.listingModel.findOne({
        _id: new Types.ObjectId(id),
        isDeleted: false,
      });

      if (!listing) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          LISTING_ERRORS.LISTING_NOT_FOUND,
        );
      }

      if (listing.vendorId.toString() !== vendorId) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          LISTING_ERRORS.UNAUTHORIZED_ACCESS,
        );
      }

      listing.isActive = !listing.isActive;
      await listing.save();

      return SerializeHttpResponse(
        { isActive: listing.isActive },
        HttpStatus.OK,
        LISTING_SUCCESS.LISTING_STATUS_UPDATED,
      );
    } catch (error) {
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        LISTING_ERRORS.UPDATE_FAILED,
      );
    }
  }
}
