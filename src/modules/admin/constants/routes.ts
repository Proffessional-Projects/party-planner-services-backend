/**
 * Admin Module Route Constants
 */
export const ADMIN_ROUTES = {
  BASE: 'admin',
  USERS: {
    BASE: 'users',
    LIST: 'users',
    UPDATE_STATUS: 'users/:id/status',
  },
  VENDORS: {
    BASE: 'vendors',
    PENDING: 'vendors/pending',
    UPDATE_STATUS: 'vendors/:id/status',
  },
  LISTINGS: {
    BASE: 'listings',
    UPDATE_STATUS: 'listings/:id/status',
  },
  DASHBOARD: 'dashboard',
};
