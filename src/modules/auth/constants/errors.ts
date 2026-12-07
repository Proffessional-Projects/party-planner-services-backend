/**
 * Auth Module Error Message Constants
 *
 * This file contains all error messages used in the auth module.
 * Following the project's pattern of using enums for error messages.
 */
export enum AUTH_MODULE_ERRORS {
  BUSINESS_NAME_REQUIRED = 'Business name is required for vendors',
  PIN_LOCATION_REQUIRED = 'Pin location is required for vendors',
  ACCOUNT_DEACTIVATED = 'Your account has been deactivated. Please contact support.',
  NO_PASSWORD_SET = 'No password set for this account. Social login users must use their social provider to authenticate.',
}

