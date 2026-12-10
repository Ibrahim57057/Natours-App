const crypto = require('crypto');
const { promisify } = require('util');
const jwt = require('jsonwebtoken');
const User = require('../models/userModel');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');
const Email = require('../utils/email');

const getCookie = (req, name) => {
  if (!req.headers.cookie) return null;

  const cookie = req.headers.cookie
    .split(';')
    .map((el) => el.trim())
    .find((el) => el.startsWith(`${name}=`));

  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : null;
};

const refreshSecret = () =>
  process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

const signToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '90d',
  });
};

const signRefreshToken = (id) => {
  return jwt.sign({ id, type: 'refresh' }, refreshSecret(), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  });
};

const cookieBase = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});

const createSendToken = (user, statusCode, res) => {
  const token = signToken(user._id);
  const refreshToken = signRefreshToken(user._id);

  res.cookie('jwt', token, {
    ...cookieBase(),
    expires: new Date(
      Date.now() +
        (Number(process.env.JWT_COOKIE_EXPIRES_IN) || 90) *
          24 *
          60 *
          60 *
          1000,
    ),
  });

  // Refresh tokens keep users logged in without asking for the password again.
  res.cookie('refreshToken', refreshToken, {
    ...cookieBase(),
    expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });

  user.password = undefined;

  res.status(statusCode).json({
    status: 'success',
    token,
    data: {
      user,
    },
  });
};

exports.signup = catchAsync(async (req, res, next) => {
  const { name, email, password, passwordConfirm } = req.body;

  if (!name || !email || !password || !passwordConfirm) {
    return next(
      new AppError('Please provide your name, email and password.', 400),
    );
  }

  // In development we auto-confirm so signup keeps working even when the
  // mail provider is unreachable. Production requires a real confirmation.
  const isProduction = process.env.NODE_ENV === 'production';

  const newUser = await User.create({
    name,
    email,
    password,
    passwordConfirm,
    role: 'user',
    emailConfirmed: !isProduction,
  });

  // Email confirmation
  const confirmToken = newUser.createEmailConfirmToken();
  await newUser.save({ validateBeforeSave: false });

  const confirmURL = `${req.protocol}://${req.get(
    'host',
  )}/api/v1/users/confirmEmail/${confirmToken}`;

  // Send the emails in the background so signup is never held up by a slow or
  // unreachable mail server.
  const emailURL = `${req.protocol}://${req.get('host')}/me`;
  (async () => {
    try {
      await new Email(newUser, confirmURL).sendEmailConfirmation();
    } catch (err) {
      console.log('Could not send confirmation email:', err.message);
    }

    try {
      await new Email(newUser, emailURL).sendWelcome();
    } catch (err) {
      console.log('Could not send welcome email:', err.message);
    }
  })();

  createSendToken(newUser, 201, res);
});

exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;
  // 1) check if email and password exist
  if (!email || !password) {
    return next(new AppError('Please provide email and password', 400));
  }
  // 2) check if the user exist and password is correct
  const user = await User.findOne({ email }).select('+password');

  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new AppError('Incorrect email or password', 401));
  }

  // 3) email confirmation
  if (!user.emailConfirmed) {
    return next(
      new AppError(
        'Please confirm your email address before logging in.',
        401,
      ),
    );
  }

  // 4) two-factor authentication
  if (user.twoFactorEnabled) {
    const code = user.createTwoFactorCode();
    await user.save({ validateBeforeSave: false });

    const emailClient = new Email(user);
    emailClient.code = code;
    // Do not block login on the mail server.
    emailClient
      .sendTwoFactorCode()
      .catch((err) =>
        console.log('Could not send two-factor email:', err.message),
      );

    return res.status(200).json({
      status: 'success',
      requiresTwoFactor: true,
      email: user.email,
      message: 'A verification code has been sent to your email.',
    });
  }

  // 5) if everything ok, send token to client
  createSendToken(user, 200, res);
});

exports.verifyTwoFactor = catchAsync(async (req, res, next) => {
  const { email, code } = req.body;

  if (!email || !code) {
    return next(new AppError('Please provide your email and code.', 400));
  }

  const user = await User.findOne({ email }).select(
    '+twoFactorCode +twoFactorCodeExpires',
  );

  if (!user || !user.correctTwoFactorCode(code)) {
    return next(new AppError('Invalid or expired verification code.', 401));
  }

  user.twoFactorCode = undefined;
  user.twoFactorCodeExpires = undefined;
  await user.save({ validateBeforeSave: false });

  createSendToken(user, 200, res);
});

exports.refreshToken = catchAsync(async (req, res, next) => {
  const token =
    getCookie(req, 'refreshToken') ||
    req.body.refreshToken ||
    req.query.refreshToken;

  if (!token) {
    return next(new AppError('No refresh token provided.', 401));
  }

  let decoded;
  try {
    decoded = await promisify(jwt.verify)(token, refreshSecret());
  } catch (err) {
    return next(new AppError('Invalid or expired refresh token.', 401));
  }

  if (decoded.type !== 'refresh') {
    return next(new AppError('Invalid refresh token.', 401));
  }

  const user = await User.findById(decoded.id);
  if (!user || user.changedPasswordAfter(decoded.iat)) {
    return next(new AppError('Please log in again.', 401));
  }

  createSendToken(user, 200, res);
});

