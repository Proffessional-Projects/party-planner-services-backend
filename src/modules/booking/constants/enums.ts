export enum BOOKING_SORT {
  MOST_URGENT = 'most_urgent',
  NEWEST = 'newest',
  OLDEST = 'oldest',
  HIGHEST_PRICE = 'highest_price',
  LOWEST_PRICE = 'lowest_price',
  STATUS_PRIORITY = 'status_priority',
}

export enum BOOKING_STATUS {
  NEW_REQUESTS = 'new_requests',
  CONFIRMED = 'confirmed',
  IN_PROGRESS = 'in_progress',
  READY_FOR_PICKUP = 'ready_for_pickup',
  OUT_FOR_DELIVERY = 'out_for_delivery',
  DELIVERED = 'delivered',
  IN_USE = 'in_use',
  AWAITING_RETURN = 'awaiting_return',
  IN_DISPUTE = 'in_dispute',
  RETURNED = 'returned',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  DISPUTE_RESOLVED = 'dispute_resolved',
  REFUNDED = 'refunded',
}

export enum PAYMENT_STATUS {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}
