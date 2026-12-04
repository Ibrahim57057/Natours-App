const Booking = require('../models/bookingModel');
const Tour = require('../models/tourModel');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');

const MAX_PER_BOOKING = 1;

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

const refreshSoldOut = (tour, entry) => {
  if (!entry) return;
  entry.soldOut = (entry.participants || 0) >= tour.maxGroupSize;
};

// Create a booking by selecting one of the tour dates. This endpoint is for
// staff only: normal users must pay through Flutterwave, which creates the
// booking in the payment callback/webhook.
exports.createBooking = catchAsync(async (req, res, next) => {
  if (req.user.role === 'user') {
    return next(
      new AppError(
        'Please complete payment through Flutterwave to book this tour.',
        403,
      ),
    );
  }

  const tourId = req.params.tourId || req.body.tour;
  const tour = await Tour.findById(tourId);

  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  // Admins may book on behalf of another user. Everyone else books for
  // themselves, even if they try to send a different user id.
  const userId =
    req.user.role === 'admin' && req.body.user
      ? req.body.user
      : req.user.id;

  const existing = await Booking.findOne({ tour: tour._id, user: userId });
  if (existing) {
    return next(
      new AppError('You have already booked this tour.', 400),
    );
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

  entry.participants = (entry.participants || 0) + MAX_PER_BOOKING;
  entry.soldOut = entry.participants >= tour.maxGroupSize;
  await tour.save();

  const booking = await Booking.create({
    tour: tour._id,
    user: userId,
    date: dateValue(entry),
    participants: MAX_PER_BOOKING,
    price: tour.price,
    paid: true,
  });

  res.status(201).json({
    status: 'success',
    data: {
      data: booking,
    },
  });
});

exports.getAllBooking = catchAsync(async (req, res, next) => {
  const filter = {};

  if (req.params.tourId) filter.tour = req.params.tourId;
  if (req.params.userId) filter.user = req.params.userId;

  // Regular users only see their own bookings.
  if (req.user && req.user.role === 'user') {
    if (req.params.userId && req.params.userId !== req.user.id) {
      return next(
        new AppError('You can only view your own bookings.', 403),
      );
    }
    filter.user = req.user.id;
  }

  const bookings = await Booking.find(filter).sort('-createdAt');

  res.status(200).json({
    status: 'success',
    result: bookings.length,
    data: {
      data: bookings,
    },
  });
});

exports.getBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id);

  if (!booking) {
    return next(new AppError('No booking found with that ID', 404));
  }

  if (
    req.user.role === 'user' &&
    booking.user._id.toString() !== req.user.id
  ) {
    return next(new AppError('You can only view your own bookings.', 403));
  }

  res.status(200).json({
    status: 'success',
    data: {
      data: booking,
    },
  });
});

exports.updateBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id);

  if (!booking) {
    return next(new AppError('No booking found with that ID', 404));
  }

  // Admins/lead guides can edit any booking; a regular user may only cancel
  // or update their own booking's paid flag.
  const isOwner = booking.user._id.toString() === req.user.id;
  if (req.user.role === 'user' && !isOwner) {
    return next(new AppError('You can only edit your own bookings.', 403));
  }

  if (req.body.paid !== undefined) booking.paid = req.body.paid;

  if (req.user.role !== 'user' && req.body.date) {
    const tour = await Tour.findById(booking.tour._id || booking.tour);
    if (!tour) return next(new AppError('No tour found with that ID', 404));

    const newEntry = findDateEntry(tour, req.body.date);
    if (!newEntry || !isAvailable(tour, newEntry)) {
      return next(new AppError('That tour date is not available.', 400));
    }

    const oldEntry = findDateEntry(tour, booking.date);
    if (oldEntry && oldEntry._id.toString() !== newEntry._id.toString()) {
      oldEntry.participants = Math.max((oldEntry.participants || 1) - 1, 0);
      refreshSoldOut(tour, oldEntry);
      newEntry.participants = (newEntry.participants || 0) + 1;
      newEntry.soldOut = newEntry.participants >= tour.maxGroupSize;
      booking.date = dateValue(newEntry);
      await tour.save();
    }
  }

  await booking.save();

  res.status(200).json({
    status: 'success',
    data: {
      data: booking,
    },
  });
});

exports.deleteBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id);

  if (!booking) {
    return next(new AppError('No booking found with that ID', 404));
  }

  const isOwner = booking.user._id.toString() === req.user.id;
  if (req.user.role === 'user' && !isOwner) {
    return next(new AppError('You can only cancel your own bookings.', 403));
  }

  const tour = await Tour.findById(booking.tour._id || booking.tour);
  if (tour) {
    const entry = findDateEntry(tour, booking.date);
    if (entry) {
      entry.participants = Math.max(
        (entry.participants || 1) - (booking.participants || 1),
        0,
      );
      refreshSoldOut(tour, entry);
      await tour.save();
    }
  }

  await Booking.findByIdAndDelete(booking._id);

  res.status(204).json({
    status: 'success',
    data: null,
  });
});
