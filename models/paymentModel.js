const mongoose = require('mongoose');

// A payment attempt is stored before the customer is sent to Flutterwave so
// the callback can be matched safely, even without the user's session cookie.
const paymentSchema = new mongoose.Schema(
  {
    txRef: {
      type: String,
      required: true,
      unique: true,
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: true,
    },
    tour: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tour',
      required: true,
    },
    dateEntryId: {
      type: mongoose.Schema.ObjectId,
      required: true,
    },
    date: {
      type: Date,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Payment amount cannot be negative'],
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'paid', 'failed'],
      default: 'pending',
    },
    transactionId: String,
    flwRef: String,
    booking: {
      type: mongoose.Schema.ObjectId,
      ref: 'Booking',
    },
    failureReason: String,
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ tour: 1, createdAt: -1 });

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;
