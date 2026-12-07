import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  HttpStatus,
  Injectable,
  Logger,
  OnModuleDestroy,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ChatService } from './chat.service';
import { CHAT_EVENTS } from './constants/events';
import {
  JoinRoomPayload,
  SendMessagePayload,
  MarkAsReadPayload,
  MessageReceivedEvent,
  MessagesReadEvent,
  RoomUpdatedEvent,
  ErrorEvent,
} from './types/chat.types';
import { Types } from 'mongoose';

/**
 * Chat Gateway
 *
 * This gateway handles all Socket.IO real-time communication for the chat module.
 *
 * Key Features:
 * - Manages socket connections and disconnections
 * - Handles room joining/leaving
 * - Processes message sending
 * - Handles read receipt updates
 * - Emits real-time events to connected clients
 *
 * Connection Setup:
 * Clients should connect with userId in query parameter:
 * ```typescript
 * const socket = io('http://localhost:8080', {
 *   query: { userId: 'user-id-here' }
 * });
 * ```
 *
 * Usage Example:
 * ```typescript
 * // Client joins a room
 * socket.emit('join-room', { roomId: 'room-id' });
 *
 * // Client sends a message
 * socket.emit('send-message', { roomId: 'room-id', content: 'Hello!' });
 *
 * // Client marks messages as read
 * socket.emit('mark-as-read', { roomId: 'room-id' });
 * ```
 */
