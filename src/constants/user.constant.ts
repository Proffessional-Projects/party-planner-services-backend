export enum USER_ROLES {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
  VENDOR = 'VENDOR',
}

export enum USER_STATUS {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  PENDING = 'PENDING',
  UNAPPROVED = 'UNAPPROVED',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum VENDOR_TYPE {
  DJ = 'DJ',
  CATERING = 'CATERING',
  PHOTOGRAPHER = 'PHOTOGRAPHER',
  DECORATOR = 'DECORATOR',
  EQUIPMENT_RENTAL = 'EQUIPMENT_RENTAL',
  ENTERTAINMENT = 'ENTERTAINMENT',
  OTHER = 'OTHER',
}

export const NOT_ALLOWED_USERS = [
  USER_STATUS.INACTIVE,
  USER_STATUS.SUSPENDED,
  // Note: PENDING and UNAPPROVED users can still access protected routes
  // They just haven't verified email or been approved yet
];

export const WEEK_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export type WeekDay = (typeof WEEK_DAYS)[number];
