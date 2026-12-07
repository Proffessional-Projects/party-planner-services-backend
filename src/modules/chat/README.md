# Chat Module - API Usage

## Overview

The Chat module supports both **general chats** and **listing-specific chats**:
- **General Chat**: Conversations between two users (no listing associated)
- **Listing-Specific Chat**: Conversations about a particular listing (e.g., venue, catering)

Each user pair can have multiple chat rooms - one general chat and one chat per listing.

## Endpoints

### Get User Rooms

```http
GET /chat/rooms?userId=user-id&page=1&limit=20
```

**Query Parameters:**

- `userId`: string (required)
- `page`: number (optional, default: 1)
- `limit`: number (optional, default: 20, max: 100)

**Response:**

```json
{
  "rooms": [
    {
      "id": "room-id",
      "participants": ["user1-id", "user2-id"],
      "listingId": {
        "id": "listing-id",
        "title": "Beach House Party Venue",
        "images": ["url1", "url2"],
        "rate": 500
      },
      "lastMessage": {
        "content": "Is this venue available on Friday?",
        "createdAt": "2024-01-01T00:00:00Z"
      },
      "unreadCount": 5
    },
    {
      "id": "room-id-2",
      "participants": ["user1-id", "user3-id"],
      "listingId": null,
      "lastMessage": {
        "content": "Hey, how are you?",
        "createdAt": "2024-01-01T00:00:00Z"
      },
      "unreadCount": 0
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 10
  }
}
```

**Notes:**
- If `listingId` is `null`, it's a general chat
- If `listingId` is populated, it's a listing-specific chat

### Get Room By ID

```http
GET /chat/rooms/:roomId?userId=user-id
```

**Query Parameters:**

- `userId`: string (required)

**Response:**

```json
{
  "id": "room-id",
  "participants": ["user1-id", "user2-id"],
  "listingId": {
    "id": "listing-id",
    "title": "Beach House Party Venue"
  },
  "createdAt": "2024-01-01T00:00:00Z"
}
```

### Get or Create Room with User

```http
GET /chat/rooms/user/:otherUserId?userId=current-user-id&listingId=listing-id
```

**Query Parameters:**

- `userId`: string (required) - Current user's ID
- `listingId`: string (optional) - Listing ID to associate the chat with

**Examples:**

```http
# General chat (no listing)
GET /chat/rooms/user/vendor-id?userId=customer-id

# Listing-specific chat
GET /chat/rooms/user/vendor-id?userId=customer-id&listingId=listing-id
```

**Response:**

```json
{
  "id": "room-id",
  "participants": ["current-user-id", "other-user-id"],
  "listingId": "listing-id",
  "createdAt": "2024-01-01T00:00:00Z"
}
```

**Behavior:**
- If a room already exists for these users and listing, returns that room
- If no room exists, creates a new one
- Two users can have multiple rooms: one general + one per listing

### Get Room Messages

```http
GET /chat/rooms/:roomId/messages?userId=user-id&page=1&limit=20
```

**Query Parameters:**

- `userId`: string (required)
- `page`: number (optional, default: 1)
- `limit`: number (optional, default: 20, max: 100)

**Response:**

```json
{
  "messages": [
    {
      "id": "message-id",
      "content": "Hello",
      "senderId": "user-id",
      "read": false,
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100
  }
}
```

### Send Message

```http
POST /chat/rooms/:roomId/messages?userId=sender-id
Content-Type: application/json
```

**Request Body:**

```json
{
  "content": "Hello, how are you?"
}
```

**Response:**

```json
{
  "id": "message-id",
  "content": "Hello, how are you?",
  "senderId": "sender-id",
  "roomId": "room-id",
  "read": false,
  "createdAt": "2024-01-01T00:00:00Z"
}
```

### Mark Messages as Read

```http
PATCH /chat/rooms/:roomId/mark-read?userId=user-id
Content-Type: application/json
```

**Request Body (Optional):**

```json
{
  "messageIds": ["msg1", "msg2"]
}
```

If `messageIds` is not provided, marks all unread messages as read.

**Response:**

```json
{
  "message": "Messages marked as read",
  "updatedCount": 5
}
```

### Mark All as Read if Last Read

```http
PATCH /chat/rooms/:roomId/mark-all-read-if-last-read?userId=user-id
```

**Response:**

```json
{
  "message": "Messages marked as read",
  "updatedCount": 3
}
```

### Get Unread Count

```http
GET /chat/rooms/:roomId/unread-count?userId=user-id
```

**Response:**

```json
{
  "unreadCount": 5
}
```

### Get All Unread Counts

```http
GET /chat/unread-counts?userId=user-id
```

**Query Parameters:**

- `userId`: string (required) - The ID of the user

**Description:**
Returns the total sum of all unread message counts across all rooms for the user.
Uses efficient MongoDB aggregation to sum all `count` fields from the `ChatUnreadCount` collection where `userId` matches.

**Response:**

```json
{
  "status": 200,
  "message": "All unread counts retrieved successfully",
  "data": {
    "totalUnreadMessagesCount": 8
  }
}
```

**Example:**
If the database has these records for userId `69368caae25d6da59d73db6a`:
- Room 1: count = 2
- Room 2: count = 4
- Room 3: count = 0

The API will return: `{ "totalUnreadMessagesCount": 6 }`

**Notes:**
- Sums ALL counts for the user, including zero counts
- Uses MongoDB aggregation for optimal performance
- Returns 0 if user has no unread count records

### Delete Room

```http
DELETE /chat/rooms/:roomId?userId=user-id
```

**Response:**

```json
{
  "message": "Room deleted successfully"
}
```
