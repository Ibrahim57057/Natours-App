const crypto = require('crypto');
const mongoose = require('mongoose');
const validator = require('validator');
const bcrypt = require('bcryptjs');

// name, email, photo, passward, passwardCOnfirm

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Please tell us your name!'],
  },
  email: {
    type: String,
    required: [true, 'PLease provide you email'],
    unique: true,
    lowercase: true,
    validate: [validator.isEmail, 'Please provide a valid email'],
  },
  photo: {
    type: String,
    default: 'default.jpg',
  },
  role: {
    type: String,
    enum: ['user', 'guide', 'lead-guide', 'admin'],
    default: 'user',
  },
  password: {
    type: String,
    required: [true, 'Please provide a password'],
    minlength: 8,
    select: false,
  },
  passwordConfirm: {
    type: String,
    required: [true, 'Please confirm you password'],
    validate: {
      validator: function (el) {
        return el === this.password; // abc === abc
      },
      message: 'passwords are not the same!',
    },
  },
  passwordChangedAt: Date,
  passwordResetToken: {
    type: String,
    select: false,
  },
  passwordResetExpires: {
    type: Date,
    select: false,
  },
  emailConfirmed: {
    type: Boolean,
    default: true,
  },
  emailConfirmToken: {
    type: String,
    select: false,
  },
  emailConfirmExpires: {
    type: Date,
    select: false,
  },
  twoFactorEnabled: {
    type: Boolean,
    default: false,
  },
  twoFactorCode: {
    type: String,
    select: false,
  },
  twoFactorCodeExpires: {
    type: Date,
    select: false,
  },
  favorites: [
    {
      type: mongoose.Schema.ObjectId,
      ref: 'Tour',
    },
  ],
  active: {
    type: Boolean,
    default: true,
    select: false,
  },
});

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  // Always hash. Skipping hashing for values that merely look like bcrypt
  // hashes (they start with "$2") would let a crafted password be stored in
  // plain text.
  this.password = await bcrypt.hash(this.password, 12);
  this.passwordConfirm = undefined;
});

userSchema.pre('save', function () {
  if (!this.isModified('password') || this.isNew) return;

  this.passwordChangedAt = Date.now() - 1000;
});

userSchema.pre(/^find/, function () {
  // this point to the current query
  this.find({ active: { $ne: false } });
});

userSchema.methods.correctPassword = async function (
  candidatePassword,
  userPassword,
) {
  return await bcrypt.compare(candidatePassword, userPassword);
};

userSchema.methods.changedPasswordAfter = function (JWTTimestamp) {
  if (this.passwordChangedAt) {
    const changedTimestamp = parseInt(
      this.passwordChangedAt.getTime() / 1000,
      10,
    );
    return JWTTimestamp < changedTimestamp;
  }
  // False means NOT changed
  return false;
};

userSchema.methods.createPasswordResetToken = function () {
  const resetToken = crypto.randomBytes(32).toString('hex');

  this.passwordResetToken = crypto
    .createHash('sha256')
    .update(resetToken)
    .digest('hex');
  this.passwordResetExpires = Date.now() + 10 * 60 * 1000;
  return resetToken;
};

userSchema.methods.createEmailConfirmToken = function () {
  const confirmToken = crypto.randomBytes(32).toString('hex');

  this.emailConfirmToken = crypto
    .createHash('sha256')
    .update(confirmToken)
    .digest('hex');
  this.emailConfirmExpires = Date.now() + 24 * 60 * 60 * 1000;
  return confirmToken;
};

userSchema.methods.createTwoFactorCode = function () {
  // crypto.randomInt is cryptographically secure; Math.random is not.
  const code = String(crypto.randomInt(100000, 1000000));

  this.twoFactorCode = crypto.createHash('sha256').update(code).digest('hex');
  this.twoFactorCodeExpires = Date.now() + 10 * 60 * 1000;
  return code;
};

userSchema.methods.correctTwoFactorCode = function (candidate) {
  if (!this.twoFactorCode || !this.twoFactorCodeExpires) return false;
  if (Date.now() > this.twoFactorCodeExpires.getTime()) return false;

  const hashed = crypto.createHash('sha256').update(String(candidate)).digest('hex');
  return hashed === this.twoFactorCode;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
