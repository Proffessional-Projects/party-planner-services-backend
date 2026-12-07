export enum LISTING_TYPE {
  SERVICE = 'service',
  EQUIPMENT = 'equipment',
  PACKAGE = 'package',
}

export enum LISTING_SORT {
  NEWEST = 'newest',
  PRICE_LOW_TO_HIGH = 'price_low_to_high',
  PRICE_HIGH_TO_LOW = 'price_high_to_low',
  TOP_RATED = 'top_rated',
  MOST_BOOKED = 'most_booked',
}

export enum DELIVERY_OPTION {
  VENDOR_LOCATION = 'vendor_location',
  CUSTOMER_LOCATION = 'customer_location',
  PICKUP = 'pickup',
  DELIVERY = 'delivery',
  PICKUP_AND_DELIVERY = 'pickup_and_delivery',
}

export enum RATE_TYPE {
  PERHEAD = 'perHead',
  PERHOUR = 'perHour',
  FIXED = 'fixed',
}

export enum LISTING_STATUS {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  SUSPENDED = 'SUSPENDED',
  REJECTED = 'REJECTED',
}
