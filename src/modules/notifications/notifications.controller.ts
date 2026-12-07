import {
  Controller,
  Sse,
  MessageEvent,
  Param,
  Get,
  Query,
  Res,
  UseGuards,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam } from '@nestjs/swagger';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { NotificationsService } from './notifications.service';
import { GetNotificationsDto } from './dto/get-notifications.dto';
import { NOTIFICATION_ROUTES } from './constants/routes';
import { GetUser } from 'src/decorator/user.decorator';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';

@Controller(NOTIFICATION_ROUTES.BASE)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // Each client connects here with their userId
  @Sse(NOTIFICATION_ROUTES.STREAM)
  stream(@Param('userId') userId: string): Observable<MessageEvent> {
    return this.notificationsService.subscribe(userId);
  }

  @Get(NOTIFICATION_ROUTES.USER)
  @UseGuards(JwtAuthGuard)
  async getUserNotifications(
    @GetUser('id') userId: string,
    @Query() getNotificationsDto: GetNotificationsDto,
    @Res() res: Response,
  ) {
    const { page = 1, limit = 10, isRead } = getNotificationsDto;
    const response = await this.notificationsService.getUserNotifications(
      userId,
      page,
      limit,
      isRead,
    );
    return res.status(response.status).json(response);
  }

  @Patch(NOTIFICATION_ROUTES.MARK_AS_READ)
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Mark a notification as read',
    description:
      'Marks a specific notification as read for the authenticated user',
  })
  @ApiParam({
    name: 'notificationId',
    description: 'The ID of the notification to mark as read',
    type: String,
  })
  async markNotificationAsRead(
    @GetUser('id') userId: string,
    @Param('notificationId') notificationId: string,
    @Res() res: Response,
  ) {
    const response = await this.notificationsService.markAsRead(
      userId,
      notificationId,
    );
    return res.status(response.status).json(response);
  }

  @Patch(NOTIFICATION_ROUTES.MARK_ALL_AS_READ)
  @UseGuards(JwtAuthGuard)
  async markAllNotificationsAsRead(
    @GetUser('id') userId: string,
    @Res() res: Response,
  ) {
    const response = await this.notificationsService.markAllAsRead(userId);
    return res.status(response.status).json(response);
  }

  @Get(NOTIFICATION_ROUTES.UNREAD_COUNT)
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get unread notifications count',
    description:
      'Returns the count of all unread notifications for the authenticated user',
  })
  async getUnreadCount(@GetUser('id') userId: string, @Res() res: Response) {
    const response = await this.notificationsService.getUnreadCount(userId);
    return res.status(response.status).json(response);
  }
}
