/**
 * Listing Management Error Message Constants
 *
 * This file contains all error messages used in the listing management module.
 */
export enum LISTING_ERRORS {
  LISTING_NOT_FOUND = 'Listing not found',
  UNAUTHORIZED_ACCESS = 'You are not authorized to perform this action',
  INVALID_LISTING_TYPE = 'Invalid listing type provided',
  CREATE_FAILED = 'Failed to create listing',
  UPDATE_FAILED = 'Failed to update listing',
  DELETE_FAILED = 'Failed to delete listing',
  RETRIEVE_FAILED = 'Failed to retrieve listings',
  INVALID_MINIMUM_HOURS = 'Minimum hours must be less than maximum hours',
  IMAGES_REQUIRED = 'At least one image is required',
  TOGGLE_FAVORITE_FAILED = 'Failed to toggle favorite',
}
