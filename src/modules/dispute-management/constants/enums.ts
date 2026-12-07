export enum DISPUTE_STATUS {
  OPEN = 'open',
  UNDER_REVIEW = 'under_review',
  RESOLVED = 'resolved',
  REFUNDED = 'refunded',
  CLOSED = 'closed',
}

export enum DISPUTE_SORT {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  STATUS_PRIORITY = 'status_priority',
}

// Dispute window in milliseconds (2 days)
export const DISPUTE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

// Dispute window in days
export const DISPUTE_WINDOW_DAYS = 2;
