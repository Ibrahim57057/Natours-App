const express = require('express');
const bookingController = require('../controllers/bookingController');
const paymentController = require('../controllers/paymentController');
const authController = require('../controllers/authController');

const router = express.Router({ mergeParams: true });

// Every booking route requires a logged-in user.
router.use(authController.protect);

// Backwards-compatible name for the old Stripe checkout endpoint. It now
// creates a Flutterwave hosted checkout instead.
router.post(
  '/checkout-session/:tourId',
  paymentController.createCheckout,
);

router
  .route('/')
  .get(bookingController.getAllBooking)
  .post(bookingController.createBooking);

router
  .route('/:id')
  .get(bookingController.getBooking)
  .patch(bookingController.updateBooking)
  .delete(bookingController.deleteBooking);

module.exports = router;
