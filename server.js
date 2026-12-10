const mongoose = require('mongoose');
const dotenv = require('dotenv');

process.on('uncaughtException', (err) => {
  console.log(err.name, err.message);
  console.log('UNCAUGT EXCEPTION! 💥 Shutting down...');
  process.exit(1);
});

dotenv.config({ path: './config.env' });

// Fail loudly in production if a development-only setting is still in place.
if (process.env.NODE_ENV === 'production') {
  const warnings = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    warnings.push('JWT_SECRET is missing or shorter than 32 characters.');
  }
  if ((process.env.FLW_SECRET_KEY || '').includes('_TEST')) {
    warnings.push('FLW_SECRET_KEY is a Flutterwave TEST key, not a live key.');
  }
  if (!process.env.EMAIL_HOST) {
    warnings.push(
      'EMAIL_HOST is missing, so 2FA and password-reset emails will not be delivered.',
    );
  }
  warnings.forEach((warning) => console.warn('SECURITY WARNING:', warning));
}

const app = require('./app');

const DB = process.env.DATABASE.replace(
  '<db_password>',
  process.env.DATABASE_PASSWORD,
);

mongoose
  .connect(DB)
  .then(() => console.log('DB connection successful!'))
  .catch((err) => console.error('DB connection failed:', err));

mongoose.connection.on('error', (err) =>
  console.error('DB connection error:', err.message),
);
// console.log(process.env);

const port = process.env.PORT || 3000;
const server = app.listen(port, () => {
  console.log(`App running on port ${port}...`);
});

process.on('unhandledRejection', (err) => {
  console.log(err);
  console.log('UNHANDLER REJECTION 💥 Shutting down...');
  server.close(() => {
    process.exit(1);
  });
});
