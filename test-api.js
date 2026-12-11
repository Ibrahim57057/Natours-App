// Safety guard: this suite creates and deletes data. It must never be pointed
// at a production database or run with NODE_ENV=production.
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run the destructive API test suite in production.');
  process.exit(1);
}

const BASE = 'http://localhost:3000';

let pass = 0;
let fail = 0;

function check(label, condition, extra) {
  if (condition) {
    pass += 1;
    console.log('PASS:', label);
  } else {
    fail += 1;
    console.log('FAIL:', label, extra !== undefined ? extra : '');
  }
}

async function request(path, options) {
  options = options || {};
  const res = await fetch(BASE + path, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (err) {
    json = null;
  }
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [];
  return { res, text, json, setCookies };
}

function cookieFrom(setCookies) {
  return setCookies
    .map((c) => c.split(';')[0])
    .filter((c) => !c.endsWith('='))
    .join('; ');
}

async function login(email, password) {
  const r = await request('/api/v1/users/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return { ...r, cookie: cookieFrom(r.setCookies) };
}

(async () => {
  // ------------------------------------------------------------------
  // 1. User login + authenticated pages
  // ------------------------------------------------------------------
  const userLogin = await login('user@natours.test', 'password123');
  check('user login returns 200', userLogin.res.status === 200, userLogin.text);
  check('user login returns token', Boolean(userLogin.json && userLogin.json.token));
  check('login sets jwt cookie', userLogin.cookie.includes('jwt='), userLogin.cookie);

  const userCookie = userLogin.cookie;
  const userId =
    (userLogin.json.data.user && (userLogin.json.data.user.id || userLogin.json.data.user._id));

  const account = await request('/me', { headers: { Cookie: userCookie } });
  check('/me renders account', account.res.status === 200 && account.text.includes('Your account settings'));
  check('/me has My reviews link', account.text.includes('/my-reviews'));
  check('/me has favourites link', account.text.includes('/favorites'));

  // Profile photo upload: send a tiny PNG and confirm the account page uses it.
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWMwTvv/HxkzkC4AAGmHKXELyvY8AAAAAElFTkSuQmCC',
    'base64',
  );
  const photoForm = new FormData();
  photoForm.append('name', (userLogin.json.data.user && userLogin.json.data.user.name) || 'Test User');
  photoForm.append('photo', new Blob([tinyPng], { type: 'image/png' }), 'avatar.png');
  const uploadPhoto = await request('/api/v1/users/updateMe', {
    method: 'PATCH',
    headers: { Cookie: userCookie },
    body: photoForm,
  });
  const uploadedPhoto =
    uploadPhoto.json && uploadPhoto.json.data && uploadPhoto.json.data.user.photo;
  check(
    'profile photo upload works',
    uploadPhoto.res.status === 200 &&
      Boolean(uploadedPhoto) &&
      uploadedPhoto !== 'default.jpg',
    uploadPhoto.text,
  );

  const accountAfterPhoto = await request('/me', {
    headers: { Cookie: userCookie },
  });
  check(
    'uploaded photo shows on account page',
    accountAfterPhoto.text.includes(uploadedPhoto || 'default.jpg'),
    uploadedPhoto,
  );

  const toursRes = await request('/api/v1/tours?limit=100');
  const tours = (toursRes.json.data && toursRes.json.data.data) || [];
  const tour = tours.find((t) => (t.startDates || []).length);
  check('a tour with dates exists', Boolean(tour), tours.length);

  const tourId = tour.id;
  const dateId = tour.startDates[0]._id;

  // Remove any review left over from a previous test run so the review forms
  // and creation checks are deterministic (one review per user per tour).
  const allReviews = await request('/api/v1/reviews?limit=1000');
  const mine = ((allReviews.json.data && allReviews.json.data.data) || []).find(
    (r) =>
      String(r.tour) === String(tourId) &&
      r.user &&
      String(r.user._id) === String(userId),
  );
  if (mine) {
    await request('/api/v1/reviews/' + (mine.id || mine._id), {
      method: 'DELETE',
      headers: { Cookie: userCookie },
    });
  }

  // Remove a booking from an earlier run so the page and booking checks below
  // start from a clean state.
  const existingBookings = await request(
    '/api/v1/users/' + userId + '/bookings',
    { headers: { Cookie: userCookie } },
  );
  for (const b of (existingBookings.json.data && existingBookings.json.data.data) || []) {
    const bookingTour = b.tour && (b.tour._id || b.tour.id || b.tour);
    if (String(bookingTour) === String(tourId)) {
      await request('/api/v1/bookings/' + (b.id || b._id), {
        method: 'DELETE',
        headers: { Cookie: userCookie },
      });
    }
  }

  const tourPageBefore = await request('/tour/' + (tour.slug || tourId), {
    headers: { Cookie: userCookie },
  });
  check('tour page renders', tourPageBefore.res.status === 200 && !tourPageBefore.text.includes('UH OH!'));
  check('tour page shows booking form', tourPageBefore.text.includes('Choose a start date'));
  check('tour page shows like button', tourPageBefore.text.includes('btn--like'));
  check('tour page shows review form only after booking', !tourPageBefore.text.includes('Add your review'));

  // ------------------------------------------------------------------
  // 2. Booking
  // ------------------------------------------------------------------
  // Normal users cannot book directly: they must pay through Flutterwave.
  const directBooking = await request('/api/v1/tours/' + tourId + '/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: userCookie },
    body: JSON.stringify({ date: dateId }),
  });
  check(
    'normal user direct booking is blocked',
    directBooking.res.status === 403,
    directBooking.text,
  );

  // Staff can create a booking on behalf of the user (for example a comped
  // booking or one created from the admin dashboard).
  const adminBookingLogin = await login('admin@natours.test', 'password123');
  const adminBookingCookie = adminBookingLogin.cookie;

  const booking = await request('/api/v1/tours/' + tourId + '/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminBookingCookie },
    body: JSON.stringify({ date: dateId, user: userId }),
  });
  check('staff creates booking for user', booking.res.status === 201, booking.text);

  const duplicate = await request('/api/v1/tours/' + tourId + '/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminBookingCookie },
    body: JSON.stringify({ date: dateId, user: userId }),
  });
  check('duplicate booking rejected', duplicate.res.status === 400, duplicate.text);

  const nestedUserBookings = await request(
    '/api/v1/users/' + userId + '/bookings',
    { headers: { Cookie: userCookie } },
  );
  check(
    'nested /users/:id/bookings works',
    nestedUserBookings.res.status === 200 &&
      nestedUserBookings.json.result >= 1,
    nestedUserBookings.text,
  );

  const nestedTourBookings = await request(
    '/api/v1/tours/' + tourId + '/bookings',
    { headers: { Cookie: userCookie } },
  );
  check(
    'nested /tours/:id/bookings works',
    nestedTourBookings.res.status === 200 &&
      nestedTourBookings.json.result >= 1,
    nestedTourBookings.text,
  );

  const tourPageAfter = await request('/tour/' + (tour.slug || tourId), {
    headers: { Cookie: userCookie },
  });
  check(
    'booked tour hides booking form',
    !tourPageAfter.text.includes('Choose a start date') &&
      tourPageAfter.text.includes('already booked'),
  );
  check('booked tour shows review form', tourPageAfter.text.includes('Add your review'));

  // ------------------------------------------------------------------
  // 3. Reviews
  // ------------------------------------------------------------------
  const reviewText = 'Automated test review ' + Date.now();
  const review = await request('/api/v1/tours/' + tourId + '/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: userCookie },
    body: JSON.stringify({ review: reviewText, rating: 5 }),
  });
  check('booked user can review', review.res.status === 201, review.text);

  const reviewId = review.json && review.json.data && review.json.data.data.id;

  const myReviews = await request('/my-reviews', {
    headers: { Cookie: userCookie },
  });
  check(
    '/my-reviews page lists review',
    myReviews.res.status === 200 && myReviews.text.includes(reviewText),
  );

  const editReview = await request('/api/v1/reviews/' + reviewId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: userCookie },
    body: JSON.stringify({ review: reviewText + ' edited', rating: 4 }),
  });
  check('review edit works', editReview.res.status === 200, editReview.text);

  // ------------------------------------------------------------------
  // 4. Favourites / likes
  // ------------------------------------------------------------------
  // Make the test deterministic: remove the favourite first if it is already
  // set, then like it and verify it shows up.
  const favBefore = await request('/api/v1/users/favorites', {
    headers: { Cookie: userCookie },
  });
  const alreadyLiked = ((favBefore.json.data && favBefore.json.data.data) || []).some(
    (t) => t.id === tourId,
  );
  if (alreadyLiked) {
    await request('/api/v1/users/favorites/' + tourId, {
      method: 'PATCH',
      headers: { Cookie: userCookie },
    });
  }

  const like = await request('/api/v1/users/favorites/' + tourId, {
    method: 'PATCH',
    headers: { Cookie: userCookie },
  });
  check('like returns liked=true', like.res.status === 200 && like.json.liked === true, like.text);

  const favorites = await request('/favorites', { headers: { Cookie: userCookie } });
  check(
    '/favorites page lists liked tour',
    favorites.res.status === 200 && favorites.text.includes(tour.name),
  );

  const myTours = await request('/my-tours', { headers: { Cookie: userCookie } });
  check(
    '/my-tours page lists booked tour',
    myTours.res.status === 200 && myTours.text.includes(tour.name),
  );

  // ------------------------------------------------------------------
  // 5. Admin pages
  // ------------------------------------------------------------------
  const adminLogin = await login('admin@natours.test', 'password123');
  check('admin login returns 200', adminLogin.res.status === 200, adminLogin.text);
  const adminCookie = adminLogin.cookie;

  for (const [path, marker] of [
    ['/admin/tours', 'Manage tours'],
    ['/admin/users', 'Manage users'],
    ['/admin/reviews', 'Manage reviews'],
    ['/admin/bookings', 'Manage bookings'],
  ]) {
    const page = await request(path, { headers: { Cookie: adminCookie } });
    check(
      path + ' renders',
      page.res.status === 200 && page.text.includes(marker) && !page.text.includes('UH OH!'),
    );
  }

  // Admin create tour + add date
  const newTourName = 'Automated Tour ' + Date.now();
  const createTour = await request('/api/v1/tours', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      name: newTourName,
      price: 100,
      duration: 3,
      maxGroupSize: 10,
      difficulty: 'easy',
      summary: 'Created by automated test',
      description: 'Created by automated test',
      imageCover: 'tour-1-cover.jpg',
    }),
  });
  check('admin creates tour', createTour.res.status === 201, createTour.text);
  const newTourId = createTour.json && createTour.json.data && createTour.json.data.data.id;

  const addDate = await request('/api/v1/tours/' + newTourId + '/dates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ date: '2030-06-15' }),
  });
  check('admin adds tour date', addDate.res.status === 201, addDate.text);

  const editTour = await request('/api/v1/tours/' + newTourId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ price: 150 }),
  });
  check('admin edits tour', editTour.res.status === 200, editTour.text);

  const deleteTour = await request('/api/v1/tours/' + newTourId, {
    method: 'DELETE',
    headers: { Cookie: adminCookie },
  });
  check('admin deletes tour', deleteTour.res.status === 204, deleteTour.text);

  // Admin creates a user
  const newEmail = 'auto' + Date.now() + '@natours.test';
  const createUser = await request('/api/v1/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      name: 'Auto User',
      email: newEmail,
      password: 'password123',
      passwordConfirm: 'password123',
      role: 'user',
    }),
  });
  check('admin creates user', createUser.res.status === 201, createUser.text);

  // Admin reviews page create route (admin bypasses booked restriction)
  const adminReview = await request('/api/v1/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      tour: tourId,
      user: userId,
      review: 'Admin-created review ' + Date.now(),
      rating: 4,
    }),
  });
  // Should be rejected because that user already reviewed this tour, but the
  // admin bypass itself is what we are checking: not a 403.
  check('admin review is not blocked by booking rule', adminReview.res.status !== 403, adminReview.text);

  // ------------------------------------------------------------------
  // 6. Signup + refresh token
  // ------------------------------------------------------------------
  const signupEmail = 'signup' + Date.now() + '@natours.test';
  const signup = await request('/api/v1/users/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Signup Tester',
      email: signupEmail,
      password: 'password123',
      passwordConfirm: 'password123',
    }),
  });
  check('signup returns 201', signup.res.status === 201, signup.text);
  check('signup sets jwt cookie', cookieFrom(signup.setCookies).includes('jwt='));
  check('signup sets refresh cookie', cookieFrom(signup.setCookies).includes('refreshToken='));

  const signupCookie = cookieFrom(signup.setCookies);
  const refresh = await request('/api/v1/users/refreshToken', {
    method: 'POST',
    headers: { Cookie: signupCookie },
  });
  check('refresh token endpoint works', refresh.res.status === 200 && Boolean(refresh.json.token), refresh.text);

  // New user may not review an unbooked tour
  const newUserReview = await request('/api/v1/tours/' + tourId + '/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: signupCookie },
    body: JSON.stringify({ review: 'Should fail', rating: 5 }),
  });
  check('unbooked user cannot review', newUserReview.res.status === 403, newUserReview.text);

  // ------------------------------------------------------------------
  // 6b. Flutterwave checkout
  // ------------------------------------------------------------------
  const checkout = await request('/api/v1/payments/checkout/' + tourId, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: signupCookie },
    body: JSON.stringify({ date: dateId }),
  });
  const checkoutData = (checkout.json && checkout.json.data) || {};
  check(
    'flutterwave checkout returns a payment link',
    checkout.res.status === 200 && /^https?:\/\//.test(checkoutData.link || ''),
    checkout.text,
  );
  check('flutterwave checkout returns a reference', Boolean(checkoutData.txRef), checkout.text);

  const paymentStatus = await request(
    '/api/v1/payments/status/' + checkoutData.txRef,
    { headers: { Cookie: signupCookie } },
  );
  check(
    'payment status endpoint works',
    paymentStatus.res.status === 200 &&
      paymentStatus.json &&
      paymentStatus.json.data.status === 'pending',
    paymentStatus.text,
  );

  const badCallback = await request(
    '/api/v1/payments/callback?tx_ref=missing&status=cancelled',
    { redirect: 'manual' },
  );
  check(
    'payment callback redirects for an unknown reference',
    badCallback.res.status === 302,
    badCallback.text,
  );

  const webhookNoAuth = await request('/api/v1/payments/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: { tx_ref: checkoutData.txRef, status: 'successful' },
    }),
  });
  check(
    'webhook rejects requests without a valid signature',
    webhookNoAuth.res.status === 401 || webhookNoAuth.res.status === 503,
    webhookNoAuth.text,
  );

  // ------------------------------------------------------------------
  // 7. 2FA enable/disable (without completing code login)
  // ------------------------------------------------------------------
  const enable2fa = await request('/api/v1/users/twoFactor/enable', {
    method: 'PATCH',
    headers: { Cookie: signupCookie },
  });
  check('enable 2FA works', enable2fa.res.status === 200, enable2fa.text);

  const login2fa = await login(signupEmail, 'password123');
  check('login requires 2FA when enabled', login2fa.json && login2fa.json.requiresTwoFactor === true, login2fa.text);

  const disable2fa = await request('/api/v1/users/twoFactor/disable', {
    method: 'PATCH',
    headers: { Cookie: signupCookie },
  });
  check('disable 2FA works', disable2fa.res.status === 200, disable2fa.text);

  // ------------------------------------------------------------------
  console.log('\nRESULT:', pass, 'passed,', fail, 'failed');
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('TEST SCRIPT ERROR', err);
  process.exit(1);
});
