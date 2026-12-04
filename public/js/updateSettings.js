(function () {
  async function updateSettings(data, type) {
    try {
      var isPassword = type === 'password';
      var url = isPassword
        ? '/api/v1/users/updateMyPassword'
        : '/api/v1/users/updateMe';

      var options = {
        method: 'PATCH',
        credentials: 'same-origin',
      };

      if (data instanceof FormData) {
        options.body = data;
      } else {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(data);
      }

      var res = await fetch(url, options);
      var body = await res.json();

      if (!res.ok || body.status !== 'success') {
        throw new Error(body.message || 'Update failed');
      }

      window.showAlert(
        'success',
        (isPassword ? 'Password' : 'Account settings') + ' updated successfully!',
      );

      if (!isPassword) {
        window.setTimeout(function () {
          window.location.reload();
        }, 1200);
      }
    } catch (err) {
      window.showAlert('error', err.message || 'Could not update settings.');
    }
  }

  window.updateSettings = updateSettings;
})();
