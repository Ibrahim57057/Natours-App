const Review = require('../models/reviewModel');
const Booking = require('../models/bookingModel');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');
const factory = require('./handleFactory');

exports.setTourUserIds = (req, res, next) => {
  // Allow nested routes
  if (!req.body.tour) req.body.tour = req.params.tourId;
  if (!req.body.user) req.body.user = req.user.id;
  next();
};

exports.getAllReviews = factory.getAll(Review);

exports.getReview = factory.getOne(Review);

// Users can only review tours they have actually booked.
exports.createReview = catchAsync(async (req, res, next) => {
  const tourId = req.body.tour || req.params.tourId;
  const userId =
    req.user.role === 'admin' && req.body.user
      ? req.body.user
      : req.user.id;

  if (!tourId) {
    return next(new AppError('Please select a tour to review.', 400));
  }

  const booking = await Booking.findOne({ tour: tourId, user: userId });
  if (!booking && req.user.role !== 'admin') {
    return next(
      new AppError('You can only review a tour that you have booked.', 403),
    );
  }

  const existing = await Review.findOne({ tour: tourId, user: userId });
  if (existing) {
    return next(
      new AppError('You have already reviewed this tour. You can edit it from My Reviews.', 400),
    );
  }

  const review = await Review.create({
    review: req.body.review,
    rating: req.body.rating,
    tour: tourId,
    user: userId,
  });

  res.status(201).json({
    status: 'success',
    data: {
      data: review,
    },
  });
});

exports.updateReview = catchAsync(async (req, res, next) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    return next(new AppError('No review found with that ID', 404));
  }

  const isOwner =
    (review.user && review.user._id
      ? review.user._id.toString()
      : review.user.toString()) === req.user.id;

  if (req.user.role !== 'admin' && !isOwner) {
    return next(
      new AppError('You can only edit your own reviews.', 403),
    );
  }

  if (req.body.review !== undefined) review.review = req.body.review;
  if (req.body.rating !== undefined) review.rating = req.body.rating;

  await review.save();

  res.status(200).json({
    status: 'success',
    data: {
      data: review,
    },
  });
});

exports.deleteReview = catchAsync(async (req, res, next) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    return next(new AppError('No review found with that ID', 404));
  }

  const isOwner =
    (review.user && review.user._id
      ? review.user._id.toString()
      : review.user.toString()) === req.user.id;

  if (req.user.role !== 'admin' && !isOwner) {
    return next(
      new AppError('You can only delete your own reviews.', 403),
    );
  }

  await Review.findByIdAndDelete(review._id);

  res.status(204).json({
    status: 'success',
    data: null,
  });
});
