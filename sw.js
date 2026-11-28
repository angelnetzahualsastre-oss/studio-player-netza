/* Studio Player Netza · service worker para Android/PWA. */
(function () {
  'use strict';

  var CACHE = 'studio-player-netza-v1';
  var CORE = [
    './',
    './index.html',
    './descargar.html',
    './styles.css',
    './i18n.js',
    './enlaces.js',
    './app.js',
    './pwa.js',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png'
  ];

  self.addEventListener('install', function (event) {
    event.waitUntil(
      caches.open(CACHE).then(function (cache) {
        return cache.addAll(CORE);
      }).then(function () {
        return self.skipWaiting();
      })
    );
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (key) {
          return key !== CACHE;
        }).map(function (key) {
          return caches.delete(key);
        }));
      }).then(function () {
        return self.clients.claim();
      })
    );
  });

  self.addEventListener('fetch', function (event) {
    var request = event.request;
    var url;

    try {
      url = new URL(request.url);
    } catch (err) {
      return;
    }

    if (url.origin !== self.location.origin) return;
    if (request.method !== 'GET') return;
    if (url.pathname.indexOf('/api/') === 0) return;
    if (/\.zip$/i.test(url.pathname)) return;

    event.respondWith(
      caches.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (response && response.status === 200 && response.type === 'basic') {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(request, copy);
            });
          }
          return response;
        }).catch(function () {
          return caches.match('./index.html');
        });
      })
    );
  });
})();
