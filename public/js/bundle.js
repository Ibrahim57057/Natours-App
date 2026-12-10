/* ============================================================
   Natours browser bundle
   Plain ES5-friendly JavaScript, loaded from views/base.pug.
   ============================================================ */

/* alerts.js */
(function () {
  function showAlert(type, msg) {
    document.querySelectorAll('.alert').forEach(function (el) {
      el.remove();
    });

    var alert = document.createElement('div');
    alert.className = 'alert alert--' + (type === 'error' ? 'error' : 'success');

    var text = document.createElement('span');
    text.textContent = msg || '';
    alert.appendChild(text);

    document.body.appendChild(alert);

    window.setTimeout(function () {
      alert.style.transition = 'opacity .5s';
      alert.style.opacity = '0';
      window.setTimeout(function () {
        alert.remove();
      }, 500);
    }, 5000);
  }

  window.showAlert = showAlert;
})();

/* api.js */
(function () {
  async function api(url, options) {
    options = options || {};
    options.credentials = 'same-origin';

    var body = options.body;
    if (body && !(body instanceof FormData)) {
      options.headers = Object.assign(
        { 'Content-Type': 'application/json' },
        options.headers || {},
      );
      if (typeof body !== 'string') options.body = JSON.stringify(body);
    }

    var res = await fetch(url, options);
    var data = {};

    try {
      data = await res.json();
    } catch (err) {
      data = {};
    }

    if (!res.ok || (data.status && data.status !== 'success')) {
      throw new Error(
        (data && (data.message || data.error)) || 'Something went wrong.',
      );
    }

    return data;
  }

  window.api = api;
})();

/* login.js */
(function () {
  var twoFactorEmail = null;

  async function login(email, password) {
    try {
      var data = await window.api('/api/v1/users/login', {
        method: 'POST',
        body: { email: email, password: password },
      });

      if (data.requiresTwoFactor) {
        twoFactorEmail = data.email || email;
        var loginForm = document.querySelector('.form--login');
        var twoFactorForm = document.querySelector('.form--twofactor');
        if (loginForm) loginForm.style.display = 'none';
        if (twoFactorForm) twoFactorForm.style.display = 'block';
        window.showAlert('success', 'We emailed you a verification code.');
        return;
      }

      window.showAlert('success', 'Logged in successfully!');
      window.setTimeout(function () {
        window.location.assign('/');
      }, 900);
    } catch (err) {
      window.showAlert('error', err.message || 'Could not log in. Try again.');
    }
  }

  async function verifyTwoFactor(code) {
    try {
      await window.api('/api/v1/users/verify2fa', {
        method: 'POST',
        body: { email: twoFactorEmail, code: code },
      });

      window.showAlert('success', 'Logged in successfully!');
      window.setTimeout(function () {
        window.location.assign('/');
      }, 900);
    } catch (err) {
      window.showAlert('error', err.message || 'Invalid verification code.');
    }
  }

  async function logout() {
    try {
      await window.api('/api/v1/users/logout');
      window.location.assign('/');
    } catch (err) {
      window.showAlert('error', 'Error logging out! Try again.');
    }
  }

  window.login = login;
  window.verifyTwoFactor = verifyTwoFactor;
  window.logout = logout;
})();

/* signup.js */
(function () {
  async function signup(data) {
    try {
      await window.api('/api/v1/users/signup', {
        method: 'POST',
        body: data,
      });

      window.showAlert('success', 'Account created! Welcome to Natours.');
      window.setTimeout(function () {
        window.location.assign('/');
      }, 900);
    } catch (err) {
      window.showAlert('error', err.message || 'Could not create account.');
    }
  }

  window.signup = signup;
})();

/* updateSettings.js */
(function () {
  async function updateSettings(data, type) {
    try {
      var isPassword = type === 'password';
      var url = isPassword
        ? '/api/v1/users/updateMyPassword'
        : '/api/v1/users/updateMe';

      await window.api(url, {
        method: 'PATCH',
        body: data,
      });

      window.showAlert(
        'success',
        (isPassword ? 'Password' : 'Account settings') +
          ' updated successfully!',
      );

      if (!isPassword) {
        window.setTimeout(function () {
          window.location.reload();
        }, 900);
      }
    } catch (err) {
      window.showAlert('error', err.message || 'Could not update settings.');
    }
  }

  window.updateSettings = updateSettings;
})();

