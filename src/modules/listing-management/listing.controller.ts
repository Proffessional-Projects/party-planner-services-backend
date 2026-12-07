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
import { ListingService } from './listing.service';
import { CreateListingDto } from './dto/create-listing.dto';
import { UpdateListingDto } from './dto/update-listing.dto';
import { GetListingsDto } from './dto/get-listings.dto';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { LISTING_ROUTES } from './constants/routes';

@Controller(LISTING_ROUTES.BASE)
@ApiTags('Listing Management')
export class ListingController {
  constructor(private readonly listingService: ListingService) {}

  @Post(LISTING_ROUTES.CREATE)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a new listing',
    description:
      'Create a new service, equipment, or package listing (Vendor only)',
  })
  async create(
    @GetUser('id') vendorId: string,
    @Body() createListingDto: CreateListingDto,
    @Res() res: Response,
  ) {
    const response = await this.listingService.create(
      vendorId,
      createListingDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(LISTING_ROUTES.GET_ALL)
  @ApiOperation({
    summary: 'Get all listings',
    description: 'Retrieve all listings with optional filters',
  })
  async findAll(@Query() getListingsDto: GetListingsDto, @Res() res: Response) {
    const response = await this.listingService.findAll(
      getListingsDto,
      getListingsDto.userId,
    );
    return res.status(response.status).json(response);
  }

  @Get(LISTING_ROUTES.HAS_CREATED)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Check if user has created a listing',
    description:
      'Returns whether the authenticated user has ever created a listing (includes deleted listings)',
  })
  async hasCreatedListing(@GetUser('id') userId: string, @Res() res: Response) {
    const response = await this.listingService.hasCreatedListing(userId);
    return res.status(response.status).json(response);
  }

  @Get(LISTING_ROUTES.MY_LISTINGS)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get my listings',
    description: 'Retrieve all listings created by the authenticated vendor',
  })
  async findMyListings(
    @GetUser('id') vendorId: string,
    @Query() getListingsDto: GetListingsDto,
    @Res() res: Response,
  ) {
    const response = await this.listingService.findMyListings(
      vendorId,
      getListingsDto,
    );
    return res.status(response.status).json(response);
  }

  @Get(LISTING_ROUTES.GET_BY_ID)
  @ApiOperation({
    summary: 'Get listing by ID',
    description: 'Retrieve detailed information about a specific listing',
  })
  async findOne(@Param('id') id: string, @Res() res: Response) {
    const response = await this.listingService.findOne(id);
    return res.status(response.status).json(response);
  }

  @Patch(LISTING_ROUTES.UPDATE)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update a listing',
    description: 'Update an existing listing (only by the owner)',
  })
  async update(
    @Param('id') id: string,
    @GetUser('id') vendorId: string,
    @Body() updateListingDto: UpdateListingDto,
    @Res() res: Response,
  ) {
    const response = await this.listingService.update(
      id,
      vendorId,
      updateListingDto,
    );
    return res.status(response.status).json(response);
  }

  @Delete(LISTING_ROUTES.DELETE)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete a listing',
    description: 'Soft delete a listing (only by the owner)',
  })
  async remove(
    @Param('id') id: string,
    @GetUser('id') vendorId: string,
    @Res() res: Response,
  ) {
    const response = await this.listingService.remove(id, vendorId);
    return res.status(response.status).json(response);
  }

  @Patch(LISTING_ROUTES.TOGGLE_STATUS)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Toggle listing active status',
    description: 'Activate or deactivate a listing (only by the owner)',
  })
  async toggleStatus(
    @Param('id') id: string,
    @GetUser('id') vendorId: string,
    @Res() res: Response,
  ) {
    const response = await this.listingService.toggleStatus(id, vendorId);
    return res.status(response.status).json(response);
  }

  @Patch(LISTING_ROUTES.TOGGLE_FAVORITE)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Toggle favorite listing',
    description: 'Add or remove a listing from favorites',
  })
  async toggleFavorite(
    @Param('id') id: string,
    @GetUser('id') userId: string,
    @Res() res: Response,
  ) {
    const response = await this.listingService.toggleFavorite(id, userId);
    return res.status(response.status).json(response);
  }
}
