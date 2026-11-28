/* Registro del service worker. Solo se habilita en http(s); file:// no lo permite. */
(function () {
  'use strict';

  if (!('serviceWorker' in navigator)) return;
  if (!/^(https?:)$/.test(location.protocol)) return;

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {
      /* La app sigue funcionando como página web normal. */
    });
  });
})();
