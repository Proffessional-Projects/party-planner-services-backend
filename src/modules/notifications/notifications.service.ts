import { Model, Types } from 'mongoose';
import { Subject, Observable } from 'rxjs';
import { InjectModel } from '@nestjs/mongoose';
import { Injectable, OnModuleDestroy, HttpStatus } from '@nestjs/common';
import { SerializeHttpResponse } from 'src/utils/serializer';
import {
  Notification,
  NotificationDocument,
} from 'src/modules/notifications/schemas/notification.schema';
import {
  NotificationReadStatus,
  NotificationReadStatusDocument,
} from 'src/modules/notifications/schemas/notification-read-status.schema';
import { NOTIFICATION_SUCCESS } from './constants/success';
import { NOTIFICATION_ERRORS } from './constants/errors';
import { User, UserDocument } from '../user/user.schema';
import { USER_ROLES } from 'src/constants/user.constant';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  // Map of userId -> Subject
  private clients = new Map<string, Subject<MessageEvent>>();

  constructor(
    @InjectModel(Notification.name)
    private notificationModel: Model<NotificationDocument>,
    @InjectModel(NotificationReadStatus.name)
    private notificationReadStatusModel: Model<NotificationReadStatusDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  subscribe(userId: string): Observable<MessageEvent> {
    if (!this.clients.has(userId)) {
      this.clients.set(userId, new Subject<MessageEvent>());
    }

    const subject = this.clients.get(userId)!;

    // Clean up if user disconnects
    return new Observable<MessageEvent>((observer) => {
      const subscription = subject.subscribe(observer);

      return () => {
        subscription.unsubscribe();
        this.clients.delete(userId);
      };
    });
  }

  async sendToUser(
    userId: string,
    data: {
      type: string;
      title?: string;
      message: string;
      data?: Record<string, unknown>;
    },
  ) {
    try {
      const notification = new this.notificationModel({
        userId: new Types.ObjectId(userId),
        type: data.type,
        title: data.title || this.getDefaultTitle(data.type),
        message: data.message,
        data: data.data || {},
      });

      const savedNotification = await notification.save();

      const notificationIdForReadStatus =
        savedNotification._id instanceof Types.ObjectId
          ? savedNotification._id
          : new Types.ObjectId(String(savedNotification._id));

      const existingReadStatus = await this.notificationReadStatusModel.findOne(
        {
          userId: new Types.ObjectId(userId),
          notificationId: notificationIdForReadStatus,
        },
      );

      if (!existingReadStatus) {
        const readStatus = new this.notificationReadStatusModel({
          userId: new Types.ObjectId(userId),
          notificationId: notificationIdForReadStatus,
          isRead: false,
          readAt: null,
        });

        await readStatus.save();
      }

      const subject = this.clients.get(userId);
      if (subject) {
        const notificationIdString =
          savedNotification._id instanceof Types.ObjectId
            ? savedNotification._id.toString()
            : String(savedNotification._id);
        subject.next({
          data: {
            ...data,
            notificationId: notificationIdString,
            createdAt: savedNotification.createdAt,
          },
        } as MessageEvent);
      }

      return savedNotification;
    } catch (error) {
      console.error('Error sending notification:', error);
      const subject = this.clients.get(userId);
      if (subject) {
        subject.next({ data } as MessageEvent);
      }
    }
  }

  broadcast(data: any) {
    for (const subject of this.clients.values()) {
      subject.next({ data } as MessageEvent);
    }
  }

  /**
   * Send notification to all admin users
   * @param data - Notification data including type, title, message, and optional data
   */
  async sendToAllAdmins(data: {
    type: string;
    title?: string;
    message: string;
    data?: Record<string, unknown>;
  }) {
    try {
      // Find all admin users
      const admins = await this.userModel
        .find({ role: USER_ROLES.ADMIN })
        .select('_id')
        .lean();

      if (!admins || admins.length === 0) {
        console.warn('No admin users found to send notifications');
        return;
      }

      // Send notification to each admin
      const notificationPromises = admins.map((admin) =>
        this.sendToUser(admin._id.toString(), data),
      );

      await Promise.all(notificationPromises);

      console.log(
        `Successfully sent notifications to ${admins.length} admin(s)`,
      );
    } catch (error) {
      console.error('Error sending notifications to admins:', error);
      // Don't throw error to avoid breaking the main flow
    }
  }

  async markAsRead(userId: string, notificationId: string) {
    try {
      const userIdObjectId = new Types.ObjectId(userId);
      const notificationIdObjectId = new Types.ObjectId(notificationId);

      const notification = await this.notificationModel.findById(
        notificationIdObjectId,
      );

      if (!notification) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          NOTIFICATION_ERRORS.NOTIFICATION_NOT_FOUND,
        );
      }

      if (
        notification.userId instanceof Types.ObjectId
          ? !notification.userId.equals(userIdObjectId)
          : String(notification.userId) !== userId
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.FORBIDDEN,
          NOTIFICATION_ERRORS.NOTIFICATION_NOT_FOUND,
        );
      }

      const readStatus =
        await this.notificationReadStatusModel.findOneAndUpdate(
          {
            userId: userIdObjectId,
            notificationId: notificationIdObjectId,
          },
          {
            isRead: true,
            readAt: new Date(),
          },
          { new: true, upsert: true },
        );

      return SerializeHttpResponse(
        {
          notificationId,
          isRead: readStatus.isRead,
          readAt: readStatus.readAt,
        },
        HttpStatus.OK,
        NOTIFICATION_SUCCESS.NOTIFICATION_MARKED_AS_READ,
      );
    } catch (error) {
      console.error('Error marking notification as read:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        NOTIFICATION_ERRORS.MARK_AS_READ_FAILED,
      );
    }
  }

  async markAllAsRead(userId: string) {
    try {
      const result = await this.notificationReadStatusModel.updateMany(
        {
          userId: new Types.ObjectId(userId),
          isRead: false,
        },
        {
          isRead: true,
          readAt: new Date(),
        },
      );

      return SerializeHttpResponse(
        {
          modifiedCount: result.modifiedCount,
          matchedCount: result.matchedCount,
        },
        HttpStatus.OK,
        NOTIFICATION_SUCCESS.ALL_NOTIFICATIONS_MARKED_AS_READ,
      );
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        NOTIFICATION_ERRORS.MARK_AS_READ_FAILED,
      );
    }
  }

  async getUserNotifications(
    userId: string,
    page: number = 1,
    limit: number = 10,
    isRead?: boolean,
  ) {
    try {
      const skip = (page - 1) * limit;
      const userIdObjectId = new Types.ObjectId(userId);

      const notifications = await this.notificationModel
        .find({
          userId: userIdObjectId,
          isDeleted: false,
        })
        .sort({ createdAt: -1 })
        .lean();

      const notificationIds = notifications.map((n) => {
        return n._id instanceof Types.ObjectId
          ? n._id
          : new Types.ObjectId(n._id as string);
      });

      const readStatuses = await this.notificationReadStatusModel
        .find({
          userId: userIdObjectId,
          notificationId: { $in: notificationIds },
        })
        .lean();

      const readStatusMap = new Map(
        readStatuses.map((rs) => {
          const notificationIdString =
            rs.notificationId instanceof Types.ObjectId
              ? rs.notificationId.toString()
              : String(rs.notificationId);
          return [
            notificationIdString,
            {
              isRead: rs.isRead,
              readAt: rs.readAt,
            },
          ];
        }),
      );

      let notificationsWithReadStatus = notifications.map((notification) => {
        const notificationIdString =
          notification._id instanceof Types.ObjectId
            ? notification._id.toString()
            : (notification._id as string);
        const readStatus = readStatusMap.get(notificationIdString);
        return {
          ...notification,
          isRead: readStatus?.isRead || false,
          readAt: readStatus?.readAt || null,
        };
      });

      if (typeof isRead === 'boolean') {
        notificationsWithReadStatus = notificationsWithReadStatus.filter(
          (notification) => notification.isRead === isRead,
        );
      }

      const totalCount = notificationsWithReadStatus.length;
      const paginatedNotifications = notificationsWithReadStatus.slice(
        skip,
        skip + limit,
      );

      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      return SerializeHttpResponse(
        {
          notifications: paginatedNotifications,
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
        NOTIFICATION_SUCCESS.NOTIFICATIONS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error getting user notifications:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        NOTIFICATION_ERRORS.NOTIFICATIONS_RETRIEVE_FAILED,
      );
    }
  }

  async getUnreadCount(userId: string) {
    try {
      const count = await this.notificationReadStatusModel.countDocuments({
        userId: new Types.ObjectId(userId),
        isRead: false,
      });

      return SerializeHttpResponse(
        {
          userId,
          unreadCount: count,
        },
        HttpStatus.OK,
        NOTIFICATION_SUCCESS.UNREAD_COUNT_RETRIEVED,
      );
    } catch (error) {
      console.error('Error getting unread count:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        NOTIFICATION_ERRORS.UNREAD_COUNT_FAILED,
      );
    }
  }

  private getDefaultTitle(type: string): string {
    const titleMap: Record<string, string> = {
      booking_cancelled: 'Booking Cancelled',
      booking_confirmed: 'Booking Confirmed',
      booking_reminder: 'Booking Reminder',
    };

    return titleMap[type] || 'Notification';
  }

  onModuleDestroy() {
    for (const subject of this.clients.values()) {
      subject.complete();
    }
    this.clients.clear();
  }
}
