import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { BookingService } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { GetBookingsDto } from './dto/get-bookings.dto';
import { GetMonthBookingsDto } from './dto/get-month-bookings.dto';
import { CreateBookingCheckoutDto } from './dto/create-booking-checkout.dto';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { BOOKING_ROUTES } from './constants/routes';

@Controller(BOOKING_ROUTES.BASE)
@ApiTags('Bookings')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post(BOOKING_ROUTES.CREATE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Create a new booking',
    description: 'Customer creates a booking request for a vendor',
  })
  async create(
    @GetUser('id') customerId: string,
    @Body() createBookingDto: CreateBookingDto,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.create(
      customerId,
      createBookingDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(BOOKING_ROUTES.GET_ALL)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Get bookings',
    description:
      'Retrieve bookings based on user role: Customer sees their bookings, Vendor sees their bookings, Admin can filter by vendorId or customerId. Supports date filtering, search (by listing title and description), sorting options (Most Urgent, Newest, Oldest, Highest Price, Lowest Price, Status Priority), and excludeNewRequests filter to exclude new requests bookings',
  })
  async findBookings(
    @GetUser('id') userId: string,
    @Query() getBookingsDto: GetBookingsDto,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.findBookings(
      userId,
      getBookingsDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(BOOKING_ROUTES.GET_MONTH_WISE)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR)
  @ApiOperation({
    summary: 'Get month-wise bookings',
    description:
      'Retrieve all bookings for a specific month and year. Customers see their bookings, Vendors see their bookings.',
  })
  async findMonthWiseBookings(
    @GetUser('id') userId: string,
    @Query() getMonthBookingsDto: GetMonthBookingsDto,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.findMonthWiseBookings(
      userId,
      getMonthBookingsDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(BOOKING_ROUTES.GET_BY_ID)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Get booking by ID',
    description: 'Retrieve detailed information about a specific booking',
  })
  async findOne(@Param('id') id: string, @Res() res: Response) {
    const response = await this.bookingService.findOne(id);
    return res.status(response.status).json(response);
  }

  @Patch(BOOKING_ROUTES.UPDATE)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR)
  @ApiOperation({
    summary: 'Update a booking',
    description:
      'Update an existing booking (only by the customer who created it)',
  })
  async update(
    @Param('id') id: string,
    @GetUser('id') customerId: string,
    @Body() updateBookingDto: UpdateBookingDto,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.update(
      id,
      customerId,
      updateBookingDto,
    );
    return res.status(response.status).json(response);
  }

  @Delete(BOOKING_ROUTES.DELETE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Delete a booking',
    description: 'Delete a booking (only by the customer who created it)',
  })
  async remove(
    @Param('id') id: string,
    @GetUser('id') customerId: string,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.remove(id, customerId);
    return res.status(response.status).json(response);
  }

  @Post(BOOKING_ROUTES.CREATE_CHECKOUT)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Create Stripe checkout session for booking payment',
    description:
      'Creates a Stripe checkout session and returns the URL to redirect the customer for payment',
  })
  async createCheckoutSession(
    @GetUser('id') customerId: string,
    @Body() createCheckoutDto: CreateBookingCheckoutDto,
    @Res() res: Response,
  ) {
    const response = await this.bookingService.createCheckoutSession(
      customerId,
      createCheckoutDto,
    );
    return res.status(response.status).json(response);
  }
}
