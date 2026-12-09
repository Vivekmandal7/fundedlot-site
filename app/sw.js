/*
 * FundedLot browser alerts: the one job of this service worker (scope /app/).
 * The server sends a message through the browser's own push service
 * (server/src/web/webPush.ts); this shows it, and a click opens the page it
 * names, in a workspace tab already open when there is one
 * (web-app/src/lib/browserAlerts.ts takes the message there).
 *
 * It answers no request: pages load from the network exactly as without it.
 */
'use strict';

var FALLBACK = '/app/notifications/';

/** Only a page of the workspace, never another site or a script URL. */
function pageOf(raw) {
  if (typeof raw !== 'string' || raw.length > 300) return FALLBACK;
  if (!/^\/app\/[A-Za-z0-9._~\-/]*(\?[A-Za-z0-9._~\-=&%]*)?$/.test(raw)) return FALLBACK;
  if (raw.indexOf('//') >= 0 || raw.indexOf('/..') >= 0) return FALLBACK;
  return raw;
}

function text(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = {};
  }
  var url = pageOf(d.url);
  var tag = text(d.tag, 64);
  var options = {
    body: text(d.body, 300),
    icon: '/assets/apple-touch-icon.png',
    data: { url: url },
    timestamp: Date.now(),
  };
  if (tag) {
    // A later alert with the same tag (the same signal's update) takes its place, and still sounds.
    options.tag = tag;
    options.renotify = true;
  }
  event.waitUntil(
    self.registration.showNotification(text(d.title, 120) || 'FundedLot', options).then(function () {
      // An open workspace tab updates its bell at once.
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (wins) {
        wins.forEach(function (w) {
          w.postMessage({ type: 'fl-push', url: url });
        });
      });
    }),
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = pageOf(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (wins) {
      var open = wins.filter(function (w) {
        return new URL(w.url).pathname.indexOf('/app/') === 0;
      });
      var tab =
        open.filter(function (w) {
          return w.focused;
        })[0] || open[0];
      if (tab) {
        tab.postMessage({ type: 'fl-open', url: url });
        return tab.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
