const crypto = require('crypto');
const Booking = require('../models/bookingModel');
const Tour = require('../models/tourModel');
const Payment = require('../models/paymentModel');
const flutterwave = require('../utils/flutterwave');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');

const MAX_PER_BOOKING = 1;

const currency = () =>
  (process.env.FLW_CURRENCY || 'USD').trim().toUpperCase();

const dateValue = (entry) => (entry && entry.date ? entry.date : entry);

const findDateEntry = (tour, requested) => {
  if (!requested) return null;

  if (tour.startDates && tour.startDates.id) {
    const byId = tour.startDates.id(requested);
    if (byId) return byId;
  }

  const wanted = new Date(requested).getTime();

  return (tour.startDates || []).find((entry) => {
    const value = dateValue(entry);
    return value && new Date(value).getTime() === wanted;
  });
};

const isAvailable = (tour, entry) =>
  entry &&
  !entry.soldOut &&
  (entry.participants || 0) + MAX_PER_BOOKING <= tour.maxGroupSize;

const callbackUrl = (req) => {
  if (process.env.FLW_REDIRECT_URL) return process.env.FLW_REDIRECT_URL.trim();

  // Useful when a public tunnel (for example ngrok) is exposed via BASE_URL.
  if (process.env.BASE_URL) {
    return `${process.env.BASE_URL.trim().replace(/\/$/, '')}/api/v1/payments/callback`;
  }

  return `${req.protocol}://${req.get('host')}/api/v1/payments/callback`;
};

const failureRedirect = (res, reason) =>
  res.redirect(
    `/my-tours?payment=failed&reason=${encodeURIComponent(
      reason || 'The payment was not completed.',
    )}`,
  );

const successRedirect = (res) => res.redirect('/my-tours?payment=success');

const markFailed = async (payment, reason) => {
  payment.status = 'failed';
  payment.failureReason = reason;
  try {
    await payment.save();
  } catch (err) {
    // Nothing more we can do if saving the failure itself fails.
  }
};

const constantTimeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));

  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
};

