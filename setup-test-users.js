const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: './config.env' });

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

const User = require('./models/userModel');
const Booking = require('./models/bookingModel');
const Review = require('./models/reviewModel');

(async () => {
  await mongoose.connect(DB);

  await User.deleteMany({
    email: { $in: ['user@natours.test', 'admin@natours.test'] },
  });

  const user = await User.create({
    name: 'Test User',
    email: 'user@natours.test',
    password: 'password123',
    passwordConfirm: 'password123',
    role: 'user',
    emailConfirmed: true,
  });

  const admin = await User.create({
    name: 'Test Admin',
    email: 'admin@natours.test',
    password: 'password123',
    passwordConfirm: 'password123',
    role: 'admin',
    emailConfirmed: true,
  });

  await Booking.deleteMany({ user: { $in: [user._id, admin._id] } });
  await Review.deleteMany({ user: { $in: [user._id, admin._id] } });

  console.log('user', user.email, user.id);
  console.log('admin', admin.email, admin.id);

  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
