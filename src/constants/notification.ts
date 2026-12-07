export enum NotificationType {
  BOOKING_CREATED = 'booking_created',
  BOOKING_CONFIRMED = 'booking_confirmed',
  BOOKING_COMPLETED = 'booking_completed',
  // Vendor notifications
  LISTING_APPROVED = 'listing_approved',
  LISTING_REJECTED = 'listing_rejected',
  LISTING_SUSPENDED = 'listing_suspended',
  // Admin notifications
  ADMIN_NEW_USER_REGISTERED = 'admin_new_user_registered',
  ADMIN_NEW_VENDOR_REGISTERED = 'admin_new_vendor_registered',
  ADMIN_NEW_BOOKING_CREATED = 'admin_new_booking_created',
  ADMIN_VENDOR_PROFILE_UPDATED = 'admin_vendor_profile_updated',
  ADMIN_NEW_LISTING_CREATED = 'admin_new_listing_created',
  // Dispute notifications
  DISPUTE_OPENED = 'dispute_opened',
  DISPUTE_RESOLVED = 'dispute_resolved',
  DISPUTE_REFUNDED = 'dispute_refunded',
  ADMIN_DISPUTE_OPENED = 'admin_dispute_opened',
}

export const NotificationTypeToMessageMap: Record<NotificationType, string> = {
  [NotificationType.BOOKING_CREATED]:
    'You have received a new booking request for {listingTitle}',
  [NotificationType.BOOKING_CONFIRMED]:
    'Your booking for {listingTitle} has been confirmed by the vendor',
  [NotificationType.BOOKING_COMPLETED]:
    'Your booking for {listingTitle} has been marked as completed. You have 2 days to open a dispute if needed.',
  // Vendor notification messages
  [NotificationType.LISTING_APPROVED]:
    'Your listing "{listingTitle}" has been approved and is now live',
  [NotificationType.LISTING_REJECTED]:
    'Your listing "{listingTitle}" has been rejected',
  [NotificationType.LISTING_SUSPENDED]:
    'Your listing "{listingTitle}" has been suspended',
  // Admin notification messages
  [NotificationType.ADMIN_NEW_USER_REGISTERED]:
    'A new user has registered: {userName} ({userEmail})',
  [NotificationType.ADMIN_NEW_VENDOR_REGISTERED]:
    'A new vendor requires approval: {vendorName} ({vendorType})',
  [NotificationType.ADMIN_NEW_BOOKING_CREATED]:
    'New booking created for {listingTitle} by {customerName}',
  [NotificationType.ADMIN_VENDOR_PROFILE_UPDATED]:
    'Vendor profile updated: {vendorName} - Status changed to {status}',
  [NotificationType.ADMIN_NEW_LISTING_CREATED]:
    'New listing created: {listingTitle} by {vendorName}',
  // Dispute notification messages
  [NotificationType.DISPUTE_OPENED]:
    'A dispute has been opened for booking "{bookingTitle}"',
  [NotificationType.DISPUTE_RESOLVED]:
    'Your dispute has been resolved',
  [NotificationType.DISPUTE_REFUNDED]:
    'A refund has been processed for your dispute',
  [NotificationType.ADMIN_DISPUTE_OPENED]:
    'New dispute opened for booking "{bookingTitle}" by {customerName}',
};
