const fs = require('fs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Tour = require('../../models/tourModel');
const Review = require('../../models/reviewModel');
const User = require('../../models/userModel');
dotenv.config({ path: './config.env' });

// Safety guard: `--delete` wipes tours, users and reviews. Block it unless the
// caller explicitly opts in, and block every mode in production.
const isDelete = process.argv[2] === '--delete';
if (
  process.env.NODE_ENV === 'production' ||
  (isDelete && process.env.ALLOW_DB_DELETE !== 'true')
) {
  console.error(
    'Refusing to run: --delete removes all tours, users and reviews.',
  );
  console.error(
    'Set ALLOW_DB_DELETE=true only when pointed at a local/dev database.',
  );
  process.exit(1);
}

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

mongoose.connect(DB).then(() => console.log('DB connection successful!'));
// console.log(process.env);

// READ JSON FIle
const tours = JSON.parse(fs.readFileSync(`${__dirname}/tours.json`, 'utf-8'));
const users = JSON.parse(fs.readFileSync(`${__dirname}/users.json`, 'utf-8'));
const reviews = JSON.parse(fs.readFileSync(`${__dirname}/reviews.json`, 'utf-8'));

// Import data into DB
const importData = async () => {
  try {
    await Tour.create(tours);
    await User.create(users, { validateBeforeSave: false });
    await Review.create(reviews);
    console.log('Data successfully loaded');
  } catch (err) {
    console.log(err);
  }
  process.exit();
};

//Delete All the Data From DB
const deleteData = async () => {
  try {
    await Tour.deleteMany();
    await User.deleteMany();
    await Review.deleteMany();
    console.log('Data successfully deleted!');
  } catch (err) {
    console.log(err);
  }
  process.exit();
};

if (process.argv[2] === '--import') {
  importData();
} else if (process.argv[2] === '--delete') {
  deleteData();
}
console.log(process.argv);
