# Natours Application

Built using modern technologies: node.js, express, mongoDB, mongoose and friends 😊

## Payments (Flutterwave)

Tour bookings use Flutterwave hosted checkout. Add these values to `config.env`:

```
FLW_SECRET_KEY=your_flutterwave_secret_key
FLW_CURRENCY=USD
# Public URL Flutterwave should send the customer back to.
FLW_REDIRECT_URL=https://your-domain.com/api/v1/payments/callback
# Secret hash from the Flutterwave dashboard (Settings -> Webhooks).
FLW_SECRET_HASH=your_dashboard_secret_hash
```

The browser is sent to Flutterwave to pay. Flutterwave returns to
`/api/v1/payments/callback`, where the server verifies the transaction with the
Flutterwave API before creating the booking. A booking is only created after a
successful verification.

Set the webhook URL in the Flutterwave dashboard to:

```
https://your-domain.com/api/v1/payments/webhook
```

The webhook is used when the customer closes the browser before the redirect
finishes. It uses the same verification logic and is authenticated with the
`verif-hash` header. Without `FLW_SECRET_HASH`, the webhook endpoint returns 503.