// Verify a payment with Flutterwave and create the booking exactly once. Both
// the browser redirect and the webhook call this function.
const processSuccessfulPayment = async (payment, transactionId) => {
  if (!payment) {
    return { status: 'failed', reason: 'Unknown payment reference.' };
  }

  if (payment.status === 'paid') {
    return { status: 'paid', booking: payment.booking };
  }

  // Claim the payment atomically so repeat callbacks/webhooks cannot book twice.
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'failed'] } },
    { status: 'processing' },
    { new: true },
  );

  if (!claimed) {
    const fresh = await Payment.findById(payment._id);
    if (fresh && fresh.status === 'paid') {
      return { status: 'paid', booking: fresh.booking };
    }
    return {
      status: fresh ? fresh.status : 'failed',
      reason: 'This payment is already being processed.',
    };
  }

  if (!transactionId) {
    await markFailed(claimed, 'Missing Flutterwave transaction id.');
    return { status: 'failed', reason: 'Missing Flutterwave transaction id.' };
  }

  let verification;
  try {
    verification = await flutterwave.verifyTransaction(transactionId);
  } catch (err) {
    await markFailed(claimed, err.message);
    return { status: 'failed', reason: err.message };
  }

  const data = (verification && verification.data) || {};
  const expectedCurrency = currency();
  const isValid =
    verification &&
    verification.status === 'success' &&
    data.status === 'successful' &&
    String(data.tx_ref) === String(claimed.txRef) &&
    Number(data.amount) >= Number(claimed.amount) &&
    String(data.currency || '').toUpperCase() === expectedCurrency;

  if (!isValid) {
    const reason =
      'Flutterwave could not confirm that the payment was successful.';
    await markFailed(claimed, reason);
    return { status: 'failed', reason };
  }

  try {
    const tour = await Tour.findById(claimed.tour);
    if (!tour) {
      await markFailed(claimed, 'The tour no longer exists.');
      return { status: 'failed', reason: 'The tour no longer exists.' };
    }

    const alreadyBooked = await Booking.findOne({
      tour: tour._id,
      user: claimed.user,
    });

    if (alreadyBooked) {
      claimed.status = 'paid';
      claimed.transactionId = String(data.id || transactionId);
      claimed.flwRef = data.flw_ref || undefined;
      claimed.booking = alreadyBooked._id;
      await claimed.save();
      return { status: 'paid', booking: alreadyBooked._id };
    }

    const entry =
      (tour.startDates && tour.startDates.id(claimed.dateEntryId)) ||
      findDateEntry(tour, claimed.date);

    if (!entry || !isAvailable(tour, entry)) {
      const reason = 'This tour date is no longer available.';
      await markFailed(claimed, reason);
      return { status: 'failed', reason };
    }

    entry.participants = (entry.participants || 0) + MAX_PER_BOOKING;
    entry.soldOut = entry.participants >= tour.maxGroupSize;
    await tour.save();

    let booking;
    try {
      booking = await Booking.create({
        tour: tour._id,
        user: claimed.user,
        date: dateValue(entry),
        participants: MAX_PER_BOOKING,
        price: claimed.amount,
        paid: true,
        paymentReference: claimed.txRef,
        transactionId: String(data.id || transactionId),
      });
    } catch (err) {
      // A parallel request may have created the booking already.
      if (err.code === 11000) {
        booking = await Booking.findOne({
          tour: tour._id,
          user: claimed.user,
        });
      } else {
        throw err;
      }
    }

    claimed.status = 'paid';
    claimed.transactionId = String(data.id || transactionId);
    claimed.flwRef = data.flw_ref || undefined;
    if (booking) claimed.booking = booking._id;
    await claimed.save();

    return { status: 'paid', booking: booking && booking._id };
  } catch (err) {
    const reason =
      'Your payment succeeded but the booking could not be completed. Please contact support.';
    await markFailed(claimed, err.message || reason);
    return { status: 'failed', reason };
  }
};

