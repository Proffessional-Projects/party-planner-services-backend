import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  HttpStatus,
} from '@nestjs/common';
import { UserService } from './user.service';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { USER_ROLES } from 'src/constants/user.constant';
import {
  CreateUserDto,
  UpdateUserDto,
  ChangeEmailDto,
  SetAvailabilityDto,
  ToggleAvailabilityDto,
} from './dto/user.dto';
import { GetOrganizationId } from 'src/decorator/organization.decorator';
import { SerializeHttpResponse } from 'src/utils/serializer';

@Controller('users')
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.userService.create(createUserDto);
  }

  @Get()
  @Roles(USER_ROLES.ADMIN)
  findAll() {
    return this.userService.findAll();
  }

  @Get('all')
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.ADMIN, USER_ROLES.VENDOR)
  findAllUsers(@GetOrganizationId() organizationId: string) {
    return this.userService.findAllUsers(organizationId);
  }

  @Get('availability')
  @Roles(USER_ROLES.VENDOR)
  getAvailability(@GetUser('id') userId: string) {
    return this.userService.getAvailability(userId);
  }

  @Get('me')
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.ADMIN, USER_ROLES.VENDOR)
  @ApiOperation({ summary: 'Get current logged-in user profile' })
  async getCurrentUser(@GetUser('id') userId: string) {
    return this.userService.findOne(userId);
  }

  @Get(':id')
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.ADMIN, USER_ROLES.VENDOR)
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
  }

  @Patch('me')
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.ADMIN, USER_ROLES.VENDOR)
  @ApiOperation({ summary: 'Update current logged-in user profile' })
  async updateCurrentUser(
    @GetUser('id') userId: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.userService.update(userId, updateUserDto);
  }

  @Patch('change-email')
  changeEmail(
    @GetUser('id') userId: string,
    @Body() changeEmailDto: ChangeEmailDto,
  ) {
    return this.userService.changeEmail(userId, changeEmailDto);
  }

  @Patch('availability/toggle')
  @Roles(USER_ROLES.VENDOR)
  toggleAvailability(
    @GetUser('id') userId: string,
    @Body() toggleAvailabilityDto: ToggleAvailabilityDto,
  ) {
    return this.userService.toggleAvailability(userId, toggleAvailabilityDto);
  }

  @Patch('availability/time-slots')
  @Roles(USER_ROLES.VENDOR)
  setAvailability(
    @GetUser('id') userId: string,
    @Body() setAvailabilityDto: SetAvailabilityDto,
  ) {
    return this.userService.setAvailability(userId, setAvailabilityDto);
  }

  @Patch(':id')
  @Roles(USER_ROLES.ADMIN)
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.userService.update(id, updateUserDto);
  }

  @Delete(':id')
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR)
  remove(@Param('id') id: string) {
    return this.userService.remove(id);
  }
}
