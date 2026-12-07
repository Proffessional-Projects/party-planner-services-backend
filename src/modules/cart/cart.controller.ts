import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Delete,
  UseGuards,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { CartService } from './cart.service';
import { AddToCartDto } from './dto/add-to-cart.dto';
import { UpdateCartDto } from './dto/update-cart.dto';
import { BookAllDto } from './dto/book-all.dto';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { CART_ROUTES } from './constants/routes';

@Controller(CART_ROUTES.BASE)
@ApiTags('Cart')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Post(CART_ROUTES.ADD)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Add item to cart',
    description: 'Add a listing to the customer cart with booking details',
  })
  async addToCart(
    @GetUser('id') userId: string,
    @Body() addToCartDto: AddToCartDto,
    @Res() res: Response,
  ) {
    const response = await this.cartService.addToCart(userId, addToCartDto);
    return res.status(response.status).json(response);
  }

  @Get(CART_ROUTES.GET)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Get all cart items',
    description: 'Retrieve all items in the customer cart',
  })
  async getCart(@GetUser('id') userId: string, @Res() res: Response) {
    const response = await this.cartService.getCart(userId);
    return res.status(response.status).json(response);
  }

  @Get(CART_ROUTES.COUNT)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Get cart items count',
    description: 'Get the total number of items in the customer cart',
  })
  async getCartCount(@GetUser('id') userId: string, @Res() res: Response) {
    const response = await this.cartService.getCartCount(userId);
    return res.status(response.status).json(response);
  }

  @Get(CART_ROUTES.GET_SINGLE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Get single cart item',
    description: 'Retrieve detailed information of a single cart item',
  })
  async getCartItem(
    @GetUser('id') userId: string,
    @Param('cartId') cartId: string,
    @Res() res: Response,
  ) {
    const response = await this.cartService.getCartItem(userId, cartId);
    return res.status(response.status).json(response);
  }

  @Patch(CART_ROUTES.UPDATE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Update cart item',
    description: 'Update booking details of a cart item',
  })
  async updateCartItem(
    @GetUser('id') userId: string,
    @Param('cartId') cartId: string,
    @Body() updateCartDto: UpdateCartDto,
    @Res() res: Response,
  ) {
    const response = await this.cartService.updateCartItem(
      userId,
      cartId,
      updateCartDto,
    );
    return res.status(response.status).json(response);
  }

  @Delete(CART_ROUTES.REMOVE)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Remove item from cart',
    description: 'Remove a cart item from the customer cart',
  })
  async removeFromCart(
    @GetUser('id') userId: string,
    @Param('cartId') cartId: string,
    @Res() res: Response,
  ) {
    const response = await this.cartService.removeFromCart(userId, cartId);
    return res.status(response.status).json(response);
  }

  @Post(CART_ROUTES.BOOK_ALL)
  @Roles(USER_ROLES.CUSTOMER)
  @ApiOperation({
    summary: 'Book all items in cart',
    description:
      'Create bookings for all items in the cart and remove them from cart upon success',
  })
  async bookAll(
    @GetUser('id') userId: string,
    @Body() bookAllDto: BookAllDto,
    @Res() res: Response,
  ) {
    const response = await this.cartService.bookAll(userId, bookAllDto);
    return res.status(response.status).json(response);
  }
}
