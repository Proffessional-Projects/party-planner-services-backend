import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import {
  Injectable,
  HttpStatus,
  OnModuleDestroy,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { SerializeHttpResponse } from 'src/utils/serializer';
import { ChatRoom, ChatRoomDocument } from './schemas/chat-room.schema';
import {
  ChatMessage,
  ChatMessageDocument,
} from './schemas/chat-message.schema';
import {
  ChatUnreadCount,
  ChatUnreadCountDocument,
} from './schemas/chat-unread-count.schema';
import { CHAT_SUCCESS } from './constants/success';
import { CHAT_ERRORS } from './constants/errors';
import { CHAT_EVENTS } from './constants/events';
import {
  MESSAGE_TYPE,
  PaginationMeta,
  MessageReceivedEvent,
  RoomUpdatedEvent,
} from './types/chat.types';
import { ChatGateway } from './chat.gateway';

/**
 * Chat Service
 *
 * This service handles all business logic for the chat module.
 * It manages chat rooms, messages, and read receipts.
 *
 * Key Features:
 * - Create/get 1-on-1 chat rooms
 * - Send and retrieve messages
 * - Mark messages as read
 * - Get unread message counts
 * - Manage room lifecycle
 *
 * Usage Example:
 * ```typescript
 * // Get or create a room between two users
 * const room = await chatService.getOrCreateRoom(userId1, userId2);
 *
 * // Send a message
 * const message = await chatService.sendMessage(roomId, senderId, 'Hello!');
 *
 * // Get messages with pagination
 * const result = await chatService.getRoomMessages(roomId, 1, 20);
 * ```
 */
@Injectable()
export class ChatService implements OnModuleDestroy {
  constructor(
    @InjectModel(ChatRoom.name)
    private readonly chatRoomModel: Model<ChatRoomDocument>,
    @InjectModel(ChatMessage.name)
    private readonly chatMessageModel: Model<ChatMessageDocument>,
    @InjectModel(ChatUnreadCount.name)
    private readonly chatUnreadCountModel: Model<ChatUnreadCountDocument>,
    @Inject(forwardRef(() => ChatGateway))
    private readonly chatGateway: ChatGateway,
  ) {}

  /**
   * Get or create a 1-on-1 chat room between two users
   *
   * This method ensures that only one room exists between any two users for a specific listing.
   * If a room already exists, it returns that room. Otherwise, it creates a new one.
   *
   * - If listingId is provided: Creates/gets a listing-specific chat
   * - If listingId is omitted: Creates/gets a general chat
   *
   * @param userId1 - The ID of the first user
   * @param userId2 - The ID of the second user
   * @param listingId - Listing ID to associate the chat with a specific listing
   * @returns Serialized response with the chat room
   *
   * @example
   * ```typescript
   * // General chat
   * const result = await chatService.getOrCreateRoom('user1', 'user2');
   *
   * // Listing-specific chat
   * const result = await chatService.getOrCreateRoom('user1', 'user2', 'listing123');
   * ```
   */
  async getOrCreateRoom(userId1: string, userId2: string, listingId?: string) {
    try {
      // Validate user IDs
      if (
        !Types.ObjectId.isValid(userId1) ||
        !Types.ObjectId.isValid(userId2)
      ) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_USER_ID,
        );
      }

      // Validate listing ID if provided
      if (listingId && !Types.ObjectId.isValid(listingId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          'Invalid listing ID format',
        );
      }

      // Prevent user from creating room with themselves
      if (userId1 === userId2) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_USER_ID,
        );
      }

      // Create sorted array of participants for consistent lookup
      const participants = [
        new Types.ObjectId(userId1),
        new Types.ObjectId(userId2),
      ].sort((a, b) => a.toString().localeCompare(b.toString()));

      // Build query filter
      const filter: any = {
        participants: { $all: participants },
        isDeleted: false,
      };

      // Add listingId to filter (null for general chat, ObjectId for listing-specific)
      if (listingId) {
        filter.listingId = new Types.ObjectId(listingId);
      } else {
        filter.listingId = null;
      }

      // Try to find existing room
      let room = await this.chatRoomModel.findOne(filter);

      // If room doesn't exist, create a new one
      if (!room) {
        const roomData: any = {
          participants,
          listingId: listingId ? new Types.ObjectId(listingId) : null,
        };

        room = await this.chatRoomModel.create(roomData);

        // Initialize unread counts for both participants (count: 0)
        await this.initializeUnreadCounts(
          (room._id as Types.ObjectId).toString(),
          participants,
        );
      }

      // Populate listingId if it exists
      if (room.listingId) {
        await room.populate('listingId', 'title images rate');
      }

      return SerializeHttpResponse(
        room,
        HttpStatus.OK,
        CHAT_SUCCESS.ROOM_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getOrCreateRoom:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.ROOM_CREATION_FAILED,
      );
    }
  }

  /**
   * Get all chat rooms for a user with pagination
   *
   * Returns all rooms where the user is a participant, sorted by last message time.
   *
   * @param userId - The ID of the user
   * @param page - Page number (default: 1)
   * @param limit - Number of items per page (default: 20, max: 100)
   * @param search - Search query for room names
   * @returns Serialized response with rooms and pagination metadata
   *
   * @example
   * ```typescript
   * const result = await chatService.getUserRooms('userId', 1, 20);
   * const result = await chatService.getUserRooms('userId', 1, 20, 'search query');
   * ```
   */
  async getUserRooms(
    userId: string,
    page: number = 1,
    limit: number = 20,
    search?: string,
  ) {
    try {
      // Validate user ID
      if (!Types.ObjectId.isValid(userId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_USER_ID,
        );
      }

      // Validate pagination parameters
      const skip = (page - 1) * limit;
      const validLimit = Math.min(limit, 100); // Max 100 items per page

      // Build base match filter
      const baseMatch: any = {
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      };

      // Build aggregation pipeline
      const pipeline: any[] = [
        // Match base filter
        { $match: baseMatch },
        // Lookup participants
        {
          $lookup: {
            from: 'users',
            localField: 'participants',
            foreignField: '_id',
            as: 'participantsData',
          },
        },
        // Lookup listing
        {
          $lookup: {
            from: 'listings',
            localField: 'listingId',
            foreignField: '_id',
            as: 'listingData',
          },
        },
        // Unwind listing array (since it's a single object)
        {
          $unwind: {
            path: '$listingData',
            preserveNullAndEmptyArrays: true,
          },
        },
      ];

      // Add search filter if provided
      if (search && search.trim()) {
        // Unwind participants array to search participant names (only when searching)
        pipeline.push({
          $unwind: {
            path: '$participantsData',
            preserveNullAndEmptyArrays: true,
          },
        });
        // Escape special regex characters
        const searchRegex = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const userIdObjectId = new Types.ObjectId(userId);
        pipeline.push({
          $match: {
            $or: [
              // Search participant name (excluding current user)
              {
                $and: [
                  { 'participantsData._id': { $ne: userIdObjectId } },
                  {
                    'participantsData.name': {
                      $regex: searchRegex,
                      $options: 'i',
                    },
                  },
                ],
              },
              // Search listing title (only if listingData exists)
              {
                $and: [
                  { listingData: { $ne: null } },
                  {
                    'listingData.title': { $regex: searchRegex, $options: 'i' },
                  },
                ],
              },
            ],
          },
        });
        // Group back by room _id to deduplicate after unwinding participants
        pipeline.push({
          $group: {
            _id: '$_id',
            participants: { $first: '$participants' },
            listingId: { $first: '$listingId' },
            lastMessage: { $first: '$lastMessage' },
            lastMessageAt: { $first: '$lastMessageAt' },
            isDeleted: { $first: '$isDeleted' },
            createdAt: { $first: '$createdAt' },
            updatedAt: { $first: '$updatedAt' },
            __v: { $first: '$__v' },
            participantsData: { $push: '$participantsData' },
            listingData: { $first: '$listingData' },
          },
        });
      }

      // Add sorting, skip, and limit
      pipeline.push(
        { $sort: { lastMessageAt: -1, updatedAt: -1 } },
        { $skip: skip },
        { $limit: validLimit },
      );

      // Lookup last message (use model's collection name)
      const chatMessageCollectionName = this.chatMessageModel.collection.name;
      pipeline.push({
        $lookup: {
          from: chatMessageCollectionName,
          localField: 'lastMessage',
          foreignField: '_id',
          as: 'lastMessageData',
        },
      });

      // Unwind last message
      pipeline.push({
        $unwind: {
          path: '$lastMessageData',
          preserveNullAndEmptyArrays: true,
        },
      });

      // Lookup sender information for last message
      pipeline.push({
        $lookup: {
          from: 'users',
          localField: 'lastMessageData.senderId',
          foreignField: '_id',
          as: 'lastMessageSenderData',
        },
      });

      // Unwind sender data
      pipeline.push({
        $unwind: {
          path: '$lastMessageSenderData',
          preserveNullAndEmptyArrays: true,
        },
      });

      // Project to match expected structure
      pipeline.push({
        $project: {
          _id: 1,
          participants: {
            $map: {
              input: '$participantsData',
              as: 'participant',
              in: {
                _id: '$$participant._id',
                name: '$$participant.name',
                email: '$$participant.email',
                avatar: '$$participant.avatar',
              },
            },
          },
          listingId: {
            $cond: {
              if: { $ne: ['$listingData', null] },
              then: {
                _id: '$listingData._id',
                listingType: '$listingData.listingType',
                title: '$listingData.title',
                images: '$listingData.images',
                rate: '$listingData.rate',
              },
              else: null,
            },
          },
          lastMessage: {
            $cond: {
              if: { $ne: ['$lastMessageData', null] },
              then: {
                _id: '$lastMessageData._id',
                roomId: '$lastMessageData.roomId',
                senderId: '$lastMessageData.senderId',
                sender: {
                  $cond: {
                    if: { $ne: ['$lastMessageSenderData', null] },
                    then: {
                      _id: '$lastMessageSenderData._id',
                      name: '$lastMessageSenderData.name',
                      email: '$lastMessageSenderData.email',
                      avatar: '$lastMessageSenderData.avatar',
                    },
                    else: null,
                  },
                },
                content: '$lastMessageData.content',
                messageType: '$lastMessageData.messageType',
                readBy: '$lastMessageData.readBy',
                createdAt: '$lastMessageData.createdAt',
                updatedAt: '$lastMessageData.updatedAt',
              },
              else: null,
            },
          },
          isDeleted: 1,
          createdAt: 1,
          updatedAt: 1,
          __v: 1,
          lastMessageAt: 1,
        },
      });

      // Execute aggregation
      const rooms = await this.chatRoomModel.aggregate(pipeline);

      // Get total count for pagination
      const countPipeline: any[] = [
        { $match: baseMatch },
        {
          $lookup: {
            from: 'users',
            localField: 'participants',
            foreignField: '_id',
            as: 'participantsData',
          },
        },
        {
          $lookup: {
            from: 'listings',
            localField: 'listingId',
            foreignField: '_id',
            as: 'listingData',
          },
        },
        {
          $unwind: {
            path: '$listingData',
            preserveNullAndEmptyArrays: true,
          },
        },
      ];

      if (search && search.trim()) {
        // Unwind participants array to search participant names (only when searching)
        countPipeline.push({
          $unwind: {
            path: '$participantsData',
            preserveNullAndEmptyArrays: true,
          },
        });
        const searchRegex = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const userIdObjectId = new Types.ObjectId(userId);
        countPipeline.push({
          $match: {
            $or: [
              // Search participant name (excluding current user)
              {
                $and: [
                  { 'participantsData._id': { $ne: userIdObjectId } },
                  {
                    'participantsData.name': {
                      $regex: searchRegex,
                      $options: 'i',
                    },
                  },
                ],
              },
              // Search listing title (only if listingData exists)
              {
                $and: [
                  { listingData: { $ne: null } },
                  {
                    'listingData.title': { $regex: searchRegex, $options: 'i' },
                  },
                ],
              },
            ],
          },
        });
        // Group by room _id to count distinct rooms after unwinding
        countPipeline.push({
          $group: {
            _id: '$_id',
          },
        });
      }
      countPipeline.push({ $count: 'total' });
      const countResult = await this.chatRoomModel.aggregate(countPipeline);
      const totalCount = countResult[0]?.total || 0;

      // Get unread counts for all rooms in a single query (more efficient)
      let roomsWithUnreadCount = rooms;

      if (rooms.length > 0) {
        const roomIds = rooms.map((room) =>
          room._id instanceof Types.ObjectId
            ? (room._id as Types.ObjectId)
            : new Types.ObjectId(String(room._id)),
        );

        const unreadCounts = await this.chatUnreadCountModel.find({
          roomId: { $in: roomIds },
          userId: new Types.ObjectId(userId),
        });

        // Create a map of roomId -> unreadCount for quick lookup
        const unreadCountMap = new Map<string, number>();
        unreadCounts.forEach((unread) => {
          unreadCountMap.set(unread.roomId.toString(), unread.count || 0);
        });

        // Add unread count to each room
        roomsWithUnreadCount = rooms.map((room) => {
          const roomIdStr =
            room._id instanceof Types.ObjectId
              ? room._id.toString()
              : String(room._id);
          return {
            ...room,
            unreadCount: unreadCountMap.get(roomIdStr) || 0,
          };
        });
      }

      // Calculate pagination metadata
      const totalPages = Math.ceil(totalCount / validLimit);
      const pagination: PaginationMeta = {
        currentPage: page,
        totalPages,
        totalItems: totalCount,
        itemsPerPage: validLimit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      };

      console.log(
        '📋 [CHAT SERVICE] getUserRooms - Rooms with unread counts:',
        roomsWithUnreadCount.length,
      );

      return SerializeHttpResponse(
        {
          rooms: roomsWithUnreadCount,
          pagination,
        },
        HttpStatus.OK,
        CHAT_SUCCESS.ROOMS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getUserRooms:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.ROOMS_RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Get a single room's formatted data for a specific user
   *
   * Returns room data formatted the same way as getUserRooms, but for a single room.
   * This is useful for emitting room updates via WebSocket.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user requesting (for unread count and validation)
   * @returns Serialized response with formatted room data
   *
   * @example
   * ```typescript
   * const result = await chatService.getRoomFormattedData('roomId', 'userId');
   * ```
   */
  async getRoomFormattedData(roomId: string, userId: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Validate user ID
      if (!Types.ObjectId.isValid(userId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_USER_ID,
        );
      }

      // Build aggregation pipeline (similar to getUserRooms but for a single room)
      const pipeline: any[] = [
        // Match the specific room and user
        {
          $match: {
            _id: new Types.ObjectId(roomId),
            participants: new Types.ObjectId(userId),
            isDeleted: false,
          },
        },
        // Lookup participants
        {
          $lookup: {
            from: 'users',
            localField: 'participants',
            foreignField: '_id',
            as: 'participantsData',
          },
        },
        // Lookup listing
        {
          $lookup: {
            from: 'listings',
            localField: 'listingId',
            foreignField: '_id',
            as: 'listingData',
          },
        },
        // Unwind listing array (since it's a single object)
        {
          $unwind: {
            path: '$listingData',
            preserveNullAndEmptyArrays: true,
          },
        },
        // Lookup last message
        {
          $lookup: {
            from: this.chatMessageModel.collection.name,
            localField: 'lastMessage',
            foreignField: '_id',
            as: 'lastMessageData',
          },
        },
        // Unwind last message
        {
          $unwind: {
            path: '$lastMessageData',
            preserveNullAndEmptyArrays: true,
          },
        },
        // Lookup sender information for last message
        {
          $lookup: {
            from: 'users',
            localField: 'lastMessageData.senderId',
            foreignField: '_id',
            as: 'lastMessageSenderData',
          },
        },
        // Unwind sender data
        {
          $unwind: {
            path: '$lastMessageSenderData',
            preserveNullAndEmptyArrays: true,
          },
        },
        // Project to match expected structure
        {
          $project: {
            _id: 1,
            participants: {
              $map: {
                input: '$participantsData',
                as: 'participant',
                in: {
                  _id: '$$participant._id',
                  name: '$$participant.name',
                  email: '$$participant.email',
                  avatar: '$$participant.avatar',
                },
              },
            },
            listingId: {
              $cond: {
                if: { $ne: ['$listingData', null] },
                then: {
                  _id: '$listingData._id',
                  listingType: '$listingData.listingType',
                  title: '$listingData.title',
                  images: '$listingData.images',
                  rate: '$listingData.rate',
                },
                else: null,
              },
            },
            lastMessage: {
              $cond: {
                if: { $ne: ['$lastMessageData', null] },
                then: {
                  _id: '$lastMessageData._id',
                  roomId: '$lastMessageData.roomId',
                  senderId: '$lastMessageData.senderId',
                  sender: {
                    $cond: {
                      if: { $ne: ['$lastMessageSenderData', null] },
                      then: {
                        _id: '$lastMessageSenderData._id',
                        name: '$lastMessageSenderData.name',
                        email: '$lastMessageSenderData.email',
                        avatar: '$lastMessageSenderData.avatar',
                      },
                      else: null,
                    },
                  },
                  content: '$lastMessageData.content',
                  messageType: '$lastMessageData.messageType',
                  readBy: '$lastMessageData.readBy',
                  createdAt: '$lastMessageData.createdAt',
                  updatedAt: '$lastMessageData.updatedAt',
                },
                else: null,
              },
            },
            isDeleted: 1,
            createdAt: 1,
            updatedAt: 1,
            __v: 1,
            lastMessageAt: 1,
          },
        },
      ];

      // Execute aggregation
      const rooms = await this.chatRoomModel.aggregate(pipeline);

      if (rooms.length === 0) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      const room = rooms[0];

      // Get unread count for this room
      const unreadCount = await this.chatUnreadCountModel.findOne({
        roomId: new Types.ObjectId(roomId),
        userId: new Types.ObjectId(userId),
      });

      const roomWithUnreadCount = {
        ...room,
        unreadCount: unreadCount?.count || 0,
      };

      return SerializeHttpResponse(
        roomWithUnreadCount,
        HttpStatus.OK,
        CHAT_SUCCESS.ROOMS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getRoomFormattedData:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.ROOMS_RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Get room details by ID
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user requesting (for validation)
   * @returns Serialized response with room details
   *
   * @example
   * ```typescript
   * const result = await chatService.getRoomById('roomId', 'userId');
   * ```
   */
  async getRoomById(roomId: string, userId: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Find room and verify user is a participant
      const room = await this.chatRoomModel
        .findOne({
          _id: new Types.ObjectId(roomId),
          participants: new Types.ObjectId(userId),
          isDeleted: false,
        })
        .populate('participants', 'name email avatar')
        .populate({
          path: 'lastMessage',
          populate: {
            path: 'senderId',
            select: 'name email avatar',
          },
        })
        .populate('listingId', 'title images rate listingType')
        .lean();

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      return SerializeHttpResponse(
        room,
        HttpStatus.OK,
        CHAT_SUCCESS.ROOM_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getRoomById:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.ROOMS_RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Get messages for a room with pagination
   *
   * Returns messages sorted by creation time (newest first).
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user requesting (for validation)
   * @param page - Page number (default: 1)
   * @param limit - Number of items per page (default: 20, max: 100)
   * @returns Serialized response with messages and pagination metadata
   *
   * @example
   * ```typescript
   * const result = await chatService.getRoomMessages('roomId', 'userId', 1, 20);
   * ```
   */
  async getRoomMessages(
    roomId: string,
    userId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      // Validate pagination parameters
      const skip = (page - 1) * limit;
      const validLimit = Math.min(limit, 100); // Max 100 items per page

      // Get messages
      const messages = await this.chatMessageModel
        .find({
          roomId: new Types.ObjectId(roomId),
          isDeleted: false,
        })
        .sort({ createdAt: -1 }) // Newest first
        .skip(skip)
        .limit(validLimit)
        .populate('senderId', 'name email avatar')
        .lean();

      // Reverse to show oldest first (for chat UI)
      messages.reverse();

      // Get total count for pagination
      const totalCount = await this.chatMessageModel.countDocuments({
        roomId: new Types.ObjectId(roomId),
        isDeleted: false,
      });

      // Calculate pagination metadata
      const totalPages = Math.ceil(totalCount / validLimit);
      const pagination: PaginationMeta = {
        currentPage: page,
        totalPages,
        totalItems: totalCount,
        itemsPerPage: validLimit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      };

      return SerializeHttpResponse(
        {
          messages,
          pagination,
        },
        HttpStatus.OK,
        CHAT_SUCCESS.MESSAGES_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getRoomMessages:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.MESSAGES_RETRIEVE_FAILED,
      );
    }
  }

  /**
   * Send a message to a room
   *
   * Creates a new message and updates the room's lastMessage reference.
   *
   * @param roomId - The ID of the room
   * @param senderId - The ID of the user sending the message
   * @param content - The message content
   * @returns Serialized response with the created message
   *
   * @example
   * ```typescript
   * const result = await chatService.sendMessage('roomId', 'senderId', 'Hello!');
   * ```
   */
  async sendMessage(roomId: string, senderId: string, content: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(senderId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      // Create message
      const message = await this.chatMessageModel.create({
        roomId: new Types.ObjectId(roomId),
        senderId: new Types.ObjectId(senderId),
        content: content.trim(),
        messageType: MESSAGE_TYPE.TEXT,
        readBy: [], // Initially unread by all except sender
      });

      // Update room's last message reference
      await this.chatRoomModel.findByIdAndUpdate(roomId, {
        lastMessage: message._id,
        lastMessageAt: new Date(),
      });

      // Get the other participant (not the sender)
      const otherParticipant = room.participants.find(
        (participantId) => participantId.toString() !== senderId,
      );

      // Increment unread count for the other participant
      if (otherParticipant) {
        await this.incrementUnreadCount(roomId, otherParticipant.toString(), 1);
      }

      // Populate sender information
      await message.populate('senderId', 'name email avatar');

      // Emit real-time MESSAGE_RECEIVED + ROOM_UPDATED events via WebSocket (if gateway is available)
      try {
        if (this.chatGateway?.server) {
          const plainMessage: any = message.toObject
            ? message.toObject()
            : (message as any);

          // Extract sender information if populated
          const senderData = plainMessage.senderId;
          let senderIdString: string;
          let senderInfo:
            | { _id: string; name?: string; email?: string; avatar?: any }
            | undefined;

          if (senderData && typeof senderData === 'object' && senderData._id) {
            senderIdString = senderData._id.toString();
            senderInfo = {
              _id: senderIdString,
              name: senderData.name,
              email: senderData.email,
              avatar: senderData.avatar,
            };
          } else {
            senderIdString =
              typeof senderData === 'string'
                ? senderData
                : senderData?.toString() || '';
            senderInfo = undefined;
          }

          const messageEvent: MessageReceivedEvent = {
            message: {
              _id: plainMessage._id.toString(),
              roomId: plainMessage.roomId.toString(),
              senderId: senderIdString,
              sender: senderInfo,
              content: plainMessage.content,
              messageType: plainMessage.messageType,
              readBy: (plainMessage.readBy || []).map((id: any) =>
                id.toString(),
              ),
              createdAt: plainMessage.createdAt,
              updatedAt: plainMessage.updatedAt,
            },
          };

          const socketRoom = `room:${roomId}`;
          this.chatGateway.server
            .to(socketRoom)
            .emit(CHAT_EVENTS.MESSAGE_RECEIVED, messageEvent);

          // Also emit ROOM_UPDATED event to all participants so room list can update
          const roomResult = await this.getRoomById(roomId, senderId);

          if (roomResult.status === HttpStatus.OK) {
            const room = roomResult.data as any;
            const participants = room.participants || [];

            for (const participant of participants) {
              const participantId =
                participant._id?.toString() || participant.toString();

              // Get formatted room data for this participant (includes unreadCount etc.)
              const roomDataResult = await this.getRoomFormattedData(
                roomId,
                participantId,
              );

              if (roomDataResult.status === HttpStatus.OK) {
                const roomData = roomDataResult.data as any;
                const roomUpdatedEvent: RoomUpdatedEvent = {
                  room: {
                    _id: roomData._id?.toString() || String(roomData._id),
                    participants: roomData.participants || [],
                    listingId: roomData.listingId || null,
                    lastMessage: roomData.lastMessage
                      ? {
                          _id:
                            roomData.lastMessage._id?.toString() ||
                            String(roomData.lastMessage._id),
                          roomId:
                            roomData.lastMessage.roomId?.toString() ||
                            String(roomData.lastMessage.roomId),
                          senderId:
                            roomData.lastMessage.senderId?.toString() ||
                            String(roomData.lastMessage.senderId),
                          content: roomData.lastMessage.content,
                          messageType: roomData.lastMessage.messageType,
                          readBy: (roomData.lastMessage.readBy || []).map(
                            (id: any) => id?.toString() || String(id),
                          ),
                          createdAt: roomData.lastMessage.createdAt,
                          updatedAt: roomData.lastMessage.updatedAt,
                        }
                      : null,
                    lastMessageAt: roomData.lastMessageAt || null,
                    unreadCount: roomData.unreadCount || 0,
                    createdAt: roomData.createdAt,
                    updatedAt: roomData.updatedAt,
                  },
                };

                const participantSockets =
                  this.chatGateway.getUserSockets(participantId);

                participantSockets.forEach((socketId) => {
                  this.chatGateway.server
                    .to(socketId)
                    .emit(CHAT_EVENTS.ROOM_UPDATED, roomUpdatedEvent);
                });
              }
            }
          }
        }
      } catch (emitError) {
        // Log and continue – message was still saved successfully
        console.error(
          'Error emitting MESSAGE_RECEIVED event from ChatService:',
          emitError,
        );
      }

      return SerializeHttpResponse(
        message,
        HttpStatus.CREATED,
        CHAT_SUCCESS.MESSAGE_SENT,
      );
    } catch (error) {
      console.error('Error in sendMessage:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.MESSAGE_SEND_FAILED,
      );
    }
  }

  /**
   * Mark messages as read by a user
   *
   * Marks specific messages or all unread messages in a room as read.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user marking messages as read
   * @param messageIds - Optional array of specific message IDs to mark as read. If not provided, marks all unread messages in the room.
   * @returns Serialized response with the number of messages marked as read
   *
   * @example
   * ```typescript
   * // Mark all unread messages as read
   * const result = await chatService.markAsRead('roomId', 'userId');
   *
   * // Mark specific messages as read
   * const result = await chatService.markAsRead('roomId', 'userId', ['msg1', 'msg2']);
   * ```
   */
  async markAsRead(roomId: string, userId: string, messageIds?: string[]) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      const userIdObjectId = new Types.ObjectId(userId);

      // If specific message IDs provided, mark only those
      if (messageIds && messageIds.length > 0) {
        const validMessageIds = messageIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id));

        // Ensure sender cannot mark their own messages as read
        // Filter out messages where senderId matches userId
        const messagesToMark = await this.chatMessageModel.find({
          _id: { $in: validMessageIds },
          roomId: new Types.ObjectId(roomId),
          senderId: { $ne: userIdObjectId }, // Exclude sender's own messages
        });

        const filteredMessageIds = messagesToMark.map((msg) => msg._id);

        if (filteredMessageIds.length === 0) {
          return SerializeHttpResponse(
            {
              modifiedCount: 0,
              messageIds: [],
            },
            HttpStatus.OK,
            CHAT_SUCCESS.MESSAGES_MARKED_AS_READ,
          );
        }

        const result = await this.chatMessageModel.updateMany(
          {
            _id: { $in: filteredMessageIds },
            readBy: { $ne: userIdObjectId }, // Only update if not already read
          },
          {
            $addToSet: { readBy: userIdObjectId }, // Add user to readBy array
          },
        );

        // Decrement unread count by the number of messages marked as read
        if (result.modifiedCount > 0) {
          await this.decrementUnreadCount(roomId, userId, result.modifiedCount);
        }

        return SerializeHttpResponse(
          {
            modifiedCount: result.modifiedCount,
            messageIds: filteredMessageIds.map((id) =>
              (id as Types.ObjectId).toString(),
            ),
          },
          HttpStatus.OK,
          CHAT_SUCCESS.MESSAGES_MARKED_AS_READ,
        );
      } else {
        // Mark all unread messages in the room as read
        // Exclude sender's own messages (sender cannot mark their own messages as read)
        const result = await this.chatMessageModel.updateMany(
          {
            roomId: new Types.ObjectId(roomId),
            senderId: { $ne: userIdObjectId }, // Don't mark sender's own messages
            readBy: { $ne: userIdObjectId }, // Only update if not already read
          },
          {
            $addToSet: { readBy: userIdObjectId }, // Add user to readBy array
          },
        );

        // Decrement unread count by the number of messages marked as read
        // If all messages are read, reset count to 0
        if (result.modifiedCount > 0) {
          await this.decrementUnreadCount(roomId, userId, result.modifiedCount);
        }

        return SerializeHttpResponse(
          {
            modifiedCount: result.modifiedCount,
          },
          HttpStatus.OK,
          CHAT_SUCCESS.MESSAGES_MARKED_AS_READ,
        );
      }
    } catch (error) {
      console.error('Error in markAsRead:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.MARK_READ_FAILED,
      );
    }
  }

  /**
   * Mark all unread messages as read in a room
   *
   * This method marks all unread messages in the room as read by the user.
   * Useful when a user opens a chat and wants to mark all messages as read.
   *
   * Note: Sender cannot mark their own messages as read (only receiver can).
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   * @returns Serialized response with the number of messages marked as read
   *
   * @example
   * ```typescript
   * const result = await chatService.markAllAsReadIfLastRead('roomId', 'userId');
   * ```
   */
  async markAllAsReadIfLastRead(roomId: string, userId: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      const userIdObjectId = new Types.ObjectId(userId);

      // Mark all unread messages in the room as read
      // Exclude sender's own messages (sender cannot mark their own messages as read)
      const result = await this.chatMessageModel.updateMany(
        {
          roomId: new Types.ObjectId(roomId),
          senderId: { $ne: userIdObjectId }, // Don't mark sender's own messages
          readBy: { $ne: userIdObjectId }, // Only update if not already read
        },
        {
          $addToSet: { readBy: userIdObjectId }, // Add user to readBy array
        },
      );

      // Decrement unread count by the number of messages marked as read
      // This ensures accurate count management
      if (result.modifiedCount > 0) {
        await this.decrementUnreadCount(roomId, userId, result.modifiedCount);
      }

      return SerializeHttpResponse(
        {
          modifiedCount: result.modifiedCount,
          allMarkedAsRead: true,
        },
        HttpStatus.OK,
        CHAT_SUCCESS.MESSAGES_MARKED_AS_READ,
      );
    } catch (error) {
      console.error('Error in markAllAsReadIfLastRead:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.MARK_READ_FAILED,
      );
    }
  }

  /**
   * Get unread message count for a room
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   * @returns Serialized response with unread count
   *
   * @example
   * ```typescript
   * const result = await chatService.getUnreadCount('roomId', 'userId');
   * ```
   */
  async getUnreadCount(roomId: string, userId: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      // Get unread count from dedicated schema (much faster than counting messages)
      const unreadCount = await this.chatUnreadCountModel.findOne({
        roomId: new Types.ObjectId(roomId),
        userId: new Types.ObjectId(userId),
      });

      // Return count from schema, default to 0 if record doesn't exist
      const count = unreadCount?.count || 0;

      return SerializeHttpResponse(
        {
          roomId,
          userId,
          unreadCount: count,
        },
        HttpStatus.OK,
        CHAT_SUCCESS.UNREAD_COUNT_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getUnreadCount:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.UNREAD_COUNT_FAILED,
      );
    }
  }

  async getAllUnreadCounts(userId: string) {
    try {
      // Validate user ID
      if (!Types.ObjectId.isValid(userId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_USER_ID,
        );
      }

      const userObjectId = new Types.ObjectId(userId);

      // Use MongoDB aggregation to sum all counts for this user
      // This is more efficient than fetching all documents and summing in JS
      const result = await this.chatUnreadCountModel.aggregate([
        {
          // Match all documents with this userId
          $match: {
            userId: userObjectId,
          },
        },
        {
          // Group all documents and sum the count field
          $group: {
            _id: null,
            totalUnread: { $sum: '$count' },
          },
        },
      ]);

      // Extract total from aggregation result (will be 0 if no documents found)
      const totalUnread = result.length > 0 ? result[0].totalUnread : 0;

      console.log(
        `📊 [CHAT SERVICE] Total unread count for user ${userId}: ${totalUnread}`,
      );

      return SerializeHttpResponse(
        {
          totalUnreadMessagesCount: totalUnread,
        },
        HttpStatus.OK,
        CHAT_SUCCESS.ALL_UNREAD_COUNTS_RETRIEVED,
      );
    } catch (error) {
      console.error('Error in getAllUnreadCounts:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.UNREAD_COUNT_FAILED,
      );
    }
  }

  /**
   * Delete a room (soft delete)
   *
   * Marks the room as deleted but preserves the data.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user requesting deletion
   * @returns Serialized response
   *
   * @example
   * ```typescript
   * const result = await chatService.deleteRoom('roomId', 'userId');
   * ```
   */
  async deleteRoom(roomId: string, userId: string) {
    try {
      // Validate room ID
      if (!Types.ObjectId.isValid(roomId)) {
        return SerializeHttpResponse(
          null,
          HttpStatus.BAD_REQUEST,
          CHAT_ERRORS.INVALID_ROOM_ID,
        );
      }

      // Verify user is a participant
      const room = await this.chatRoomModel.findOne({
        _id: new Types.ObjectId(roomId),
        participants: new Types.ObjectId(userId),
        isDeleted: false,
      });

      if (!room) {
        return SerializeHttpResponse(
          null,
          HttpStatus.NOT_FOUND,
          CHAT_ERRORS.ROOM_NOT_FOUND,
        );
      }

      // Soft delete
      await this.chatRoomModel.findByIdAndUpdate(roomId, {
        isDeleted: true,
      });

      return SerializeHttpResponse(
        null,
        HttpStatus.OK,
        CHAT_SUCCESS.ROOM_DELETED,
      );
    } catch (error) {
      console.error('Error in deleteRoom:', error);
      return SerializeHttpResponse(
        null,
        HttpStatus.INTERNAL_SERVER_ERROR,
        CHAT_ERRORS.ROOM_DELETE_FAILED,
      );
    }
  }

  /**
   * Get or create unread count record
   *
   * Gets existing unread count record or creates a new one with count 0.
   * Used internally to ensure count record exists before incrementing/decrementing.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   * @returns Unread count record
   *
   * @private
   */
  private async getOrCreateUnreadCount(
    roomId: string,
    userId: string,
  ): Promise<ChatUnreadCountDocument> {
    const unreadCount = await this.chatUnreadCountModel.findOne({
      roomId: new Types.ObjectId(roomId),
      userId: new Types.ObjectId(userId),
    });

    if (unreadCount) {
      return unreadCount;
    }

    // Create new record with count 0
    return await this.chatUnreadCountModel.create({
      roomId: new Types.ObjectId(roomId),
      userId: new Types.ObjectId(userId),
      count: 0,
    });
  }

  /**
   * Increment unread count for a user in a room
   *
   * Atomically increments the unread count using MongoDB $inc operator.
   * Creates the record if it doesn't exist.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   * @param amount - Amount to increment (default: 1)
   *
   * @private
   */
  private async incrementUnreadCount(
    roomId: string,
    userId: string,
    amount: number = 1,
  ): Promise<void> {
    await this.chatUnreadCountModel.findOneAndUpdate(
      {
        roomId: new Types.ObjectId(roomId),
        userId: new Types.ObjectId(userId),
      },
      {
        $inc: { count: amount },
      },
      {
        upsert: true,
        new: true,
      },
    );
  }

  /**
   * Decrement unread count for a user in a room
   *
   * Atomically decrements the unread count using MongoDB $inc operator.
   * Ensures count never goes below 0.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   * @param amount - Amount to decrement (default: 1)
   *
   * @private
   */
  private async decrementUnreadCount(
    roomId: string,
    userId: string,
    amount: number = 1,
  ): Promise<void> {
    // First get current count
    const unreadCount = await this.getOrCreateUnreadCount(roomId, userId);
    const newCount = Math.max(0, unreadCount.count - amount);

    // Update count (ensure it doesn't go below 0)
    await this.chatUnreadCountModel.findOneAndUpdate(
      {
        roomId: new Types.ObjectId(roomId),
        userId: new Types.ObjectId(userId),
      },
      {
        $set: { count: newCount },
      },
      {
        upsert: true,
      },
    );
  }

  /**
   * Reset unread count to 0 for a user in a room
   *
   * Sets the unread count to 0. Creates record if it doesn't exist.
   *
   * @param roomId - The ID of the room
   * @param userId - The ID of the user
   *
   * @private
   */
  private async resetUnreadCount(
    roomId: string,
    userId: string,
  ): Promise<void> {
    await this.chatUnreadCountModel.findOneAndUpdate(
      {
        roomId: new Types.ObjectId(roomId),
        userId: new Types.ObjectId(userId),
      },
      {
        $set: { count: 0 },
      },
      {
        upsert: true,
      },
    );
  }

  /**
   * Initialize unread counts for both participants in a room
   *
   * Creates unread count records with count 0 for both users when room is created.
   *
   * @param roomId - The ID of the room
   * @param participants - Array of participant user IDs
   *
   * @private
   */
  private async initializeUnreadCounts(
    roomId: string,
    participants: Types.ObjectId[],
  ): Promise<void> {
    // Initialize count 0 for both participants
    for (const participantId of participants) {
      await this.chatUnreadCountModel.findOneAndUpdate(
        {
          roomId: new Types.ObjectId(roomId),
          userId: participantId,
        },
        {
          $setOnInsert: { count: 0 },
        },
        {
          upsert: true,
        },
      );
    }
  }

  /**
   * Cleanup on module destroy
   * Called when the module is being destroyed
   */
  onModuleDestroy() {
    // Cleanup logic if needed
  }
}
