export enum BOOKING_ERRORS {
  NOT_FOUND = 'Booking not found',
  CREATE_FAILED = 'Failed to create booking',
  UPDATE_FAILED = 'Failed to update booking',
  DELETE_FAILED = 'Failed to delete booking',
  RETRIEVE_FAILED = 'Failed to retrieve bookings',
  UNAUTHORIZED_ACCESS = 'You are not authorized to access this booking',
  INVALID_LISTING = 'Listing not found',
  LISTING_NOT_AVAILABLE = 'Listing is not available for booking',
  VENDOR_NOT_AVAILABLE = 'Vendor is not available for the requested date and time',
}
