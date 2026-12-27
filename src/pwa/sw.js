/*
 * App-shell service worker. The build fills in the two constants (see renderServiceWorker.ts).
 *
 * Updates are deliberately unhurried: a new worker waits until every tab is closed, so it can never
 * delete files a running tab still needs. Pages come from the network first, so anyone online gets
 * the newest release regardless of which worker is active.
 *
 * To switch the worker off for everyone, ship a sw.js that calls `self.registration.unregister()`.
 */
const PREFIX = 'notes-shell-';
const CACHE = PREFIX + '__VERSION__';
const PRECACHE = [/* __PRECACHE__ */];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Notes and sessions are never cached here; the store keeps its own offline copy.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  const fromCache = (key) => caches.open(CACHE).then((cache) => cache.match(key));

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async (error) => {
        const shell = await fromCache('/');
        if (shell) return shell;
        throw error;
      }),
    );
  } else if (PRECACHE.includes(url.pathname)) {
    event.respondWith(fromCache(url.pathname).then((hit) => hit || fetch(request)));
  }
});
