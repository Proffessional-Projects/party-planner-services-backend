import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { UpdateVendorStatusDto } from './dto/update-vendor-status.dto';
import { UpdateListingStatusDto } from './dto/update-listing-status.dto';
import { GetUsersQueryDto } from './dto/get-users-query.dto';
import { ADMIN_ROUTES } from './constants/routes';

@Controller(ADMIN_ROUTES.BASE)
@ApiTags('Admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get(ADMIN_ROUTES.USERS.LIST)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get all users with filters and search',
    description:
      'Retrieve all users from the database. Filter by role: ALL, CUSTOMER, VENDOR, or ADMIN. Use a single search field to find users by name, email, or business name. Filter vendors by status and availability.',
  })
  async getAllUsers(@Query() query: GetUsersQueryDto) {
    return this.adminService.getAllUsers(
      query.page || 1,
      query.limit || 10,
      query.filter || 'ALL',
      {
        search: query.search,
        status: query.status,
        isAvailableVendor: query.isAvailableVendor,
      },
    );
  }

  @Get(ADMIN_ROUTES.VENDORS.PENDING)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get pending vendor approval requests' })
  async getPendingVendors(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.getPendingVendors(page || 1, limit || 10);
  }

  @Patch(ADMIN_ROUTES.VENDORS.UPDATE_STATUS)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update vendor status',
    description:
      'Update vendor account status. Options: VERIFIED (approve), REJECTED (deny), SUSPENDED (suspend). An email notification will be sent to the vendor.',
  })
  async updateVendorStatus(
    @Param('id') vendorId: string,
    @Body() updateStatusDto: UpdateVendorStatusDto,
  ) {
    return this.adminService.updateVendorStatus(vendorId, updateStatusDto);
  }

  @Patch(ADMIN_ROUTES.LISTINGS.UPDATE_STATUS)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update listing status (APPROVED, SUSPENDED, REJECTED)',
  })
  async updateListingStatus(
    @Param('id') listingId: string,
    @Body() updateStatusDto: UpdateListingStatusDto,
  ) {
    return this.adminService.updateListingStatus(listingId, updateStatusDto);
  }

  @Get(ADMIN_ROUTES.DASHBOARD)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get admin dashboard analytics',
    description:
      'Retrieve platform-wide analytics including total users, active listings, active bookings, total revenue, and pending approvals',
  })
  async getDashboardAnalytics() {
    return this.adminService.getDashboardAnalytics();
  }
}