/* mapbox.js */
(function () {
  // Leaflet is used because it needs no API key. Leaflet is served from
  // /public so the app's Content Security Policy can stay strict
  // (script-src 'self'); only the map tiles come from CARTO's free basemap.
  var LEAFLET_CSS = '/vendor/leaflet/leaflet.css';
  var LEAFLET_JS = '/vendor/leaflet/leaflet.js';

  var leafletPromise = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;

    leafletPromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-leaflet-css]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = LEAFLET_CSS;
        link.setAttribute('data-leaflet-css', 'local');
        document.head.appendChild(link);
      }

      var script = document.createElement('script');
      script.src = LEAFLET_JS;
      script.async = true;
      script.setAttribute('data-leaflet-js', 'local');

      script.onload = function () {
        if (window.L) {
          resolve(window.L);
        } else {
          reject(new Error('Leaflet loaded but window.L is missing.'));
        }
      };

      script.onerror = function () {
        reject(new Error('Leaflet could not be loaded.'));
      };

      document.head.appendChild(script);
    });

    return leafletPromise;
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // GeoJSON stores coordinates as [longitude, latitude]; Leaflet uses
  // [latitude, longitude]. Invalid or empty [0, 0] points become null so the
  // map can skip them instead of zooming to the ocean.
  function toLatLng(location) {
    var coordinates = location && location.coordinates;

    if (!coordinates || coordinates.length < 2) return null;

    var lng = Number(coordinates[0]);
    var lat = Number(coordinates[1]);

    if (!isFinite(lng) || !isFinite(lat)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (Math.abs(lng) < 0.000001 && Math.abs(lat) < 0.000001) {
      return null;
    }

    return { lat: lat, lng: lng };
  }

  function stopTitle(location, index) {
    if (location.__start) {
      return location.description
        ? 'Tour start: ' + location.description
        : 'Tour start';
    }

    return index + 1 + '. ' + (location.description || 'Stop');
  }

  function renderFallback(mapEl, locations) {
    var wrapper = document.createElement('div');
    wrapper.style.cssText =
      'height:100%;overflow:auto;padding:2rem;box-sizing:border-box;';

    locations.forEach(function (loc, i) {
      var item = document.createElement('div');
      item.style.cssText =
        'background:#fff;border-radius:5px;padding:1.2rem 1.5rem;margin-bottom:1rem;box-shadow:0 .5rem 2rem rgba(0,0,0,.15);';

      var title = document.createElement('strong');
      title.textContent = stopTitle(loc, i);

      item.appendChild(title);

      if (loc.address) {
        var address = document.createElement('small');
        address.style.display = 'block';
        address.style.marginTop = '.4rem';
        address.textContent = loc.address;
        item.appendChild(address);
      }

      var coords = document.createElement('small');
      coords.style.display = 'block';
      coords.style.marginTop = '.4rem';
      coords.style.color = '#777';
      coords.textContent = (loc.coordinates || []).join(', ');
      item.appendChild(coords);

      wrapper.appendChild(item);
    });

    mapEl.innerHTML = '';
    mapEl.appendChild(wrapper);
  }

  function popupHtml(location, index) {
    var name = location.__start
      ? location.description || 'Tour start'
      : location.description || 'Stop ' + (index + 1);

    var html = '<div class="map-popup">';
    html += '<strong>' + escapeHtml(name) + '</strong>';

    if (location.__start) {
      html += '<span>Start of the tour</span>';
    } else if (location.day) {
      html += '<span>Day ' + escapeHtml(location.day) + '</span>';
    }

    if (location.address) {
      html += '<small>' + escapeHtml(location.address) + '</small>';
    }

    html += '</div>';
    return html;
  }

  function initLeafletMap(mapEl, locations) {
    var L = window.L;
    if (!L) return false;

    mapEl.innerHTML = '';
    mapEl.style.cssText = '';

    var points = [];

    locations.forEach(function (location, index) {
      var position = toLatLng(location);
      if (position) {
        points.push({
          location: location,
          index: index,
          position: position,
        });
      }
    });

    var map = L.map(mapEl, {
      scrollWheelZoom: false,
      zoomControl: true,
    });

    // OpenStreetMap's public tile server now returns "Access denied" for many
    // deployments, so use CARTO's free Voyager basemap instead. It still uses
    // OpenStreetMap data and does not require an API key.
    L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      {
        subdomains: 'abcd',
        maxZoom: 20,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
      },
    ).addTo(map);

    var pinIcon = L.icon({
      iconUrl: '/img/pin.png',
      iconSize: [32, 40],
      iconAnchor: [16, 40],
      popupAnchor: [0, -36],
    });

    var bounds = L.latLngBounds([]);
    var markers = [];

    points.forEach(function (point) {
      var latLng = [point.position.lat, point.position.lng];
      var title = stopTitle(point.location, point.index);

      var marker = L.marker(latLng, {
        icon: pinIcon,
        title: title,
      }).addTo(map);

      marker.bindPopup(popupHtml(point.location, point.index), {
        closeOnClick: false,
        autoClose: false,
        maxWidth: 280,
      });

      markers.push(marker);
      bounds.extend(latLng);
    });

    if (!markers.length) {
      return false;
    }

    if (markers.length === 1) {
      map.setView(markers[0].getLatLng(), 10);
    } else {
      map.fitBounds(bounds, {
        padding: [50, 50],
        maxZoom: 12,
      });
    }

    // Show the first stop on load so the map is immediately useful.
    markers[0].openPopup();

    // The map lives inside a CSS-sized section, so recalculate its size
    // after the first paint and whenever the viewport changes.
    window.setTimeout(function () {
      map.invalidateSize();
    }, 0);

    window.addEventListener('resize', function () {
      map.invalidateSize();
    });

    return true;
  }

  function displayMap(locations, startLocation) {
    var mapEl = document.getElementById('map');
    if (!mapEl) return;

    var stops = Array.isArray(locations) ? locations.slice() : [];

    if (startLocation && startLocation.coordinates) {
      stops.unshift({
        address: startLocation.address,
        description: startLocation.description,
        coordinates: startLocation.coordinates,
        __start: true,
      });
    }

    if (!stops.length) {
      mapEl.textContent = 'No locations available for this tour yet.';
      mapEl.style.cssText = 'padding:2rem;text-align:center;';
      return;
    }

    var hasValidPoint = stops.some(function (location) {
      return toLatLng(location) !== null;
    });

    if (!hasValidPoint) {
      renderFallback(mapEl, stops);
      return;
    }

    loadLeaflet()
      .then(function () {
        if (!initLeafletMap(mapEl, stops)) {
          renderFallback(mapEl, stops);
        }
      })
      .catch(function () {
        // If Leaflet cannot load, keep the readable list of stops.
        renderFallback(mapEl, stops);
      });
  }

  window.displayMap = displayMap;
})();

