/**
 * The cache that lets the app open at once, with or without a network.
 *
 * Everything the app is made of is fetched when this worker is installed and
 * kept in a cache named after the build. Afterwards the app opens from that
 * cache straight away — no round trip to ask whether something changed, which
 * on a slow network was most of the wait — while anything it talks to (the
 * shared database) still goes to the network.
 *
 * An update is never missed for that: every change to the app changes this
 * file (tools/bundle.js stamps BUILD from the sources), the app asks for this
 * file each time it comes back to the front (`updateViaCache: 'none'`), and a
 * new worker fetches the new files — past the browser's own copies — into a
 * cache of its own, takes over at once, deletes the old cache, and the app
 * reloads itself once. A cache holds one build only, never a mix of two.
 * Bump VERSION when something worth announcing changes — tools/bundle.js
 * checks that it matches the version the page shows.
 */

const VERSION = 'v20';
/** Written by tools/bundle.js from the sources: it moves whenever they do. */
const BUILD = 'bf9b4716';
const CACHE = `marque-points-${VERSION}-${BUILD}`;

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  // The app as tools/bundle.js builds it: the modules of src/ are all in
  // dist/app.js. Both languages and the parts fetched later are kept too, so
  // that choosing English or opening a game works without a network.
  './dist/app.js',
  './dist/lang-fr.js',
  './dist/lang-en.js',
  './dist/holo.js',
  './dist/arcade.js',
  './dist/games.js',
];

// What the app cannot open without: its page, its look, its code and its
// words. The rest (icons, the parts opened later) may come afterwards.
const NEEDED = ['./index.html', './styles.css', './dist/app.js', './dist/lang-fr.js', './dist/lang-en.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // `reload`: from the site, never the browser's own copy — GitHub Pages
      // lets one be held for ten minutes, and an old file kept under the new
      // build would stay until the next.
      const take = async (url) => {
        const response = await fetch(new Request(url, { cache: 'reload' }));
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        // The page must be the one this worker was built with: just after a
        // publication the site can still hand out the previous page for a few
        // minutes, and a cache mixing two builds can leave the screen blank.
        if (url === './index.html') {
          const page = await response.clone().text();
          if (!page.includes(`name="app-build" content="${BUILD}"`)) throw new Error('index.html is from another build');
        }
        await cache.put(url, response);
      };
      // Everything the app needs, or no new version at all: an install that
      // fails leaves the previous worker and its complete cache in charge, and
      // the browser tries again the next time the app comes to the front.
      // Taking over with half a cache is what left an empty white page when
      // the app was opened again after a while, with a weak network.
      try {
        await Promise.all(NEEDED.map(take));
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
      await Promise.all(SHELL.filter((url) => !NEEDED.includes(url)).map((url) => take(url).catch(() => null)));
      await self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only ever serve this app's own files from the cache: the shared database
  // and anything else must keep talking to the network.
  if (url.origin !== self.location.origin) return;

  // Opening the app: its page from the cache, whatever comes after the
  // address (?…, #…). Other pages of the site (the old links' relays) go to
  // the network, as before.
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const isApp = request.mode === 'navigate' && (path === '' || path === 'index.html');

  event.respondWith(answer(request, isApp));
});

/** A promise that gives up after `ms`, with null, rather than wait for ever. */
function within(ms, promise) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * What to answer, never left hanging: a page that waits on its stylesheet or
 * its own address shows nothing at all on an iPhone, only white.
 */
async function answer(request, isApp) {
  const key = isApp ? './index.html' : request;
  const options = { ignoreSearch: isApp };
  // This build's copy. The cache can be slow to answer when the phone has
  // just woken the app: past a few seconds, the network instead.
  const kept = await within(3000, caches.open(CACHE).then((cache) => cache.match(key, options))).catch(() => null);
  if (kept) return kept;
  // Not kept (yet): the network, remembered for next time.
  const network = fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' })).then((response) => {
    if (response && response.ok && !isApp) {
      caches.open(CACHE).then((cache) => cache.put(request, response.clone())).catch(() => {});
    }
    return response;
  });
  network.catch(() => {});
  const fetched = await within(isApp ? 8000 : 20000, network).catch(() => null);
  if (fetched) return fetched;
  // No network, or one too slow to wait for: any copy still here, even of an
  // earlier build; and for the app's page, a page that says so and offers to
  // try again, rather than the browser's white screen.
  const older = await within(3000, caches.match(key, options)).catch(() => null);
  if (older) return older;
  return isApp ? stuckPage() : Response.error();
}

/** The app's page could not be had: say so, in a few words and with a way out. */
function stuckPage() {
  const english = /^en\b/i.test(self.navigator?.language || '');
  const [title, hint, again] = english
    ? ['Together could not open', 'The network did not answer in time.', 'Try again']
    : ['Together n’a pas pu s’ouvrir', 'Le réseau n’a pas répondu à temps.', 'Réessayer'];
  return new Response(
    `<!DOCTYPE html><html lang="${english ? 'en' : 'fr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="refresh" content="20"><title>Together</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050b16;color:#e8f4ff;font:17px/1.5 system-ui,sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:12px;padding:12px 22px;border-radius:999px;background:#5ff3ff;color:#050b16;text-decoration:none;font-weight:600}</style>
</head><body><main><h1>${title}</h1><p>${hint}</p><a href="./">${again}</a></main></body></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

// A notification from the notifier (supabase/functions/notifier): shown at
// once — a push the user does not see is one the phone stops delivering.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Together', {
      body: message.body || '',
      tag: message.tag || undefined,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: { url: message.url || './' },
    }),
  );
});

// Tapped: the app's page for it, in the window already open if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.registration.scope));
      if (open) {
        return open.focus().then((client) => (client || open).navigate(url)).catch(() => self.clients.openWindow(url));
      }
      return self.clients.openWindow(url);
    }),
  );
});
