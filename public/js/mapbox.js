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
