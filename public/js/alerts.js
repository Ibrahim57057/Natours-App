(function () {
  function showAlert(type, msg) {
    document.querySelectorAll('.alert').forEach(function (el) {
      el.remove();
    });

    var alert = document.createElement('div');
    alert.className = 'alert alert--' + type;
    alert.innerHTML = msg;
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
