export const DISPUTE_ROUTES = {
  BASE: 'disputes',
  CREATE: '',
  GET_ALL: '',
  GET_BY_ID: ':id',
  UPDATE: ':id',
  RESOLVE: ':id/resolve',
  REFUND: ':id/refund',
  GET_BY_BOOKING: 'booking/:bookingId',
  CHECK_ELIGIBILITY: 'booking/:bookingId/eligibility',
} as const;
