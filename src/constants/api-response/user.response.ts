export enum UserSuccessMessages {
  CREATED = 'User created successfully',
  RETRIEVED = 'User retrieved successfully',
  RETRIEVED_ALL = 'Users retrieved successfully',
  UPDATED = 'User updated successfully',
  DELETED = 'User deleted successfully',
  EMAIL_UPDATED = 'Email updated successfully',
  AVAILABILITY_UPDATED = 'Availability updated successfully',
  AVAILABILITY_RETRIEVED = 'Availability retrieved successfully',
  AVAILABILITY_TOGGLED = 'Availability toggled successfully',
}

export enum UserErrorMessages {
  NOT_FOUND = 'User not found',
  ALREADY_EXISTS = 'User with this email already exists',
  INVALID_CREDENTIALS = 'Invalid credentials',
  UNAUTHORIZED = 'Unauthorized access',
  INVALID_TOKEN = 'Invalid or expired token',
  INVALID_PASSWORD = 'Invalid password',
  NO_TIME_SLOTS_SET = 'Please set time slots before accepting bookings',
}
