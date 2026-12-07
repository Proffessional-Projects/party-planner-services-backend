import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { Response } from 'express';
import { DisputeService } from './dispute.service';
import { CreateDisputeDto } from './dto/create-dispute.dto';
import {
  UpdateDisputeDto,
  ResolveDisputeDto,
  RefundDisputeDto,
} from './dto/update-dispute.dto';
import { GetDisputesDto } from './dto/get-disputes.dto';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { DISPUTE_ROUTES } from './constants/routes';

@Controller(DISPUTE_ROUTES.BASE)
@ApiTags('Disputes')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class DisputeController {
  constructor(private readonly disputeService: DisputeService) {}

  @Post(DISPUTE_ROUTES.CREATE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Create a new dispute',
    description:
      'Customer opens a dispute for a completed booking within the 2-day window. Comments are mandatory.',
  })
  async create(
    @GetUser('id') customerId: string,
    @Body() createDisputeDto: CreateDisputeDto,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.create(
      customerId,
      createDisputeDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(DISPUTE_ROUTES.CHECK_ELIGIBILITY)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Check dispute eligibility',
    description:
      'Check if a customer can open a dispute for a specific booking. Returns eligibility status and remaining time window.',
  })
  @ApiParam({
    name: 'bookingId',
    description: 'The booking ID to check eligibility for',
  })
  async checkEligibility(
    @GetUser('id') customerId: string,
    @Param('bookingId') bookingId: string,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.checkDisputeEligibility(
      customerId,
      bookingId,
    );
    return res.status(response.status).json(response);
  }

  @Get(DISPUTE_ROUTES.GET_ALL)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Get disputes',
    description:
      'Retrieve disputes based on user role: Customer sees their disputes, Vendor sees disputes on their bookings, Admin can see all and filter by vendorId or customerId. Supports status filtering, search, and sorting.',
  })
  async findDisputes(
    @GetUser('id') userId: string,
    @Query() getDisputesDto: GetDisputesDto,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.findDisputes(
      userId,
      getDisputesDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(DISPUTE_ROUTES.GET_BY_BOOKING)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Get dispute by booking ID',
    description: 'Retrieve dispute information for a specific booking',
  })
  @ApiParam({
    name: 'bookingId',
    description: 'The booking ID to get the dispute for',
  })
  async findByBookingId(
    @GetUser('id') userId: string,
    @Param('bookingId') bookingId: string,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.findByBookingId(
      userId,
      bookingId,
    );
    return res.status(response.status).json(response);
  }

  @Get(DISPUTE_ROUTES.GET_BY_ID)
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Get dispute by ID',
    description:
      'Retrieve detailed information about a specific dispute including booking details, involved users, and resolution status',
  })
  @ApiParam({
    name: 'id',
    description: 'The dispute ID',
  })
  async findOne(
    @GetUser('id') userId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.findOne(userId, id);
    return res.status(response.status).json(response);
  }

  @Patch(DISPUTE_ROUTES.UPDATE)
  @Roles(USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Update a dispute (Admin only)',
    description:
      'Admin can update dispute status and add notes. Cannot update resolved or refunded disputes.',
  })
  @ApiParam({
    name: 'id',
    description: 'The dispute ID to update',
  })
  async update(
    @GetUser('id') adminId: string,
    @Param('id') id: string,
    @Body() updateDisputeDto: UpdateDisputeDto,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.update(
      adminId,
      id,
      updateDisputeDto,
    );
    return res.status(response.status).json(response);
  }

  @Post(DISPUTE_ROUTES.RESOLVE)
  @Roles(USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Resolve a dispute (Admin only)',
    description:
      'Admin marks the dispute as resolved without refund. Customer and vendor will be notified.',
  })
  @ApiParam({
    name: 'id',
    description: 'The dispute ID to resolve',
  })
  async resolve(
    @GetUser('id') adminId: string,
    @Param('id') id: string,
    @Body() resolveDisputeDto: ResolveDisputeDto,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.resolve(
      adminId,
      id,
      resolveDisputeDto,
    );
    return res.status(response.status).json(response);
  }

  @Post(DISPUTE_ROUTES.REFUND)
  @Roles(USER_ROLES.ADMIN)
  @ApiOperation({
    summary: 'Refund a dispute (Admin only)',
    description:
      'Admin processes a refund for the customer. Can be partial or full refund. Payment will be refunded via Stripe.',
  })
  @ApiParam({
    name: 'id',
    description: 'The dispute ID to refund',
  })
  async refund(
    @GetUser('id') adminId: string,
    @Param('id') id: string,
    @Body() refundDisputeDto: RefundDisputeDto,
    @Res() res: Response,
  ) {
    const response = await this.disputeService.refund(
      adminId,
      id,
      refundDisputeDto,
    );
    return res.status(response.status).json(response);
  }
}
