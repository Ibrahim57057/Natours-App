const mongoose = require('mongoose');

// Build the MongoDB URI from config.env. Kept in one place so the server and
// the dev scripts cannot drift apart (for example by using a different
// password placeholder).
const buildDatabaseUri = () => {
  const template = process.env.DATABASE || process.env.DATABASE_LOCAL;

  if (!template) {
    throw new Error('No database configured. Set DATABASE in config.env.');
  }

  if (
    template.includes('<db_password>') &&
    !process.env.DATABASE_PASSWORD
  ) {
    throw new Error(
      'DATABASE contains <db_password> but DATABASE_PASSWORD is missing.',
    );
  }

  return template.replace('<db_password>', process.env.DATABASE_PASSWORD || '');
};

const connectDatabase = async () => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  await mongoose.connect(buildDatabaseUri());
  return mongoose.connection;
};

module.exports = { buildDatabaseUri, connectDatabase };
