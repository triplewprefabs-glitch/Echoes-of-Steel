// Notificações visuais do Metal Warriors. Mantém a API legada usada pelo jogo.
(function initMetalWarriorsUI() {
  'use strict';

  var timer = null;

  function toast(message) {
    var element = document.getElementById('toast-banner');
    if (!element) return;
    element.textContent = message;
    element.classList.remove('hidden');
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      element.classList.add('hidden');
      timer = null;
    }, 1800);
  }

  window.MWUI = Object.freeze({ toast: toast });
})();
