const express = require('express');
const paymentController = require('../controllers/paymentController');
const authController = require('../controllers/authController');

const router = express.Router();

// Flutterwave redirects the browser here, so this route must stay public.
router.get('/callback', paymentController.callback);

// Flutterwave calls this route directly, so it must also stay public. The
// handler authenticates the request with the dashboard secret hash.
router.post('/webhook', paymentController.webhook);

// Everything else requires a logged-in user.
router.use(authController.protect);

router.post('/checkout/:tourId', paymentController.createCheckout);
router.get('/status/:txRef', paymentController.getPaymentStatus);

module.exports = router;