/* index.js */
(function () {
  function formValues(form) {
    var values = {};
    new FormData(form).forEach(function (value, key) {
      values[key] = value;
    });
    return values;
  }

  function byId(id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  }

  function init() {
    // Show the result of a Flutterwave redirect, then clean the URL so a
    // refresh does not repeat the message.
    var params = new URLSearchParams(window.location.search);
    var paymentResult = params.get('payment');
    if (paymentResult) {
      if (paymentResult === 'success') {
        window.showAlert(
          'success',
          'Payment successful! Your booking is confirmed.',
        );
      } else if (paymentResult === 'failed') {
        window.showAlert(
          'error',
          params.get('reason') ||
            'The payment was not completed. Please try again.',
        );
      }
      params.delete('payment');
      params.delete('reason');
      var query = params.toString();
      window.history.replaceState(
        {},
        '',
        window.location.pathname + (query ? '?' + query : ''),
      );
    }

    // ---------------------------------------------------------
    // Map
    // ---------------------------------------------------------
    var mapBox = document.getElementById('map');
    if (mapBox && window.displayMap) {
      try {
        var locations = JSON.parse(mapBox.dataset.locations || '[]');
        var startLocation = JSON.parse(
          mapBox.dataset.startLocation || 'null',
        );
        window.displayMap(locations, startLocation);
      } catch (err) {
        mapBox.textContent = 'Could not load tour locations.';
      }
    }

    // ---------------------------------------------------------
    // Login + two-factor
    // ---------------------------------------------------------
    var loginForm = document.querySelector('.form--login');
    if (loginForm && window.login) {
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        window.login(byId('email'), byId('password'));
      });
    }

    var twoFactorForm = document.querySelector('.form--twofactor');
    if (twoFactorForm && window.verifyTwoFactor) {
      twoFactorForm.addEventListener('submit', function (e) {
        e.preventDefault();
        window.verifyTwoFactor(byId('twofactor-code'));
      });
    }

    // ---------------------------------------------------------
    // Signup
    // ---------------------------------------------------------
    var signupForm = document.querySelector('.form--signup');
    if (signupForm && window.signup) {
      signupForm.addEventListener('submit', function (e) {
        e.preventDefault();

        if (byId('password') !== byId('password-confirm')) {
          window.showAlert('error', 'Passwords are not the same.');
          return;
        }

        window.signup({
          name: byId('name'),
          email: byId('email'),
          password: byId('password'),
          passwordConfirm: byId('password-confirm'),
        });
      });
    }

    // ---------------------------------------------------------
    // Logout
    // ---------------------------------------------------------
    var logOutBtn = document.querySelector('.nav__el--logout');
    if (logOutBtn && window.logout) {
      logOutBtn.addEventListener('click', function (e) {
        e.preventDefault();
        window.logout();
      });
    }

    // ---------------------------------------------------------
    // Account settings
    // ---------------------------------------------------------
    var userDataForm = document.querySelector('.form-user-data');
    if (userDataForm && window.updateSettings) {
      var photoInput = document.getElementById('photo');

      // Validate and preview the selected photo before uploading it.
      if (photoInput) {
        photoInput.addEventListener('change', function () {
          var file = photoInput.files && photoInput.files[0];
          if (!file) return;

          if (!file.type || file.type.indexOf('image/') !== 0) {
            window.showAlert('error', 'Please choose an image file.');
            photoInput.value = '';
            return;
          }

          if (file.size > 5 * 1024 * 1024) {
            window.showAlert(
              'error',
              'Photo is too large. Please choose an image smaller than 5 MB.',
            );
            photoInput.value = '';
            return;
          }

          var preview = document.querySelector('.form__user-photo');
          if (preview && window.FileReader) {
            var reader = new FileReader();
            reader.onload = function (event) {
              preview.src = event.target.result;
            };
            reader.readAsDataURL(file);
          }
        });
      }

      userDataForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        var form = new FormData();
        form.append('name', byId('name'));
        form.append('email', byId('email'));

        var photo = document.getElementById('photo');
        var hasPhoto = photo && photo.files && photo.files[0];
        if (hasPhoto) form.append('photo', photo.files[0]);

        var btn = userDataForm.querySelector('button');
        if (btn) {
          btn.disabled = true;
          btn.textContent = hasPhoto ? 'Uploading photo...' : 'Saving...';
        }

        await window.updateSettings(form, 'data');

        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Save settings';
        }
      });
    }

    var userPasswordForm = document.querySelector('.form-user-password');
    if (userPasswordForm && window.updateSettings) {
      userPasswordForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        var btn = userPasswordForm.querySelector('button');
        if (btn) btn.textContent = 'Saving...';

        await window.updateSettings(
          {
            passwordCurrent: byId('password-current'),
            password: byId('password'),
            passwordConfirm: byId('password-confirm'),
          },
          'password',
        );

        if (btn) btn.textContent = 'Save password';
      });
    }

    // ---------------------------------------------------------
    // Two-factor settings
    // ---------------------------------------------------------
    var twoFactorSettings = document.querySelector('.form--twofactor-settings');
    if (twoFactorSettings) {
      twoFactorSettings.addEventListener('submit', async function (e) {
        e.preventDefault();

        var enabled = twoFactorSettings.dataset.enabled === 'true';
        var url = enabled
          ? '/api/v1/users/twoFactor/disable'
          : '/api/v1/users/twoFactor/enable';

        try {
          await window.api(url, { method: 'PATCH' });
          window.showAlert(
            'success',
            'Two-factor authentication ' + (enabled ? 'disabled.' : 'enabled.'),
          );
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message);
        }
      });
    }

    // ---------------------------------------------------------
    // Booking
    // ---------------------------------------------------------
    var bookForm = document.querySelector('.form--book-tour');
    if (bookForm) {
      bookForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        var tourId = bookForm.dataset.tourId;
        var dateInput = bookForm.querySelector('[name="date"]');
        var submitBtn = bookForm.querySelector('button[type="submit"]');

        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Redirecting to payment...';
        }

        try {
          var data = await window.api(
            '/api/v1/payments/checkout/' + tourId,
            {
              method: 'POST',
              body: { date: dateInput.value },
            },
          );

          var link = data.data && data.data.link;
          if (!link) throw new Error('Flutterwave did not return a payment link.');

          window.showAlert('success', 'Redirecting you to secure payment...');
          window.location.assign(link);
        } catch (err) {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Book tour now!';
          }
          window.showAlert(
            'error',
            err.message || 'Could not start the payment.',
          );
        }
      });
    }

    // ---------------------------------------------------------
    // Like / favourite a tour
    // ---------------------------------------------------------
    var likeBtn = document.querySelector('.btn--like');
    if (likeBtn) {
      likeBtn.addEventListener('click', async function () {
        var tourId = likeBtn.dataset.tourId;

        try {
          var data = await window.api(
            '/api/v1/users/favorites/' + tourId,
            { method: 'PATCH' },
          );

          likeBtn.dataset.liked = data.liked ? 'true' : 'false';
          likeBtn.textContent = data.liked ? '♥ Liked' : '♡ Like tour';
          window.showAlert(
            'success',
            data.liked ? 'Tour added to favourites.' : 'Tour removed from favourites.',
          );
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update favourites.');
        }
      });
    }

    // ---------------------------------------------------------
    // Create review from the tour page
    // ---------------------------------------------------------
    var reviewForm = document.querySelector('.form--review');
    if (reviewForm) {
      reviewForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        var tourId = reviewForm.dataset.tourId;
        var values = formValues(reviewForm);

        try {
          await window.api('/api/v1/tours/' + tourId + '/reviews', {
            method: 'POST',
            body: {
              review: values.review,
              rating: Number(values.rating),
            },
          });

          window.showAlert('success', 'Thanks for your review!');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not submit review.');
        }
      });
    }

    // ---------------------------------------------------------
    // My reviews: edit + delete
    // ---------------------------------------------------------
    document.querySelectorAll('.form--edit-review').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();

        var values = formValues(form);

        try {
          await window.api('/api/v1/reviews/' + form.dataset.reviewId, {
            method: 'PATCH',
            body: {
              review: values.review,
              rating: Number(values.rating),
            },
          });

          window.showAlert('success', 'Review updated!');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update review.');
        }
      });
    });

    document.querySelectorAll('.btn--delete-review').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!window.confirm('Delete this review?')) return;

        try {
          await window.api('/api/v1/reviews/' + btn.dataset.reviewId, {
            method: 'DELETE',
          });
          window.location.reload();
        } catch (err) {
          window.showAlert('error', err.message || 'Could not delete review.');
        }
      });
    });

    // ---------------------------------------------------------
    // Admin: delete buttons (any resource)
    // ---------------------------------------------------------
    document.querySelectorAll('.btn--admin-delete').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!window.confirm('Are you sure you want to delete this?')) return;

        try {
          await window.api(btn.dataset.url, { method: 'DELETE' });
          window.location.reload();
        } catch (err) {
          window.showAlert('error', err.message || 'Could not delete item.');
        }
      });
    });

    // ---------------------------------------------------------
    // Admin: tours
    // ---------------------------------------------------------
    var createTour = document.querySelector('.form--admin-create-tour');
    if (createTour) {
      createTour.addEventListener('submit', async function (e) {
        e.preventDefault();
        var values = formValues(createTour);
        values.imageCover = 'tour-1-cover.jpg';

        try {
          await window.api('/api/v1/tours', { method: 'POST', body: values });
          window.showAlert('success', 'Tour created.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not create tour.');
        }
      });
    }

    document.querySelectorAll('.form--admin-edit-tour').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();

        try {
          await window.api('/api/v1/tours/' + form.dataset.id, {
            method: 'PATCH',
            body: formValues(form),
          });
          window.showAlert('success', 'Tour updated.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update tour.');
        }
      });
    });

    document.querySelectorAll('.form--admin-add-date').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();

        try {
          await window.api('/api/v1/tours/' + form.dataset.id + '/dates', {
            method: 'POST',
            body: formValues(form),
          });
          window.showAlert('success', 'Date added.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not add date.');
        }
      });
    });

    // ---------------------------------------------------------
    // Admin: users
    // ---------------------------------------------------------
    var createUser = document.querySelector('.form--admin-create-user');
    if (createUser) {
      createUser.addEventListener('submit', async function (e) {
        e.preventDefault();

        try {
          await window.api('/api/v1/users', {
            method: 'POST',
            body: formValues(createUser),
          });
          window.showAlert('success', 'User created.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not create user.');
        }
      });
    }

    document.querySelectorAll('.form--admin-edit-user').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();

        try {
          await window.api('/api/v1/users/' + form.dataset.id, {
            method: 'PATCH',
            body: formValues(form),
          });
          window.showAlert('success', 'User updated.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update user.');
        }
      });
    });

    // ---------------------------------------------------------
    // Admin: reviews
    // ---------------------------------------------------------
    var createReview = document.querySelector('.form--admin-create-review');
    if (createReview) {
      createReview.addEventListener('submit', async function (e) {
        e.preventDefault();
        var values = formValues(createReview);
        values.rating = Number(values.rating);

        try {
          await window.api('/api/v1/reviews', {
            method: 'POST',
            body: values,
          });
          window.showAlert('success', 'Review created.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not create review.');
        }
      });
    }

    document.querySelectorAll('.form--admin-edit-review').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var values = formValues(form);
        values.rating = Number(values.rating);

        try {
          await window.api('/api/v1/reviews/' + form.dataset.id, {
            method: 'PATCH',
            body: values,
          });
          window.showAlert('success', 'Review updated.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update review.');
        }
      });
    });

    // ---------------------------------------------------------
    // Admin: bookings
    // ---------------------------------------------------------
    var createBooking = document.querySelector('.form--admin-create-booking');
    if (createBooking) {
      createBooking.addEventListener('submit', async function (e) {
        e.preventDefault();
        var values = formValues(createBooking);

        try {
          await window.api('/api/v1/bookings', {
            method: 'POST',
            body: values,
          });
          window.showAlert('success', 'Booking created.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not create booking.');
        }
      });
    }

    document.querySelectorAll('.form--admin-edit-booking').forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();

        var paidBox = form.querySelector('[name="paid"]');
        var values = formValues(form);
        values.paid = paidBox ? paidBox.checked : false;

        try {
          await window.api('/api/v1/bookings/' + form.dataset.id, {
            method: 'PATCH',
            body: values,
          });
          window.showAlert('success', 'Booking updated.');
          window.setTimeout(function () {
            window.location.reload();
          }, 900);
        } catch (err) {
          window.showAlert('error', err.message || 'Could not update booking.');
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
