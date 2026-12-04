const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: './config.env' });

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

// The 2dsphere index rejects a startLocation that has no coordinates. Older
// tours were stored with only `type: 'Point'`, so give those a valid point.
(async () => {
  await mongoose.connect(DB);
  const col = mongoose.connection.collection('tours');
  const docs = await col.find({}).toArray();

  let changed = 0;

  for (const doc of docs) {
    const start = doc.startLocation;

    if (!start) continue;

    const hasCoordinates =
      Array.isArray(start.coordinates) && start.coordinates.length === 2;

    if (!hasCoordinates) {
      start.coordinates = [0, 0];
      if (!start.type) start.type = 'Point';
      await col.updateOne(
        { _id: doc._id },
        { $set: { startLocation: start } },
      );
      changed += 1;
    }
  }

  console.log(`Fixed startLocation on ${changed} of ${docs.length} tours.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
