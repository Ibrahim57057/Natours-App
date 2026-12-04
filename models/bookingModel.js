const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  tour: {
    type: mongoose.Schema.ObjectId,
    ref: 'Tour',
    required: [true, 'Booking must belong to a Tour!'],
  },
  user: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
    required: [true, 'Booking must belong to a User!'],
  },
  date: {
    type: Date,
    required: [true, 'Booking must have a tour date!'],
  },
  participants: {
    type: Number,
    default: 1,
    min: [1, 'A booking must include at least one participant'],
  },
  price: {
    type: Number,
    required: [true, 'Booking must have a price'],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  paid: {
    type: Boolean,
    default: true,
  },
  paymentReference: {
    type: String,
    index: { unique: true, sparse: true },
  },
  transactionId: String,
});

// Model-level duplicate protection: one booking per user per tour.
bookingSchema.index({ tour: 1, user: 1 }, { unique: true });

bookingSchema.pre(/^find/, function () {
  this.populate('user').populate({
    path: 'tour',
    select: 'name slug imageCover price maxGroupSize startDates',
  });
});

const Booking = mongoose.model('Booking', bookingSchema);

module.exports = Booking;
