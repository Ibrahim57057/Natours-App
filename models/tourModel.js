const mongoose = require('mongoose');
const slugify = require('slugify');
// const User = require('./userModel');

// A tour date is now an "instance" of the tour: it has its own availability
// and participant count.
const tourDateSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: [true, 'A tour date must have a date'],
    },
    participants: {
      type: Number,
      default: 0,
      min: [0, 'Participants cannot be negative'],
    },
    soldOut: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true },
);

// Older data stored startDates as plain Date values. Normalise those on the
// way in so both old and new documents keep working.
const normaliseTourDate = (value) => {
  if (value === null || value === undefined) return value;

  if (
    value instanceof Date ||
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return { date: value, participants: 0, soldOut: false };
  }

  if (typeof value === 'object' && value.date) {
    return {
      _id: value._id,
      date: value.date,
      participants: Number(value.participants) || 0,
      soldOut: Boolean(value.soldOut),
    };
  }

  return value;
};

// GeoJSON point. `coordinates` needs a safe default: the 2dsphere index
// rejects documents that have a startLocation with no coordinates.
const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      default: 'Point',
      enum: ['Point'],
    },
    coordinates: {
      type: [Number],
      default: [0, 0],
    },
    address: String,
    description: String,
  },
  { _id: false },
);

const tourSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'A tour must have a name'],
      unique: true,
      trim: true,
      maxlength: [40, 'A tour must have less or equal than 40 characters'],
      minlength: [10, 'A tour must have more or equal than 10 characters'],
      // validate: [validator.isAlpha, 'Tour name must only contain characters'],
    },
    slug: String,
    duration: {
      type: Number,
      required: [true, 'A tour must hava a duration'],
    },
    maxGroupSize: {
      type: Number,
      required: [true, 'A tour must hava a gorup size'],
    },
    difficulty: {
      type: String,
      required: [true, 'A tour must hava a difficulty'],
      enum: {
        values: ['easy', 'medium', 'difficult'],
        message: 'Difficulty is either: easy, medium, difficult',
      },
    },
    ratingsAverage: {
      type: Number,
      default: 4.5,
      min: [1, 'Rating must be above 1.0'],
      max: [5, 'Rating must be below 5.0'],
      set: (val) => Math.round(val * 10) / 10,
    },
    ratingsQuantity: {
      type: Number,
      default: 0,
    },
    price: {
      type: Number,
      required: [true, 'A tour must have a price'],
    },
    priceDiscount: {
      type: Number,
      validate: {
        validator: function (val) {
          return val < this.price;
        },
        message: 'Discount price ({VALUE}) should be below regular price',
      },
    },
    summary: {
      type: String,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      required: [true, 'A tour must hava a description'],
    },
    imageCover: {
      type: String,
      required: [true, 'A tour must hava a cover image'],
    },
    images: [String],
    createdAt: {
      type: Date,
      default: Date.now,
      select: false,
    },
    startDates: {
      type: [tourDateSchema],
      set: (values) =>
        Array.isArray(values) ? values.map(normaliseTourDate) : values,
    },
    secretTour: {
      type: Boolean,
      default: false,
    },
    startLocation: geoPointSchema,
    locations: [
      {
        type: {
          type: String,
          default: 'Point',
          enum: ['Point'],
        },
        coordinates: {
          type: [Number],
          default: [0, 0],
        },
        address: String,
        description: String,
        day: Number,
      },
    ],
    guides: [
      {
        type: mongoose.Schema.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// tourSchema.index({ price: 1 });
tourSchema.index({ price: 1, ratingsAverage: -1 });
tourSchema.index({ slug: 1 });
tourSchema.index({ startLocation: '2dsphere' });

tourSchema.virtual('durationWeeks').get(function () {
  return this.duration / 7;
});

// virtual populate
tourSchema.virtual('reviews', {
  ref: 'Review',
  foreignField: 'tour',
  localField: '_id',
});
// DOCUMENT MIDDLEWARE: runs before .save() and create()

tourSchema.pre('save', function () {
  this.slug = slugify(this.name, { lower: true });
});

// tourSchema.pre('save', async function () {
//   const guidesPromises = this.guides.map(async (id) => await User.findById(id));
//   this.guides = await Promise.all(guidesPromises);
// });

// tourSchema.pre('save', function () {
//   console.log('Will save document')
// });

// tourSchema.post('save', function (doc) {
//   console.log(doc);
// });

// Qurey Middleware
tourSchema.pre(/^find/, function () {
  this.find({ secretTour: { $ne: true } });
  this.start = Date.now();
});
tourSchema.pre(/^find/, function () {
  this.populate({
    path: 'guides',
    select: '-__v -passwordChangedAt',
  });
});

tourSchema.post(/^find/, function () {
  console.log(`Query took ${Date.now() - this.start} milliseconds!`);
});

//Aggregation Middleware
// tourSchema.pre('aggregate', function () {
//   this.pipeline().unshift({ $match: { secretTour: { $ne: true } } });
// });

const Tour = mongoose.model('Tour', tourSchema);

module.exports = Tour;
