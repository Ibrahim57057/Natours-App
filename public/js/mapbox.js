(function () {
  var MAPBOX_TOKEN =
    'YOUR_MAPBOX_PUBLIC_TOKEN';

  function renderFallback(mapEl, locations) {
    var wrapper = document.createElement('div');
    wrapper.style.cssText =
      'height:100%;overflow:auto;padding:2rem;box-sizing:border-box;';

    locations.forEach(function (loc, i) {
      var item = document.createElement('div');
      item.style.cssText =
        'background:#fff;border-radius:5px;padding:1.2rem 1.5rem;margin-bottom:1rem;box-shadow:0 .5rem 2rem rgba(0,0,0,.15);';

      var title = document.createElement('strong');
      title.textContent = (i + 1) + '. ' + (loc.description || 'Stop');

      var coords = document.createElement('small');
      coords.textContent = (loc.coordinates || []).join(', ');

      item.appendChild(title);
      item.appendChild(document.createElement('br'));
      item.appendChild(coords);
      wrapper.appendChild(item);
    });

    mapEl.innerHTML = '';
    mapEl.appendChild(wrapper);
  }

  function displayMap(locations) {
    var mapEl = document.getElementById('map');
    if (!mapEl) return;

    var stops = locations || [];

    if (!stops.length) {
      mapEl.textContent = 'No locations available for this tour yet.';
      mapEl.style.cssText = 'padding:2rem;text-align:center;';
      return;
    }

    // Mapbox GL is optional. Without it, show a readable list of stops.
    if (typeof window.mapboxgl === 'undefined') {
      renderFallback(mapEl, stops);
      return;
    }

    window.mapboxgl.accessToken = MAPBOX_TOKEN;

    var geojson = {
      type: 'FeatureCollection',
      features: stops.map(function (loc) {
        return {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: loc.coordinates,
          },
          properties: {
            description: loc.description || 'Stop',
          },
        };
      }),
    };

    var map = new window.mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/jonasschmedtmann/cjnxfn3zk7bj52rpegdltx58h',
      scrollZoom: false,
    });

    var bounds = new window.mapboxgl.LngLatBounds();

    geojson.features.forEach(function (marker) {
      var el = document.createElement('div');
      el.className = 'marker';

      new window.mapboxgl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(marker.geometry.coordinates)
        .addTo(map);

      new window.mapboxgl.Popup({ offset: 30, closeOnClick: false })
        .setLngLat(marker.geometry.coordinates)
        .setHTML('<p>' + marker.properties.description + '</p>')
        .addTo(map);

      bounds.extend(marker.geometry.coordinates);
    });

    map.fitBounds(bounds, {
      padding: { top: 200, bottom: 150, left: 50, right: 50 },
    });
  }

  window.displayMap = displayMap;
})();
