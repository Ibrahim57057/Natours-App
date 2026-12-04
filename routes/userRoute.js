const express = require('express');
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');
const bookingRouter = require('./bookingRoutes');

const router = express.Router();

router.post('/signup', authController.signup);
router.post('/login', authController.login);
router.post('/verify2fa', authController.verifyTwoFactor);
router.get('/logout', authController.logout);
router.post('/refreshToken', authController.refreshToken);
router.get('/confirmEmail/:token', authController.confirmEmail);
router.post('/forgotPassword', authController.forgetPassword);
router.patch('/resetPassword/:token', authController.resetPassword);

// Protect all routes after this middleware
router.use(authController.protect);

router.patch('/updateMyPassword', authController.updatePassword);
router.get('/me', userController.getMe, userController.getUser);
router.patch(
  '/updateMe',
  userController.uploadUserPhoto,
  userController.resizeUserPhoto,
  userController.updateMe,
);
router.delete('/deleteMe', userController.deleteMe);

// Favourite tours ("like tour")
router.get('/favorites', userController.getFavorites);
router.patch('/favorites/:tourId', userController.toggleFavorite);

// Two-factor authentication
router.patch('/twoFactor/enable', authController.enableTwoFactor);
router.patch('/twoFactor/disable', authController.disableTwoFactor);

// Nested bookings: /users/:id/bookings
router.use('/:id/bookings', bookingRouter);

router.use(authController.restrictTo('admin'));

router
  .route('/')
  .get(userController.getAllUsers)
  .post(userController.createUser);

router
  .route('/:id')
  .get(userController.getUser)
  .patch(userController.updateUser)
  .delete(userController.deleteUser);

module.exports = router;