@WebSocketGateway({
  cors: {
    origin: '*', // Configure CORS as needed for your frontend
    credentials: true,
  },
  namespace: '/chat', // Optional: namespace for chat-specific connections
})
@Injectable()
export class ChatGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  /**
   * Map to store active socket connections
   * Key: userId (string)
   * Value: Set of socket IDs for that user (allows multiple connections per user)
   */
  private readonly userSockets = new Map<string, Set<string>>();

  /**
   * Map to store socket to user mapping
   * Key: socketId (string)
   * Value: userId (string)
   */
  private readonly socketToUser = new Map<string, string>();

  constructor(
    @Inject(forwardRef(() => ChatService))
    private readonly chatService: ChatService,
  ) {}

  /**
   * Handle client connection
   *
   * This method is called when a client connects to the Socket.IO server.
   * It extracts the userId from the query parameters and stores the connection.
   *
   * Connection Requirements:
   * - Client must provide userId in query parameter: ?userId=user-id-here
   * - userId must be a valid MongoDB ObjectId
   *
   * @param client - The Socket.IO client instance
   *
   * @example
   * ```typescript
   * // Client connection
   * const socket = io('http://localhost:8080/chat', {
   *   query: { userId: '507f1f77bcf86cd799439011' }
   * });
   * ```
   */
  async handleConnection(client: Socket) {
    try {
      console.log('🔌 [CHAT GATEWAY] New connection attempt');
      console.log('🔌 [CHAT GATEWAY] Socket ID:', client.id);
      console.log('🔌 [CHAT GATEWAY] Handshake query:', client.handshake.query);

      // Extract userId from query parameters
      const userId = client.handshake.query.userId as string;
      console.log('🔌 [CHAT GATEWAY] Extracted userId:', userId);

      // Validate userId
      if (!userId || !Types.ObjectId.isValid(userId)) {
        console.error('❌ [CHAT GATEWAY] Invalid userId provided:', userId);
        this.logger.warn(
          `Invalid userId provided: ${userId} for socket ${client.id}`,
        );
        client.emit(CHAT_EVENTS.ERROR, {
          message:
            'Invalid user ID. Please provide a valid userId in query parameters.',
          code: 'INVALID_USER_ID',
        } as ErrorEvent);
        client.disconnect();
        return;
      }

      // Store socket connection
      if (!this.userSockets.has(userId)) {
        this.userSockets.set(userId, new Set());
      }
      this.userSockets.get(userId)!.add(client.id);
      this.socketToUser.set(client.id, userId);

      // Store userId in socket data for later use
      client.data.userId = userId;

      console.log('✅ [CHAT GATEWAY] User connected successfully');
      console.log('✅ [CHAT GATEWAY] User ID:', userId);
      console.log('✅ [CHAT GATEWAY] Socket ID:', client.id);
      console.log(
        '✅ [CHAT GATEWAY] Total active connections for user:',
        this.userSockets.get(userId)?.size,
      );

      this.logger.log(`User ${userId} connected with socket ${client.id}`);

      // Emit connection confirmation
      const connectedEvent = {
        userId,
        socketId: client.id,
      };
      console.log(
        '📤 [CHAT GATEWAY] Emitting CONNECTED event:',
        connectedEvent,
      );
      client.emit(CHAT_EVENTS.CONNECTED, connectedEvent);
    } catch (error) {
      console.error('❌ [CHAT GATEWAY] Error handling connection:', error);
      this.logger.error(`Error handling connection: ${error}`);
      client.emit(CHAT_EVENTS.ERROR, {
        message: 'Connection error occurred',
        code: 'CONNECTION_ERROR',
      } as ErrorEvent);
      client.disconnect();
    }
  }

  /**
   * Handle client disconnection
   *
   * This method is called when a client disconnects from the Socket.IO server.
   * It cleans up the connection mappings.
   *
   * @param client - The Socket.IO client instance
   */
  async handleDisconnect(client: Socket) {
    try {
      console.log('🔌 [CHAT GATEWAY] Disconnection detected');
      console.log('🔌 [CHAT GATEWAY] Socket ID:', client.id);

      const userId = client.data.userId || this.socketToUser.get(client.id);
      console.log('🔌 [CHAT GATEWAY] User ID:', userId || 'unknown');

      if (userId) {
        // Remove socket from user's socket set
        const userSockets = this.userSockets.get(userId);
        if (userSockets) {
          userSockets.delete(client.id);
          if (userSockets.size === 0) {
            this.userSockets.delete(userId);
            console.log(
              '🔌 [CHAT GATEWAY] User has no more active connections',
            );
          } else {
            console.log(
              '🔌 [CHAT GATEWAY] User still has',
              userSockets.size,
              'active connections',
            );
          }
        }
      }

      // Remove socket to user mapping
      this.socketToUser.delete(client.id);

      console.log('✅ [CHAT GATEWAY] Disconnection handled successfully');
      this.logger.log(
        `User ${userId || 'unknown'} disconnected (socket ${client.id})`,
      );
    } catch (error) {
      console.error('❌ [CHAT GATEWAY] Error handling disconnection:', error);
      this.logger.error(`Error handling disconnection: ${error}`);
    }
  }

  /**
   * Handle join-room event
   *
   * Allows a client to join a specific chat room.
   * The client will receive messages from this room.
   *
   * Event: 'join-room'
   * Payload: { roomId: string }
   *
   * @param client - The Socket.IO client instance
   * @param payload - Join room payload containing roomId
   *
   * @example
   * ```typescript
   * // Client side
   * socket.emit('join-room', { roomId: 'room-id-here' });
   * ```
   */
  @SubscribeMessage(CHAT_EVENTS.JOIN_ROOM)
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinRoomPayload,
  ) {
    try {
      console.log('🚪 [CHAT GATEWAY] JOIN_ROOM event received');
      console.log('🚪 [CHAT GATEWAY] Socket ID:', client.id);
      console.log('🚪 [CHAT GATEWAY] Payload:', payload);

      const userId = client.data.userId;
      console.log('🚪 [CHAT GATEWAY] User ID:', userId);

      if (!userId) {
        console.error('❌ [CHAT GATEWAY] User not authenticated');
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'User not authenticated',
          code: 'UNAUTHORIZED',
        } as ErrorEvent);
        return;
      }

      // Validate roomId
      if (!payload.roomId || !Types.ObjectId.isValid(payload.roomId)) {
        console.error('❌ [CHAT GATEWAY] Invalid room ID:', payload.roomId);
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Invalid room ID',
          code: 'INVALID_ROOM_ID',
        } as ErrorEvent);
        return;
      }

      console.log('🔍 [CHAT GATEWAY] Verifying room access...');
      // Verify user is a participant in the room
      const roomResult = await this.chatService.getRoomById(
        payload.roomId,
        userId,
      );

      if (roomResult.status !== HttpStatus.OK) {
        console.error('❌ [CHAT GATEWAY] Room not found or access denied');
        console.error('❌ [CHAT GATEWAY] Response:', roomResult);
        client.emit(CHAT_EVENTS.ERROR, {
          message: roomResult.message,
          code: 'ROOM_NOT_FOUND',
        } as ErrorEvent);
        return;
      }

      // Join the socket room (Socket.IO room, not chat room)
      // This allows us to emit messages to all clients in this room
      const socketRoom = `room:${payload.roomId}`;
      await client.join(socketRoom);

      console.log('✅ [CHAT GATEWAY] User joined room successfully');
      console.log('✅ [CHAT GATEWAY] Socket room:', socketRoom);
      this.logger.log(
        `User ${userId} joined room ${payload.roomId} (socket ${client.id})`,
      );

      // Emit confirmation (optional)
      const roomJoinedEvent = {
        roomId: payload.roomId,
      };
      console.log(
        '📤 [CHAT GATEWAY] Emitting room-joined event:',
        roomJoinedEvent,
      );
      client.emit('room-joined', roomJoinedEvent);
    } catch (error) {
      console.error('❌ [CHAT GATEWAY] Error in handleJoinRoom:', error);
      this.logger.error(`Error in handleJoinRoom: ${error}`);
      client.emit(CHAT_EVENTS.ERROR, {
        message: 'Failed to join room',
        code: 'JOIN_ROOM_ERROR',
      } as ErrorEvent);
    }
  }

  /**
   * Handle send-message event
   *
   * Processes a message sent by a client and broadcasts it to all participants in the room.
   *
   * Event: 'send-message'
   * Payload: { roomId: string, content: string }
   *
   * Emits: 'message-received' to all clients in the room
   *
   * @param client - The Socket.IO client instance
   * @param payload - Send message payload containing roomId and content
   *
   * @example
   * ```typescript
   * // Client side
   * socket.emit('send-message', {
   *   roomId: 'room-id-here',
   *   content: 'Hello, how are you?'
   * });
   *
   * // Listen for message received
   * socket.on('message-received', (data) => {
   *   console.log('New message:', data.message);
   * });
   * ```
   */
  @SubscribeMessage(CHAT_EVENTS.SEND_MESSAGE)
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendMessagePayload,
  ) {
    try {
      console.log('💬 [CHAT GATEWAY] SEND_MESSAGE event received');
      console.log('💬 [CHAT GATEWAY] Socket ID:', client.id);
      console.log('💬 [CHAT GATEWAY] Payload:', payload);

      const userId = client.data.userId;
      console.log('💬 [CHAT GATEWAY] User ID:', userId);

      if (!userId) {
        console.error('❌ [CHAT GATEWAY] User not authenticated');
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'User not authenticated',
          code: 'UNAUTHORIZED',
        } as ErrorEvent);
        return;
      }

      // Validate payload
      if (!payload.roomId || !payload.content) {
        console.error(
          '❌ [CHAT GATEWAY] Invalid payload - missing roomId or content',
        );
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Room ID and content are required',
          code: 'INVALID_PAYLOAD',
        } as ErrorEvent);
        return;
      }

      // Validate roomId
      if (!Types.ObjectId.isValid(payload.roomId)) {
        console.error('❌ [CHAT GATEWAY] Invalid room ID:', payload.roomId);
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Invalid room ID',
          code: 'INVALID_ROOM_ID',
        } as ErrorEvent);
        return;
      }

      // Validate content length
      if (payload.content.trim().length === 0) {
        console.error('❌ [CHAT GATEWAY] Message content is empty');
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Message content cannot be empty',
          code: 'INVALID_CONTENT',
        } as ErrorEvent);
        return;
      }

      if (payload.content.length > 5000) {
        console.error(
          '❌ [CHAT GATEWAY] Message content too long:',
          payload.content.length,
        );
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Message content must not exceed 5000 characters',
          code: 'CONTENT_TOO_LONG',
        } as ErrorEvent);
        return;
      }

      console.log('💾 [CHAT GATEWAY] Saving message to database...');
      // Send message via service (saves to database)
      const result = await this.chatService.sendMessage(
        payload.roomId,
        userId,
        payload.content,
      );

      if (result.status !== HttpStatus.CREATED) {
        console.error('❌ [CHAT GATEWAY] Failed to save message:', result);
        client.emit(CHAT_EVENTS.ERROR, {
          message: result.message,
          code: 'MESSAGE_SEND_FAILED',
        } as ErrorEvent);
        return;
      }

      console.log('✅ [CHAT GATEWAY] Message saved successfully');

      // Prepare message event data
      // Type assertion needed because SerializeHttpResponse returns unknown type for data
      const messageData = result.data as any;
      
      // Extract sender information if populated
      const senderData = messageData.senderId;
      let senderIdString: string;
      let senderInfo: { _id: string; name?: string; email?: string; avatar?: any } | undefined;

      if (senderData && typeof senderData === 'object' && senderData._id) {
        senderIdString = senderData._id.toString();
        senderInfo = {
          _id: senderIdString,
          name: senderData.name,
          email: senderData.email,
          avatar: senderData.avatar,
        };
      } else {
        senderIdString = typeof senderData === 'string' ? senderData : senderData?.toString() || '';
        senderInfo = undefined;
      }

      const messageEvent: MessageReceivedEvent = {
        message: {
          _id: messageData._id.toString(),
          roomId: messageData.roomId.toString(),
          senderId: senderIdString,
          sender: senderInfo,
          content: messageData.content,
          messageType: messageData.messageType,
          readBy: (messageData.readBy || []).map((id: Types.ObjectId) =>
            id.toString(),
          ),
          createdAt: messageData.createdAt,
          updatedAt: messageData.updatedAt,
        },
      };

      // Emit message to all clients in the room (including sender)
      const socketRoom = `room:${payload.roomId}`;
      console.log(
        '📤 [CHAT GATEWAY] Broadcasting message to room:',
        socketRoom,
      );
      console.log('📤 [CHAT GATEWAY] Message event:', messageEvent);
      this.server
        .to(socketRoom)
        .emit(CHAT_EVENTS.MESSAGE_RECEIVED, messageEvent);

      console.log('✅ [CHAT GATEWAY] Message broadcasted successfully');

      // Get room to find both participants
      const roomResult = await this.chatService.getRoomById(
        payload.roomId,
        userId,
      );

      if (roomResult.status === HttpStatus.OK) {
        const room = roomResult.data as any;
        const participants = room.participants || [];

        // Emit room-updated event to both participants
        // This allows the frontend to update the rooms list without refetching
        for (const participant of participants) {
          const participantId =
            participant._id?.toString() || participant.toString();

          // Get formatted room data for this participant
          const roomDataResult = await this.chatService.getRoomFormattedData(
            payload.roomId,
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

            // Emit to all sockets for this participant
            const participantSockets = this.getUserSockets(participantId);
            console.log(
              `📤 [CHAT GATEWAY] Emitting room-updated to user ${participantId} (${participantSockets.length} sockets)`,
            );
            participantSockets.forEach((socketId) => {
              this.server
                .to(socketId)
                .emit(CHAT_EVENTS.ROOM_UPDATED, roomUpdatedEvent);
            });
          }
        }
      }

      this.logger.log(
        `Message sent by user ${userId} in room ${payload.roomId}`,
      );
    } catch (error) {
      console.error('❌ [CHAT GATEWAY] Error in handleSendMessage:', error);
      this.logger.error(`Error in handleSendMessage: ${error}`);
      client.emit(CHAT_EVENTS.ERROR, {
        message: 'Failed to send message',
        code: 'SEND_MESSAGE_ERROR',
      } as ErrorEvent);
    }
  }

  /**
   * Handle mark-as-read event
   *
   * Marks messages as read by a user and notifies other participants.
   *
   * Event: 'mark-as-read'
   * Payload: { roomId: string, messageIds?: string[] }
   *
   * Emits: 'messages-read' to all clients in the room
   *
   * @param client - The Socket.IO client instance
   * @param payload - Mark as read payload containing roomId and optional messageIds
   *
   * @example
   * ```typescript
   * // Client side - Mark all unread messages as read
   * socket.emit('mark-as-read', { roomId: 'room-id-here' });
   *
   * // Client side - Mark specific messages as read
   * socket.emit('mark-as-read', {
   *   roomId: 'room-id-here',
   *   messageIds: ['msg1', 'msg2']
   * });
   *
   * // Listen for messages read event
   * socket.on('messages-read', (data) => {
   *   console.log('Messages marked as read:', data.messageIds);
   * });
   * ```
   */
  @SubscribeMessage(CHAT_EVENTS.MARK_AS_READ)
  async handleMarkAsRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: MarkAsReadPayload,
  ) {
    try {
      console.log('✅ [CHAT GATEWAY] MARK_AS_READ event received');
      console.log('✅ [CHAT GATEWAY] Socket ID:', client.id);
      console.log('✅ [CHAT GATEWAY] Payload:', payload);

      const userId = client.data.userId;
      console.log('✅ [CHAT GATEWAY] User ID:', userId);

      if (!userId) {
        console.error('❌ [CHAT GATEWAY] User not authenticated');
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'User not authenticated',
          code: 'UNAUTHORIZED',
        } as ErrorEvent);
        return;
      }

      // Validate payload
      if (!payload.roomId) {
        console.error('❌ [CHAT GATEWAY] Room ID is required');
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Room ID is required',
          code: 'INVALID_PAYLOAD',
        } as ErrorEvent);
        return;
      }

      // Validate roomId
      if (!Types.ObjectId.isValid(payload.roomId)) {
        console.error('❌ [CHAT GATEWAY] Invalid room ID:', payload.roomId);
        client.emit(CHAT_EVENTS.ERROR, {
          message: 'Invalid room ID',
          code: 'INVALID_ROOM_ID',
        } as ErrorEvent);
        return;
      }

      console.log('💾 [CHAT GATEWAY] Marking messages as read...');
      // Mark messages as read via service
      const result = await this.chatService.markAsRead(
        payload.roomId,
        userId,
        payload.messageIds,
      );

      if (result.status !== HttpStatus.OK) {
        console.error('❌ [CHAT GATEWAY] Failed to mark as read:', result);
        client.emit(CHAT_EVENTS.ERROR, {
          message: result.message,
          code: 'MARK_READ_FAILED',
        } as ErrorEvent);
        return;
      }

      console.log('✅ [CHAT GATEWAY] Messages marked as read successfully');

      // Prepare messages read event data
      // Type assertion needed because SerializeHttpResponse returns unknown type for data
      const markReadData = result.data as {
        modifiedCount: number;
        messageIds?: string[];
      };
      const messagesReadEvent: MessagesReadEvent = {
        roomId: payload.roomId,
        messageIds: markReadData.messageIds || [], // If no specific messageIds, empty array (all messages marked)
        readBy: userId,
      };

      // Emit to all clients in the room
      const socketRoom = `room:${payload.roomId}`;
      console.log(
        '📤 [CHAT GATEWAY] Broadcasting messages-read event to room:',
        socketRoom,
      );
      console.log('📤 [CHAT GATEWAY] Messages read event:', messagesReadEvent);
      this.server
        .to(socketRoom)
        .emit(CHAT_EVENTS.MESSAGES_READ, messagesReadEvent);

      console.log(
        '✅ [CHAT GATEWAY] Messages-read event broadcasted successfully',
      );
      this.logger.log(
        `Messages marked as read by user ${userId} in room ${payload.roomId}`,
      );
    } catch (error) {
      console.error('❌ [CHAT GATEWAY] Error in handleMarkAsRead:', error);
      this.logger.error(`Error in handleMarkAsRead: ${error}`);
      client.emit(CHAT_EVENTS.ERROR, {
        message: 'Failed to mark messages as read',
        code: 'MARK_READ_ERROR',
      } as ErrorEvent);
    }
  }

  /**
   * Get all socket IDs for a user
   *
   * Helper method to get all active socket connections for a specific user.
   * Useful for sending messages to a specific user across all their connections.
   *
   * @param userId - The user ID
   * @returns Array of socket IDs for the user
   */
  getUserSockets(userId: string): string[] {
    const sockets = this.userSockets.get(userId);
    return sockets ? Array.from(sockets) : [];
  }

  /**
   * Check if a user is online
   *
   * Helper method to check if a user has any active socket connections.
   *
   * @param userId - The user ID
   * @returns True if user has active connections, false otherwise
   */
  isUserOnline(userId: string): boolean {
    const sockets = this.userSockets.get(userId);
    return sockets ? sockets.size > 0 : false;
  }

  /**
   * Cleanup on module destroy
   * Called when the module is being destroyed
   */
  onModuleDestroy() {
    this.userSockets.clear();
    this.socketToUser.clear();
    this.logger.log('Chat gateway cleaned up');
  }
}
