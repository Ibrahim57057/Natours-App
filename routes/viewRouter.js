const express = require('express');
const viewController = require('../controllers/viewController');
const authController = require('../controllers/authController');
const AppError = require('../utils/appError');

const router = express.Router();

router.use(authController.isLoggedIn);

const ensureLoggedIn = (req, res, next) => {
  if (!res.locals.user) return res.redirect('/login');
  next();
};

const ensureAdmin = (req, res, next) => {
  if (!res.locals.user) return res.redirect('/login');
  if (res.locals.user.role !== 'admin') {
    return next(
      new AppError('You do not have permission to view this page.', 403),
    );
  }
  next();
};

router.get('/', viewController.getOverview);
router.get('/overview', viewController.getOverview);
// Old static demo pages were moved out of /public. Send old bookmarks to the
// real app instead of showing a broken Mapbox prototype.
router.get('/overview.html', (req, res) => res.redirect('/'));
router.get('/tour.html', (req, res) => res.redirect('/'));
router.get('/tour/:slug', viewController.getTour);
router.get('/login', viewController.getLoginForm);
router.get('/signup', viewController.getSignupForm);
router.get('/me', viewController.getAccount);
router.get('/my-tours', ensureLoggedIn, viewController.getMyTours);
router.get('/favorites', ensureLoggedIn, viewController.getFavorites);
router.get('/my-reviews', ensureLoggedIn, viewController.getMyReviews);

// Admin "Manage" pages
router.get('/admin/tours', ensureAdmin, viewController.getManageTours);
router.get('/admin/users', ensureAdmin, viewController.getManageUsers);
router.get('/admin/reviews', ensureAdmin, viewController.getManageReviews);
router.get('/admin/bookings', ensureAdmin, viewController.getManageBookings);

module.exports = router;