// Create a Flutterwave hosted checkout link for a tour date.
exports.createCheckout = catchAsync(async (req, res, next) => {
  const tourId = req.params.tourId || req.body.tourId || req.body.tour;
  const tour = await Tour.findById(tourId);

  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const existing = await Booking.findOne({
    tour: tour._id,
    user: req.user.id,
  });
  if (existing) {
    return next(new AppError('You have already booked this tour.', 400));
  }

  const requestedDate = req.body.date || req.body.tourDateId;
  const entry = findDateEntry(tour, requestedDate);

  if (!entry) {
    return next(
      new AppError('Please select one of the available tour dates.', 400),
    );
  }

  if (!isAvailable(tour, entry)) {
    return next(new AppError('This tour date is sold out.', 400));
  }

  const amount = Number(tour.price) * MAX_PER_BOOKING;
  if (!Number.isFinite(amount) || amount <= 0) {
    return next(
      new AppError('This tour does not have a valid price to pay.', 400),
    );
  }

  const txRef = `NATOURS-${Date.now()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;

  const payment = await Payment.create({
    txRef,
    user: req.user.id,
    tour: tour._id,
    dateEntryId: entry._id,
    date: dateValue(entry),
    amount,
    currency: currency(),
  });

  let result;
  try {
    result = await flutterwave.initializePayment({
      tx_ref: txRef,
      amount,
      currency: currency(),
      redirect_url: callbackUrl(req),
      customer: {
        email: req.user.email,
        name: req.user.name,
      },
      customizations: {
        title: `Natours - ${tour.name}`,
        description: `Booking for ${new Date(dateValue(entry)).toDateString()}`,
      },
      meta: {
        tourId: String(tour._id),
        userId: String(req.user.id),
        dateEntryId: String(entry._id),
        txRef,
      },
    });
  } catch (err) {
    await markFailed(payment, err.message);
    return next(err);
  }

  const link = result && result.data && result.data.link;
  if (!link) {
    await markFailed(payment, 'Flutterwave did not return a payment link.');
    return next(
      new AppError('Flutterwave did not return a payment link.', 502),
    );
  }

  res.status(200).json({
    status: 'success',
    data: {
      link,
      txRef,
      amount,
      currency: currency(),
    },
  });
});

// Flutterwave sends the customer back here. The payment is verified with the
// Flutterwave API before a booking is created, so the redirect parameters are
// never trusted on their own.
exports.callback = async (req, res) => {
  const { tx_ref: txRef, transaction_id: transactionId, status } = req.query;

  if (!txRef) {
    return failureRedirect(res, 'Missing payment reference.');
  }

  const payment = await Payment.findOne({ txRef: String(txRef) });

  if (!payment) {
    return failureRedirect(res, 'Unknown payment reference.');
  }

  if (payment.status === 'paid') {
    return successRedirect(res);
  }

  if (String(status || '').toLowerCase() !== 'successful' || !transactionId) {
    await markFailed(payment, 'Payment was cancelled or not completed.');
    return failureRedirect(res, 'Payment was cancelled or not completed.');
  }

  const result = await processSuccessfulPayment(payment, transactionId);

  if (result.status === 'paid') {
    return successRedirect(res);
  }

  return failureRedirect(res, result.reason);
};

// Flutterwave webhook. It is used when the customer closes the browser before
// being redirected back to the app, and it also retries failed deliveries.
exports.webhook = async (req, res) => {
  const secretHash = (process.env.FLW_SECRET_HASH || '').trim();

  if (!secretHash) {
    return res.status(503).json({
      status: 'error',
      message: 'Flutterwave webhook hash is not configured.',
    });
  }

  const receivedHash = req.headers['verif-hash'];

  if (!receivedHash || !constantTimeEqual(receivedHash, secretHash)) {
    return res.status(401).json({
      status: 'error',
      message: 'Invalid webhook signature.',
    });
  }

  const payload = req.body || {};
  const data = payload.data || payload;
  const txRef = data.tx_ref;

  if (!txRef) {
    return res.status(200).json({
      status: 'ignored',
      message: 'No tx_ref in webhook payload.',
    });
  }

  const payment = await Payment.findOne({ txRef: String(txRef) });

  if (!payment) {
    // Return 200 so Flutterwave does not retry an unknown reference forever.
    return res.status(200).json({
      status: 'ignored',
      message: 'Unknown payment reference.',
    });
  }

  if (String(data.status || '').toLowerCase() !== 'successful') {
    if (payment.status !== 'paid') {
      await markFailed(
        payment,
        'Flutterwave reported that the payment was not successful.',
      );
    }
    return res.status(200).json({
      status: 'success',
      message: 'Payment was not successful.',
    });
  }

  const result = await processSuccessfulPayment(
    payment,
    data.id || payment.transactionId,
  );

  if (result.status === 'paid') {
    return res.status(200).json({
      status: 'success',
      message: 'Booking confirmed.',
    });
  }

  return res.status(200).json({
    status: 'ignored',
    message: result.reason || 'Could not process the payment.',
  });
};

// Small authenticated endpoint used by the browser to confirm a payment.
exports.getPaymentStatus = catchAsync(async (req, res, next) => {
  const payment = await Payment.findOne({ txRef: req.params.txRef });

  if (!payment) {
    return next(new AppError('No payment found with that reference.', 404));
  }

  if (req.user.role === 'user' && payment.user.toString() !== req.user.id) {
    return next(new AppError('You can only view your own payments.', 403));
  }

  res.status(200).json({
    status: 'success',
    data: {
      txRef: payment.txRef,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      booking: payment.booking,
    },
  });
});
