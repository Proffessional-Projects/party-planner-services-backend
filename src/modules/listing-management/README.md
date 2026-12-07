# Listing Management Module

This module handles CRUD operations for vendor listings including services, equipment, and packages.

## Features

- **Create Listing**: Vendors can create new listings (service, equipment, or package)
- **Get All Listings**: Public endpoint to retrieve all active listings with filters
- **Get My Listings**: Vendors can view their own listings
- **Get Listing by ID**: Retrieve detailed information about a specific listing
- **Update Listing**: Vendors can update their own listings
- **Delete Listing**: Soft delete listings (only by owner)
- **Toggle Status**: Activate/deactivate listings

## Listing Types

### 1. Service

- Used for service-based offerings (e.g., DJ services, photography)
- Required field: `serviceDetails.hourlyRate`

### 2. Equipment

- Used for equipment rentals (e.g., sound systems, lighting)
- Required fields: `equipmentDetails.dailyRate`, `equipmentDetails.initialQuantity`

### 3. Package

- Used for bundled offerings (e.g., complete wedding package)
- Required field: `packageDetails.packagePrice`

## API Endpoints

### Create Listing

```
POST /listings
Authorization: Bearer {token}
```

**Note:** `vendorId` is automatically extracted from the JWT token.

**Request Body:**

```json
{
  "listingType": "service",
  "category": "Music & Entertainment",
  "description": "Provide high-energy DJ services for weddings...",
  "location": "San Francisco Bay Area",
  "minimumHours": 4,
  "maximumHours": 8,
  "title": "Complete Wedding DJ Package",
  "images": [{ "url": "path/to/image1.jpg" }, { "url": "path/to/image2.jpg" }],
  "deliveryOptions": "At Your Location",
  "rate": 100,
  "frequency": "hourly",
  "initialQuantity": 1
}
```

### Get All Listings

```
GET /listings?page=1&limit=10&listingType=service&category=Music&location=San Francisco&search=DJ
```

**Query Parameters:**

- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 10)
- `listingType` (optional): Filter by type (service, equipment, package)
- `category` (optional): Filter by category
- `location` (optional): Filter by location
- `search` (optional): Search in title and description

### Get My Listings

```
GET /listings/my-listings?page=1&limit=10
Authorization: Bearer {token}
```

**Note:** Returns listings for the authenticated vendor (extracted from JWT token).

**Query Parameters:**

- `page`, `limit`, `listingType`, `category`, `search`: Same as Get All Listings

### Get Listing by ID

```
GET /listings/:id
```

### Update Listing

```
PATCH /listings/:id
Authorization: Bearer {token}
```

**Note:** Only the listing owner (authenticated vendor) can update their listing.

**Request Body:** (all fields optional)

```json
{
  "title": "Updated Title",
  "description": "Updated description",
  "rate": 120,
  "frequency": "daily"
}
```

### Delete Listing

```
DELETE /listings/:id
Authorization: Bearer {token}
```

**Note:** Only the listing owner (authenticated vendor) can delete their listing.

### Toggle Listing Status

```
PATCH /listings/:id/toggle-status
Authorization: Bearer {token}
```

**Note:** Only the listing owner (authenticated vendor) can toggle their listing status.

## Validation Rules

1. **Rate & Frequency**:
   - `rate` must be a positive number (minimum 0)
   - `frequency` must be one of: hourly, daily, weekly, monthly, yearly

2. **Hours Validation**:
   - `minimumHours` must be less than `maximumHours`
   - Both must be at least 1

3. **Initial Quantity**:
   - Optional field, mainly used for equipment listings
   - If provided, must be at least 1

4. **Images**:
   - At least one image is required

5. **Authorization**:
   - JWT authentication required for create, update, delete, and my-listings operations
   - `vendorId` is automatically extracted from the authenticated user's JWT token
   - Only the listing owner can update, delete, or toggle their listing status

## Response Format

All endpoints return responses in the following format:

```json
{
  "data": { ... },
  "status": 200,
  "message": "Success message"
}
```

## Authentication & Authorization

### Public Endpoints (No Authentication)
- `GET /listings` - Browse all listings
- `GET /listings/:id` - View listing details

### Protected Endpoints (JWT Required)
- `POST /listings` - Create listing
- `GET /listings/my-listings` - Get authenticated vendor's listings
- `PATCH /listings/:id` - Update listing (owner only)
- `DELETE /listings/:id` - Delete listing (owner only)
- `PATCH /listings/:id/toggle-status` - Toggle status (owner only)

### How to Authenticate
Include the JWT token in the Authorization header:
```
Authorization: Bearer {your-jwt-token}
```

## Error Codes

- `400` - Bad Request (validation errors)
- `401` - Unauthorized (missing or invalid JWT token)
- `403` - Forbidden (not the listing owner)
- `404` - Not Found (listing doesn't exist)
- `500` - Internal Server Error

## Database Schema

### Listing Schema

- `vendorId`: Reference to User (vendor)
- `listingType`: enum ['service', 'equipment', 'package']
- `category`: string
- `description`: string
- `location`: string
- `minimumHours`: number
- `maximumHours`: number
- `title`: string
- `images`: array of {url: string}
- `deliveryOptions`: string
- `rate`: number (required)
- `frequency`: enum ['hourly', 'daily', 'weekly', 'monthly', 'yearly']
- `initialQuantity`: number (optional, can be null)
- `isActive`: boolean (default: true)
- `isDeleted`: boolean (default: false)
- `createdAt`: timestamp
- `updatedAt`: timestamp
