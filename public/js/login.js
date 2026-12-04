(function () {
  async function login(email, password) {
    try {
      var res = await fetch('/api/v1/users/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password }),
      });
      var data = await res.json();

      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Login failed');
      }

      window.showAlert('success', 'Logged in successfully!');
      window.setTimeout(function () {
        window.location.assign('/');
      }, 1200);
    } catch (err) {
      window.showAlert('error', err.message || 'Could not log in. Try again.');
    }
  }

  async function logout() {
    try {
      var res = await fetch('/api/v1/users/logout', {
        credentials: 'same-origin',
      });
      var data = await res.json();

      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Logout failed');
      }

      window.location.assign('/');
    } catch (err) {
      window.showAlert('error', 'Error logging out! Try again.');
    }
  }

  window.login = login;
  window.logout = logout;
})();
