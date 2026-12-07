/**
 * Stripe Route Constants
 *
 * This file contains all route paths used in the stripe module.
 */
export enum STRIPE_ROUTES {
  BASE = 'stripe/webhooks',
  ACCOUNT = `${BASE}/account`,
  PAYMENT = `${BASE}/payment`,
}
