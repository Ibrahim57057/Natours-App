const fs = require('fs');
const path = require('path');
const multer = require('multer');
const User = require('../models/userModel');
const Tour = require('../models/tourModel');
const catchAsync = require('../utils/catchAsyunc');
const AppError = require('../utils/appError');
const factory = require('./handleFactory');

// Always resolve the upload folder from this file so the app works no matter
// which directory it is started from.
const USERS_DIR = path.join(__dirname, '..', 'public', 'img', 'users');
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

fs.mkdirSync(USERS_DIR, { recursive: true });

const multerStorage = multer.memoryStorage();

const multerFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new AppError('Not an image! Please upload only images.', 400), false);
  }
};

const upload = multer({
  storage: multerStorage,
  fileFilter: multerFilter,
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
});

const uploadSinglePhoto = upload.single('photo');

// Wrap multer so its errors become normal AppErrors with a useful message.
exports.uploadUserPhoto = (req, res, next) => {
  uploadSinglePhoto(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Photo is too large. Please upload an image smaller than 5 MB.'
          : `Photo upload failed: ${err.message}`;
      return next(new AppError(message, 400));
    }

    return next(err);
  });
};

const extensionFor = (mimetype) => {
  const map = {
    'image/jpeg': 'jpeg',
    'image/jpg': 'jpeg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
  };

  return map[mimetype] || 'jpeg';
};

exports.resizeUserPhoto = catchAsync(async (req, res, next) => {
  if (!req.file) return next();

  const base = `user-${req.user.id}-${Date.now()}`;

  // Loaded lazily so the app still starts if sharp hasn't been installed yet.
  let sharp;
  try {
    sharp = require('sharp');
  } catch (err) {
    // Fallback: keep the original bytes so uploads still work without sharp.
    req.file.filename = `${base}.${extensionFor(req.file.mimetype)}`;
    await fs.promises.writeFile(
      path.join(USERS_DIR, req.file.filename),
      req.file.buffer,
    );
    return next();
  }

  req.file.filename = `${base}.jpeg`;

  try {
    await sharp(req.file.buffer)
      .resize(500, 500, { fit: 'cover' })
      .toFormat('jpeg')
      .jpeg({ quality: 90 })
      .toFile(path.join(USERS_DIR, req.file.filename));
  } catch (err) {
    // Never expose decoder internals or store a corrupt file. A malformed or
    // unsupported upload is a client error, not a server failure.
    await fs.promises
      .unlink(path.join(USERS_DIR, req.file.filename))
      .catch(() => {});
    return next(
      new AppError(
        'That image could not be processed. Please upload a valid JPG, PNG, WebP, GIF or AVIF file.',
        400,
      ),
    );
  }

  next();
});
const filterObj = (obj, ...allowedFields) => {
  const newObj = {};
  Object.keys(obj).forEach((el) => {
    if (allowedFields.includes(el)) newObj[el] = obj[el];
  });
  return newObj;
};

exports.getMe = (req, res, next) => {
  req.params.id = req.user.id;
  next();
};

exports.updateMe = catchAsync(async (req, res, next) => {
  // 1) Create error if user POSTs password data
  if (req.body.password || req.body.passwordConfirm) {
    return next(
      new AppError(
        'This route is not for password updates. please use /updateMyPassword',
        400,
      ),
    );
  }

  // 2) filtered out unwanted fields names that are not allowed to be updated
  const filterBody = filterObj(req.body, 'name', 'email');
  if (req.file) filterBody.photo = req.file.filename;

  const previousPhoto = req.user.photo;

  // 3) Update user document
  const updatedUser = await User.findByIdAndUpdate(req.user.id, filterBody, {
    returnDocument: 'after',
    runValidators: true,
  });

  // 4) Remove the old uploaded photo so the users folder does not fill up.
  if (
    req.file &&
    previousPhoto &&
    previousPhoto !== 'default.jpg' &&
    previousPhoto !== updatedUser.photo
  ) {
    fs.promises
      .unlink(path.join(USERS_DIR, path.basename(previousPhoto)))
      .catch(() => {
        // The old file may already be gone; that is not an error for the user.
      });
  }

  res.status(200).json({
    status: 'success',
    data: {
      user: updatedUser,
    },
  });
});

exports.deleteMe = catchAsync(async (req, res, next) => {
  await User.findByIdAndUpdate(req.user.id, { active: false });

  res.status(204).json({
    status: 'success',
    data: null,
  });
});

exports.createUser = catchAsync(async (req, res, next) => {
  const { name, email, password, passwordConfirm, role } = req.body;

  if (!name || !email || !password || !passwordConfirm) {
    return next(
      new AppError('Please provide name, email, password and confirmation.', 400),
    );
  }

  const newUser = await User.create({
    name,
    email,
    password,
    passwordConfirm,
    role: role || 'user',
  });

  res.status(201).json({
    status: 'success',
    data: {
      data: newUser,
    },
  });
});

// ---------------------------------------------------------------
// Favourite tours ("like" a tour)
// ---------------------------------------------------------------
exports.getFavorites = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  const tours = await Tour.find({ _id: { $in: user.favorites || [] } });

  res.status(200).json({
    status: 'success',
    result: tours.length,
    data: {
      data: tours,
    },
  });
});

exports.toggleFavorite = catchAsync(async (req, res, next) => {
  const tour = await Tour.findById(req.params.tourId);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    return next(new AppError('No user found with that ID', 404));
  }

  const existingIndex = (user.favorites || []).findIndex(
    (id) => id.toString() === tour.id,
  );

  let liked;
  if (existingIndex >= 0) {
    user.favorites.splice(existingIndex, 1);
    liked = false;
  } else {
    user.favorites.push(tour._id);
    liked = true;
  }

  await user.save({ validateBeforeSave: false });

  res.status(200).json({
    status: 'success',
    liked,
    data: {
      favorites: user.favorites,
    },
  });
});

exports.getUser = factory.getOne(User);
exports.getAllUsers = factory.getAll(User);

//Do not update password with this!
exports.updateUser = factory.updateOne(User);
exports.deleteUser = factory.deleteOne(User);
