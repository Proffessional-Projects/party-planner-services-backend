# Stripe Webhook Module - API Usage

## Endpoint

### Handle Webhook Events

```http
POST /stripe/webhooks
Content-Type: application/json
Stripe-Signature: <signature>
```

**Note:** This endpoint is called by Stripe, not by your application directly.

**Handled Events:**

- `account.updated` - Triggered when account details, capabilities, or onboarding status changes

## Configuration

### Environment Variables

Add the following to your `.env` file:

```env

```

You can get your webhook secret from the Stripe Dashboard:

1. Go to Developers → Webhooks
2. Select your webhook endpoint
3. Click "Reveal" next to "Signing secret"

### Setting Up Webhook in Stripe Dashboard

1. Go to [Stripe Dashboard](https://dashboard.stripe.com/webhooks)
2. Click "Add endpoint"
3. Enter your endpoint URL: `https://yourdomain.com/stripe/webhooks`
4. Select events to listen to:
   - `account.updated` (required for onboarding and capability updates)
5. Copy the "Signing secret" and add it to your `.env` file as ``

## What Gets Updated

When the `account.updated` event is received, the webhook automatically updates:

1. **Onboarding Status** (`onBoardingComplete`):
   - Set to `true` when:
     - `charges_enabled` is `true`
     - `details_submitted` is `true`
     - `payouts_enabled` is `true`

2. **Transfers Capability Status**:
   - `transfersStatus`: The current status ('active', 'pending', 'inactive', or null)
   - `transfersActive`: Boolean flag indicating if transfers are active
   - `transfersPending`: Boolean flag indicating if transfers are pending

## Response

**Success Response:**

```json
{
  "received": true
}
```

**Error Response:**

```json
{
  "status": 400,
  "message": "Webhook signature verification failed"
}
```

## Testing

You can test the webhook using Stripe CLI:

```bash
stripe listen --forward-to localhost:8080/stripe/webhooks
```

This will:

- Forward webhook events to your local server
- Display the webhook signing secret in the terminal
- Show all webhook events in real-time

## Security

The webhook endpoint verifies the signature of each incoming request using Stripe's webhook signature verification. This ensures that:

- The request actually came from Stripe
- The request body hasn't been tampered with
- The request is not a replay attack

If signature verification fails, the request is rejected with a 400 status code.
