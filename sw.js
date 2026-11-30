// Keeps the app files on the phone so LessonLog opens without internet.
// The lessons themselves are in IndexedDB and never pass through here.
//
// Strategy: answer from the cache at once, and refresh the cache in the background,
// so a new version you publish is used from the next launch on.

const CACHE = 'lesson-log-v2';

const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/dates.js',
  'js/db.js',
  'js/icons.js',
  'js/lesson.js',
  'js/notifications.js',
  'js/reminders.js',
  'js/repository.js',
  'js/week.js',
  'fonts/fraunces_semibold.ttf',
  'fonts/fraunces_bold.ttf',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);

      if (cached) {
        event.waitUntil(fresh);
        return cached;
      }
      return (await fresh) ?? (await cache.match('index.html')) ?? Response.error();
    }),
  );
});

// Tapping a reminder notification opens LessonLog on that lesson.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => undefined);
    }),
  );
});