exports.confirmEmail = catchAsync(async (req, res, next) => {
  const hashedToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    emailConfirmToken: hashedToken,
    emailConfirmExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new AppError('Confirmation token is invalid or expired.', 400));
  }

  user.emailConfirmed = true;
  user.emailConfirmToken = undefined;
  user.emailConfirmExpires = undefined;
  await user.save({ validateBeforeSave: false });

  res.redirect('/login?confirmed=true');
});

exports.enableTwoFactor = catchAsync(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(
    req.user.id,
    { twoFactorEnabled: true },
    { returnDocument: 'after' },
  );

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});

exports.disableTwoFactor = catchAsync(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(
    req.user.id,
    {
      twoFactorEnabled: false,
      twoFactorCode: undefined,
      twoFactorCodeExpires: undefined,
    },
    { returnDocument: 'after' },
  );

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});

exports.protect = catchAsync(async (req, res, next) => {
  // 1) Getting token and check of it's there
  let token;
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  // The website logs users in with an httpOnly cookie, so accept that too.
  if (!token) token = getCookie(req, 'jwt');

  if (!token || token === 'loggedout') {
    return next(
      new AppError('You are not logged in! please log in to get access.', 401),
    );
  }
  // 2) Verification token
  const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);

  // A refresh token must never be accepted as an access token.
  if (decoded.type === 'refresh') {
    return next(
      new AppError('Invalid token, please log in again', 401),
    );
  }

  // 3) Check if user still exists
  const currentUser = await User.findById(decoded.id);
  if (!currentUser) {
    return next(
      new AppError(
        'THe user belonging to this token does no longer exist.',
        401,
      ),
    );
  }
  // 4) Check if usr change the pasword after the token was issued
  if (currentUser.changedPasswordAfter(decoded.iat)) {
    return next(
      new AppError('User recently changed password! please log in again', 401),
    );
  }

  //GRAND ACCESS TO PROTECTED ROUTE
  req.user = currentUser;
  next();
});

// For rendered pages: make the logged-in user available to all templates.
exports.isLoggedIn = async (req, res, next) => {
  const token = getCookie(req, 'jwt');

  if (!token || token === 'loggedout') {
    res.locals.user = null;
    return next();
  }

  try {
    const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);
    if (decoded.type === 'refresh') {
      res.locals.user = null;
      return next();
    }
    const currentUser = await User.findById(decoded.id);

    if (currentUser && !currentUser.changedPasswordAfter(decoded.iat)) {
      res.locals.user = currentUser;
      return next();
    }
  } catch (err) {
    // Invalid/expired cookie: treat the visitor as logged out.
  }

  res.locals.user = null;
  next();
};

exports.logout = (req, res) => {
  const options = { ...cookieBase(), expires: new Date(Date.now() + 10 * 1000) };
  res.cookie('jwt', 'loggedout', options);
  res.cookie('refreshToken', 'loggedout', options);

  res.status(200).json({ status: 'success' });
};

exports.restrictTo = (...role) => {
  return (req, res, next) => {
    // roles ['admin', 'lead-user']. roles='user'
    if (!role.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', 403),
      );
    }
    next();
  };
};

exports.forgetPassword = catchAsync(async (req, res, next) => {
  // 1) Get user based on the posted email
  const user = await User.findOne({ email: req.body.email });

  // Always return the same response so this endpoint cannot be used to find
  // out which email addresses have an account.
  const genericResponse = () =>
    res.status(200).json({
      status: 'success',
      message: 'If an account with that email exists, a reset link was sent.',
    });

  if (!user) {
    return genericResponse();
  }
  // 2) Generate the random reset token
  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });
  // 3) send it to the user's email

  try {
    const resetURL = `${req.protocol}://${req.get('host')}/api/v1/users/resetPassword/${resetToken}`;
    await new Email(user, resetURL).sendPasswordReset();
    return genericResponse();
  } catch (err) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });
    return next(
      new AppError(
        'There was an error sending the email. Try again later!',
        500,
      ),
    );
  }
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  // 1) Get user based on the token
  const hashToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashToken,
    passwordResetExpires: { $gt: Date.now() },
  });
  // 2) If the token has not expired, and there is user, set the new password
  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();
  // 3) Update changedPasswordAt property for the user

  // 4) Log the user in, send JWT
  createSendToken(user, 200, res);
});

exports.updatePassword = catchAsync(async (req, res, next) => {
  // 1) Get user from collection
  const user = await User.findById(req.user.id).select('+password');

  // 2) Check if the posted current passwoed is correct
  if (!(await user.correctPassword(req.body.passwordCurrent, user.password))) {
    return next(new AppError('Your current password is wrong.', 401));
  }
  // 3) if so, update password
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  await user.save();
  // User.findByIdAndUpdate will not work as intended!

  // 4) Log user in, send JWT
  createSendToken(user, 200, res);
});
