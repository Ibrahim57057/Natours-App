// Fills missing startLocation/locations on existing tours using tours.json.
// Run from the project root with: node dev-data/data/enrich-tour-locations.js
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Tour = require('../../models/tourModel');
// Register the User model so the Tour virtual populate does not fail.
require('../../models/userModel');

dotenv.config({ path: './config.env' });

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

const seedTours = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'tours.json'), 'utf8'),
);

async function run() {
  await mongoose.connect(DB);
  console.log('DB connection successful!');

  let updated = 0;
  let skipped = 0;

  for (const seed of seedTours) {
    const tour = await Tour.findOne({ name: seed.name });

    if (!tour) {
      skipped += 1;
      continue;
    }

    const needsLocations =
      !tour.locations || tour.locations.length === 0;
    const needsStart =
      !tour.startLocation || !tour.startLocation.coordinates;

    if (!needsLocations && !needsStart) {
      skipped += 1;
      continue;
    }

    if (needsStart && seed.startLocation) {
      tour.startLocation = seed.startLocation;
    }

    if (needsLocations && seed.locations && seed.locations.length) {
      tour.locations = seed.locations;
    }

    await tour.save({ validateBeforeSave: false });
    updated += 1;
    console.log(
      'Enriched:',
      tour.name,
      '-',
      (seed.locations || []).length,
      'locations',
    );
  }

  console.log('Done. Updated:', updated, 'Skipped:', skipped);
  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
