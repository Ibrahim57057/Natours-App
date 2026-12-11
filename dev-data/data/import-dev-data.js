const fs = require('fs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: './config.env' });

const { connectDatabase } = require('../../utils/database');
const Tour = require('../../models/tourModel');
const Review = require('../../models/reviewModel');
const User = require('../../models/userModel');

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

const readJson = (name) =>
  JSON.parse(fs.readFileSync(`${__dirname}/${name}`, 'utf-8'));

const importData = async () => {
  try {
    await connectDatabase();
    await Tour.create(readJson('tours.json'));
    await User.create(readJson('users.json'), { validateBeforeSave: false });
    await Review.create(readJson('reviews.json'));
    console.log('Data successfully loaded');
  } catch (err) {
    console.error('Import failed:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

const deleteData = async () => {
  try {
    await connectDatabase();
    await Tour.deleteMany();
    await User.deleteMany();
    await Review.deleteMany();
    console.log('Data successfully deleted!');
  } catch (err) {
    console.error('Delete failed:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

if (process.argv[2] === '--import') {
  importData();
} else if (process.argv[2] === '--delete') {
  deleteData();
} else {
  console.log(
    'Usage: node dev-data/data/import-dev-data.js --import | --delete',
  );
}
