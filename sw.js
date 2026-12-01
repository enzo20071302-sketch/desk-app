// Plan B: no web push. Minimal service worker so the app can be added to the home screen.
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => self.clients.claim());
