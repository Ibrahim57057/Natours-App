const mongoose = require('mongoose');
const Tour = require('../models/tourModel');
const Booking = require('../models/bookingModel');
const Review = require('../models/reviewModel');
const User = require('../models/userModel');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');

exports.getOverview = catchAsync(async (req, res, next) => {
  const tours = await Tour.find();

  res.status(200).render('overview', {
    title: 'All Tours',
    tours,
  });
});

exports.getTour = catchAsync(async (req, res, next) => {
  const identifier = req.params.slug;
  const name = identifier
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/-/g, ' ');
  const namePattern = new RegExp(`^${name}$`, 'i');
  const or = [{ slug: identifier }, { name: namePattern }];

  // Some imported tours have no slug, so also fall back to id or name.
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    or.push({ _id: identifier });
  }

  const tour = await Tour.findOne({ $or: or }).populate({
    path: 'reviews',
    populate: {
      path: 'user',
      select: 'name photo',
    },
  });

  if (!tour) {
    return next(new AppError('There is no tour with that name.', 404));
  }

  const currentUser = res.locals.user;
  let hasBooked = false;
  let isLiked = false;
  let userReview = null;

  if (currentUser) {
    hasBooked = Boolean(
      await Booking.exists({ tour: tour._id, user: currentUser._id }),
    );
    isLiked = (currentUser.favorites || []).some(
      (id) => id.toString() === tour._id.toString(),
    );
    userReview = await Review.findOne({
      tour: tour._id,
      user: currentUser._id,
    });
  }

  const availableDates = (tour.startDates || []).filter(
    (entry) =>
      !entry.soldOut &&
      (entry.participants || 0) < tour.maxGroupSize,
  );

  res.status(200).render('tour', {
    title: tour.name,
    tour,
    availableDates,
    hasBooked,
    isLiked,
    userReview,
    canReview: hasBooked && !userReview,
  });
});

exports.getLoginForm = (req, res) => {
  res.status(200).render('login', {
    title: 'Log into your account',
  });
};

exports.getSignupForm = (req, res) => {
  res.status(200).render('signup', {
    title: 'Create your account',
  });
};

exports.getAccount = (req, res) => {
  if (!res.locals.user) {
    return res.redirect('/login');
  }

  res.status(200).render('account', {
    title: 'Your account',
    user: res.locals.user,
  });
};

exports.getMyTours = catchAsync(async (req, res, next) => {
  if (!res.locals.user) return res.redirect('/login');

  // 1) Find all bookings (the model populates the tour for us)
  const bookings = await Booking.find({ user: res.locals.user._id });

  // 2) Find all tours with the returned IDs
  const tours = bookings.map((el) => el.tour).filter(Boolean);

  res.status(200).render('my-tours', {
    title: 'My bookings',
    tours,
    bookings,
  });
});

exports.getFavorites = catchAsync(async (req, res, next) => {
  if (!res.locals.user) return res.redirect('/login');

  const tours = await Tour.find({
    _id: { $in: res.locals.user.favorites || [] },
  });

  res.status(200).render('favorites', {
    title: 'My favourite tours',
    tours,
  });
});

exports.getMyReviews = catchAsync(async (req, res, next) => {
  if (!res.locals.user) return res.redirect('/login');

  const reviews = await Review.find({ user: res.locals.user._id }).populate(
    'tour',
    'name slug imageCover',
  );

  res.status(200).render('my-reviews', {
    title: 'My reviews',
    reviews,
  });
});

// ---------------------------------------------------------------
// Admin manage pages
// ---------------------------------------------------------------
exports.getManageTours = catchAsync(async (req, res, next) => {
  const tours = await Tour.find();

  res.status(200).render('admin-tours', {
    title: 'Manage tours',
    tours,
  });
});

exports.getManageUsers = catchAsync(async (req, res, next) => {
  const users = await User.find();

  res.status(200).render('admin-users', {
    title: 'Manage users',
    users,
  });
});

exports.getManageReviews = catchAsync(async (req, res, next) => {
  const [reviews, tours, users] = await Promise.all([
    Review.find().populate('tour', 'name'),
    Tour.find(),
    User.find(),
  ]);

  res.status(200).render('admin-reviews', {
    title: 'Manage reviews',
    reviews,
    tours,
    users,
  });
});

exports.getManageBookings = catchAsync(async (req, res, next) => {
  const [bookings, tours, users] = await Promise.all([
    Booking.find(),
    Tour.find(),
    User.find(),
  ]);

  res.status(200).render('admin-bookings', {
    title: 'Manage bookings',
    bookings,
    tours,
    users,
  });
});
