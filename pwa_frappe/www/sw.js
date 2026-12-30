// Service Worker
//
// Safari (iOS and macOS) is strict about service workers, so this worker only touches what is
// safe to cache:
// - Static files (/assets/, public /files/) are cached and refreshed in the background.
// - Pages are always loaded from the network, never from the cache. Pages carry the CSRF token
//   and the session, and Safari refuses a cached page that was a redirect
//   ("Response served by service worker has redirections").
// - API calls, socket.io, non-GET requests, range requests (video/audio) and other sites are
//   left to the browser.
var CACHE_NAME = 'frappe-static-v{{ sw_version }}';

var urlsToCache = [
    '/manifest.json',
    {%- for link in precache_urls %}
    '{{ link }}',
    {%- endfor %}
];

var DEFAULT_ICON = '{{ (favicon or "/assets/frappe/images/favicon.png") | abs_url }}';

self.addEventListener('install', function (event) {
    // One missing file must not stop the others from being cached.
    event.waitUntil(
        caches.open(CACHE_NAME).then(function (cache) {
            return Promise.all(urlsToCache.map(function (url) {
                return cache.add(new Request(url, { cache: 'reload' })).catch(function (err) {
                    console.log('[SW] Could not cache ' + url + ': ' + err);
                });
            }));
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (key) {
                if (key !== CACHE_NAME) {
                    console.log('[SW] Cleaning cache ' + key);
                    return caches.delete(key);
                }
            }));
        })
        // No clients.claim(): app pages with their own worker (Raven) take a new controller for an
        // update of themselves and ask the person to refresh. Push works without it; caching starts
        // with the next page.
    );
});

function isCacheableAsset(request, url) {
    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return false;
    }
    if (request.headers.has('range')) {
        return false;
    }
    return url.pathname.indexOf('/assets/') === 0 || url.pathname.indexOf('/files/') === 0;
}

// Safari refuses to show a page whose response was redirected inside the worker. Copy the
// response into a fresh one without the redirect flag.
function withoutRedirect(response) {
    if (!response.redirected) {
        return Promise.resolve(response);
    }
    return response.blob().then(function (body) {
        return new Response(body, {
            headers: response.headers,
            status: response.status,
            statusText: response.statusText,
        });
    });
}

self.addEventListener('fetch', function (event) {
    var request = event.request;
    var url = new URL(request.url);

    if (request.mode === 'navigate') {
        if (request.method !== 'GET' || url.origin !== self.location.origin) {
            return;
        }
        event.respondWith(fetch(request).then(withoutRedirect));
        return;
    }

    if (!isCacheableAsset(request, url)) {
        return;  // let the browser handle it normally
    }

    event.respondWith(
        caches.open(CACHE_NAME).then(function (cache) {
            return cache.match(request).then(function (cached) {
                var network = fetch(request).then(function (response) {
                    if (response.ok && response.type === 'basic' && !response.redirected) {
                        cache.put(request, response.clone());
                    }
                    return response;
                });
                if (cached) {
                    event.waitUntil(network.catch(function () {}));
                    return cached;
                }
                return network;
            });
        })
    );
});

// Push messages. FCM sends `{"data": {...}, "from": ..., "fcmMessageId": ...}`; classic web push
// may send plain text. Safari cancels the subscription after a few pushes that show nothing, so
// every push shows a notification and the event waits for it.
function parsePush(event) {
    var data = {};
    if (!event.data) {
        return data;
    }
    try {
        var json = event.data.json();
        data = json.data || json.notification || json;
    } catch (e) {
        data = { title: event.data.text() };
    }
    return data;
}

self.addEventListener('push', function (event) {
    var data = parsePush(event);
    var options = {
        body: data.body || '',
        icon: data.notification_icon || data.icon || DEFAULT_ICON,
        tag: data.tag || undefined,
        data: { url: data.click_action || data.url || '/app' },
    };
    event.waitUntil(
        self.registration.showNotification(data.title || 'Notification', options)
    );
});

self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    var url = (event.notification.data && event.notification.data.url) || '/app';
    var target = new URL(url, self.location.origin).href;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
            for (var i = 0; i < windows.length; i++) {
                if (windows[i].url === target && 'focus' in windows[i]) {
                    return windows[i].focus();
                }
            }
            return self.clients.openWindow(target);
        })
    );
});
