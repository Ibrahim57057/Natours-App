const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: './config.env' });

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

(async () => {
  await mongoose.connect(DB);
  const col = mongoose.connection.collection('tours');
  const docs = await col.find({}).toArray();

  let changed = 0;

  for (const doc of docs) {
    const dates = Array.isArray(doc.startDates) ? doc.startDates : [];
    let dirty = false;

    const fixed = dates.map((entry) => {
      // Legacy value: a plain date
      if (entry instanceof Date || typeof entry === 'string') {
        dirty = true;
        return {
          _id: new mongoose.Types.ObjectId(),
          date: new Date(entry),
          participants: 0,
          soldOut: false,
        };
      }

      if (entry && typeof entry === 'object') {
        if (!entry.date) return entry; // cannot recover this one

        if (!(entry.date instanceof Date)) {
          entry.date = new Date(entry.date);
          dirty = true;
        }
        if (typeof entry.participants !== 'number') {
          entry.participants = 0;
          dirty = true;
        }
        if (typeof entry.soldOut !== 'boolean') {
          entry.soldOut = false;
          dirty = true;
        }
        if (!entry._id) {
          entry._id = new mongoose.Types.ObjectId();
          dirty = true;
        }
        return entry;
      }

      return entry;
    });

    if (dirty) {
      await col.updateOne({ _id: doc._id }, { $set: { startDates: fixed } });
      changed += 1;
    }
  }

  console.log(`Migrated startDates on ${changed} of ${docs.length} tours.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
