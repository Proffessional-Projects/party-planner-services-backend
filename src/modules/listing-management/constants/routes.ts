/**
 * Listing Management Route Constants
 *
 * This file contains all route paths used in the listing management module.
 */
export enum LISTING_ROUTES {
  BASE = 'listings',
  CREATE = '',
  GET_ALL = '',
  GET_BY_ID = ':id',
  UPDATE = ':id',
  DELETE = ':id',
  TOGGLE_STATUS = ':id/toggle-status',
  MY_LISTINGS = 'my-listings',
  HAS_CREATED = 'has-created',
  TOGGLE_FAVORITE = ':id/toggle-favorite',
}
