# Natours Application

Tour booking app built with Node.js, Express, MongoDB, Mongoose, Pug and
Flutterwave hosted checkout.

## Setup

```bash
npm install
npm start        # development (nodemon)
npm run start:prod
```

`start:prod` expects `NODE_ENV=production` to be set by the host. Production
must be served over HTTPS because auth cookies are `secure`.

## Configuration

All settings live in a single gitignored `config.env` file. Important values:

```env
NODE_ENV=development
PORT=3000
DATABASE=mongodb://USER:<db_password>@HOST/...
DATABASE_PASSWORD=...
JWT_SECRET=...
JWT_REFRESH_SECRET=...

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USERNAME=you@gmail.com
EMAIL_PASSWORD=your-app-password
EMAIL_FROM=Natours <you@gmail.com>

FLW_SECRET_KEY=...
FLW_CURRENCY=NGN
FLW_SECRET_HASH=...
BASE_URL=https://your-domain.com
FLW_REDIRECT_URL=https://your-domain.com/api/v1/payments/callback
```

For a Gmail app password, spaces are optional; the app strips them before
connecting.

## Payments (Flutterwave)

Tour bookings use Flutterwave hosted checkout. The browser is sent to
Flutterwave to pay, then Flutterwave returns to
`/api/v1/payments/callback`. The server verifies the transaction with the
Flutterwave API before creating the booking.

Set the webhook URL in the Flutterwave dashboard to:

```
https://your-domain.com/api/v1/payments/webhook
```

The webhook uses the same verification logic and is authenticated with the
`verif-hash` header, which must match `FLW_SECRET_HASH`. Webhooks are rejected
until the dashboard and `config.env` use the same value.

Note: `FLW_CURRENCY=NGN` charges database prices as NGN. The seeded tour prices
are USD-style numbers, so convert them before accepting real NGN payments (or
keep `USD` if your account supports it).

## Dev scripts

- `node test-api.js` – end-to-end API/UI regression suite (development only).
- `node setup-test-users.js` – creates test users. Requires
  `ALLOW_TEST_USER_SETUP=true`.
- `node dev-data/data/import-dev-data.js --import` – imports seed data.
- `node dev-data/data/import-dev-data.js --delete` – wipes data. Requires
  `ALLOW_DB_DELETE=true`.

These scripts refuse to run in production. Never point them at the production
database.
