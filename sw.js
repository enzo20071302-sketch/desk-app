// Minimal service worker so the app can be added to the home screen. No caching of /api.
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => self.clients.claim());
