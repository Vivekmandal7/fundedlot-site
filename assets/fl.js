(function (root) {
'use strict';
var FL = (root.FL = root.FL || {});
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var NAMES = { XAUUSD: 'Gold', XAGUSD: 'Silver', BTCUSD: 'Bitcoin', ETHUSD: 'Ethereum', SOLUSD: 'Solana', US30: 'Dow 30', NAS100: 'Nasdaq 100', SPX500: 'S&P 500' };
var UNITS = { pips: 'pips', points: 'pts', percent: '%' };
function esc(s) {
return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
function round(n, d) { var f = Math.pow(10, d); return String(Math.round(n * f) / f); }
function signed(n, d) { return (n > 0 ? '+' : n < 0 ? '−' : '') + round(Math.abs(n), d); }
function pad(n) { return n < 10 ? '0' + n : String(n); }
function when(iso) {
var d = new Date(iso);
return isNaN(d.getTime()) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ', ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UTC';
}
function day(iso) {
var d = new Date(iso);
return isNaN(d.getTime()) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}
function market(sym) {
if (NAMES[sym]) return NAMES[sym];
return /^[A-Z]{6}$/.test(sym) ? sym.slice(0, 3) + '/' + sym.slice(3) : sym;
}
var WINDOW = 30, MIN_SAMPLE = 5, DAY_MS = 864e5;
var LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function signals(c) {
var f = c && Array.isArray(c.feed) ? c.feed : [];
var seen = new Set();
if (c && Array.isArray(c.monthFeed)) f = f.concat(c.monthFeed);
return f.filter(function (s) {
if (!s || !s.id || !s.instrument || seen.has(s.id)) return false;
seen.add(s.id);
return !s.removed;
}).sort(function (a, b) {
return String(b.postedAt || '').localeCompare(String(a.postedAt || ''));
});
}
function decided(s) { return s.outcome === 'closed' || s.outcome === 'invalidated' || s.outcome === 'hit'; }
function inCat(s, cat) { return !cat || s.category === cat; }
function resultOf(s) {
if (s.outcome === 'active') return null;
if (s.outcome === 'expired') return 'noTrade';
var r = num(s.outcomeR);
if (r !== null) return r > 0 ? 'won' : r < 0 ? 'lost' : 'flat';
return s.outcome === 'hit' ? 'won' : s.outcome === 'invalidated' ? 'lost' : 'flat';
}
function outcome(s) {
var res = resultOf(s);
var tone = res === 'won' ? 'is-win' : res === 'lost' ? 'is-loss' : '';
var hits = s.targetsHit || 0;
switch (s.outcome) {
case 'active': return { tone: 'is-live', label: hits ? 'Live · TP' + hits + ' hit' : 'Live now' };
case 'expired': return { tone: '', label: 'No entry' };
case 'invalidated': return { tone: tone, label: (hits ? 'TP' + hits + ' hit, then stop' : 'Stop') + (res === 'flat' ? ' at entry' : '') };
case 'hit': return { tone: 'is-win', label: 'TP' + (s.targetCount || hits || 1) + ' hit' };
case 'closed': return { tone: tone, label: hits ? 'TP' + hits + ' hit, closed' : 'Closed' };
default: return { tone: '', label: String(s.outcome || '') };
}
}
function decimals(v) { var m = String(v).match(/\.(\d+)$/); return m ? m[1].length : 0; }
function dpOf(s) {
var d = Math.max(decimals(s.entry), decimals(s.stop));
(s.targets || []).forEach(function (t) { d = Math.max(d, decimals(t.price)); });
return Math.min(d, 6);
}
function level(v, dp) { return num(v) === null ? '' : v.toFixed(dp); }
function moveOf(m) {
if (!m || num(m.value) === null) return '';
return signed(m.value, m.unit === 'percent' ? 2 : 1) + (m.unit === 'percent' ? '%' : ' ' + (UNITS[m.unit] || m.unit));
}
function move(s) { return moveOf(s.move); }
function exitOf(s) {
var e = num(s.entry), st = num(s.stop), tg = s.targets || [], r = num(s.outcomeR);
if (s.outcome === 'hit' && tg.length && num(tg[tg.length - 1].price) !== null) return tg[tg.length - 1].price;
if (e === null || st === null || r === null) return null;
if (s.outcome === 'invalidated' && r <= -0.995) return st;
return e + (s.side === 'short' ? -1 : 1) * r * Math.abs(e - st);
}
function recordOf(c, cat) {
var rec = c && c.record && c.record.tallies;
if (rec) {
var g = rec[cat || 'all'] || {};
return { open: g.open || 0, t: g.d30 || null, since: c.record.since || null, min: c.record.minSample || MIN_SAMPLE };
}
var now = Date.now(), from = now - WINDOW * DAY_MS, open = 0, since = null;
var t = { targetSignals: 0, targetsHit: 0, closed: 0, won: 0, lost: 0, flat: 0, noTrade: 0, removed: 0, verified: 0, winRate: null, net: { pips: 0, points: 0, percent: 0 } };
signals(c).forEach(function (s) {
if (!inCat(s, cat)) return;
if (s.postedAt && (!since || s.postedAt < since)) since = s.postedAt;
if (s.outcome === 'active') { if (!s.removed) open += 1; return; }
var res = resultOf(s), at = Date.parse(s.outcomeAt || s.postedAt);
if (!res || !(at >= from && at <= now)) return;
if (res === 'noTrade') { t.noTrade += 1; return; }
t[res] += 1;
t.closed += 1;
var hits = num(s.targetsHit);
if (hits === null) hits = (s.targets || []).filter(function (target) { return target.hitAt; }).length;
if (hits > 0) t.targetSignals += 1;
t.targetsHit += hits;
if (s.addedLater) t.historical = (t.historical || 0) + 1;
if (s.tracked && !s.addedLater) t.verified += 1;
var m = s.move;
if (m && num(m.value) !== null && typeof t.net[m.unit] === 'number') t.net[m.unit] += m.value;
});
var dec = t.won + t.lost;
t.winRate = !t.historical && dec >= MIN_SAMPLE ? t.won / dec : null;
return { open: open, t: t, since: since, min: MIN_SAMPLE };
}
function netParts(net) {
var out = [];
if (!net) return out;
if (num(net.pips)) out.push({ v: net.pips, u: 'pips' });
if (num(net.points)) out.push({ v: net.points, u: 'points' });
if (num(net.percent)) out.push({ v: net.percent, u: '%' });
return out;
}
function netText(p) { return p.u === '%' ? signed(p.v, 2) + '%' : signed(p.v, 1) + ' ' + p.u; }
FL.rec = {
tally: function (c, cat) {
var g = recordOf(c, cat), t = g.t, where = cat ? ' in this market' : '';
var live = t && t.published;
var original = live ? ' Published live in the app · ' + live.won + ' won, ' + live.lost + ' lost, ' + live.flat + ' flat. ' +
(live.removed ? live.removed + ' removed from the list but retained in the live figures. ' : '') +
(num(live.winRate) === null ? 'The live win rate needs ' + g.min + ' wins or losses.' : 'Live win rate ' + Math.round(live.winRate * 100) + '%.') : '';
if (live && !t.closed && !t.noTrade) return '<p class="rec-note">No visible results in the last 30 days' + where + '.' + original + '</p>';
if (!t || (t.closed === 0 && t.noTrade === 0)) {
return '<p class="rec-note">' + (g.open
? g.open + ' live now' + where + '. Each one goes on the record here once it closes, win or loss.'
: 'No signals closed' + where + ' in the last 30 days.') + '</p>';
}
var parts = netParts(t.net), main = parts[0], rate = num(t.winRate);
var how = t.verified === t.closed ? 'each decided by live prices' : t.verified + ' of ' + t.closed + ' decided by live prices, the rest marked by the desk';
return '<div class="rec-tally">' +
'<div class="rt"><b>' + (num(t.targetSignals) === null ? '—' : t.targetSignals) + '</b><span>reached a target</span></div>' +
'<div class="rt"><b>' + t.won + '</b><span>won</span></div>' +
'<div class="rt"><b>' + t.lost + '</b><span>lost</span></div>' +
'<div class="rt ' + (main && main.v > 0 ? 'is-win' : main && main.v < 0 ? 'is-loss' : '') + '"><b>' + (main ? signed(main.v, main.u === '%' ? 2 : 1) + (main.u === '%' ? '%' : '') : '0') +
'</b><span>' + (main && main.u !== '%' ? main.u + ' net' : main ? 'net' : 'pips net') + '</span></div>' +
'</div><p class="rec-note">Last ' + WINDOW + ' days' + where + ' · ' + t.closed + ' closed · ' +
(num(t.targetsHit) === null ? '' : t.targetsHit + ' individual targets hit · ') + how + '.' +
(t.historical ? ' Includes ' + t.historical + ' historical entries added later.' : '') +
(g.open ? ' ' + g.open + ' live now.' : '') + original +
(rate !== null && !live ? ' Live win rate ' + Math.round(rate * 100) + '%.' : '') +
(parts.length > 1 ? ' Net: ' + parts.map(netText).join(' · ') + '.' : '') +
(t.flat ? ' ' + t.flat + ' closed at entry.' : '') +
(t.noTrade === 1 ? ' 1 never reached its entry, so it counts for nothing.' : t.noTrade ? ' ' + t.noTrade + ' never reached the entry, so they count for nothing.' : '') +
(t.removed ? ' ' + t.removed + ' taken off the list by the desk, still counted here.' : '') +
' Past results never promise future ones.</p>';
},
tape: function (c) {
var items = signals(c).filter(function (s) { return decided(s); }).slice(0, 12).map(function (s) {
var o = outcome(s), res = resultOf(s);
return '<span class="tick"><span class="s">' + esc(market(s.instrument)) + '</span><span class="p">' +
(s.side === 'short' ? 'SELL' : 'BUY') + '</span><span class="' + (res === 'won' ? 'up' : res === 'lost' ? 'dn' : 'p') + '">' +
esc(o.label) + (s.addedLater ? ' · Historical' : '') + '</span><span class="p">' + esc(move(s)) + '</span></span>';
});
if (!items.length) return '';
while (items.length < 8) items = items.concat(items);
var run = items.join('');
return '<div class="ticker-track">' + run + run + '</div>';
},
closed: function (c, cat, n) {
return FL.rec.cards(c, cat, n, false, true);
},
cards: function (c, cat, n, member, closedOnly) {
var list = signals(c).filter(function (s) { return inCat(s, cat) && s.outcome !== 'expired' && (!closedOnly || decided(s)); }).slice(0, n || 6);
if (!list.length) {
return '<p class="rec-empty">No signal from the desk' + (cat ? ' in this market' : '') + ' yet. Each one shows here with its entry, stop, targets and result once it closes. Turn on signal alerts in the app to hear the moment one posts.</p>';
}
return list.map(function (s) {
var o = outcome(s);
var time = '<time datetime="' + esc(s.postedAt) + '">' + esc(when(s.postedAt)) + '</time>';
var open = num(s.entry) !== null && num(s.stop) !== null && (s.outcome !== 'active' || member || s.free);
if (!open) {
return '<article class="sig-card is-locked" data-cat="' + esc(s.category) + '"><header><b>' + esc(market(s.instrument)) + '</b>' + time + '</header>' +
'<div class="lock">' + LOCK + 'Live now. Members see the entry, stop and targets in the app, sized to their account. Everyone sees them here once it closes.</div>' +
'<footer><span class="oc is-live">' + esc(o.label) + '</span><span class="mv">' + esc(moveOf(s.bestMove)) + '</span></footer></article>';
}
var side = s.side === 'short' ? 'SELL' : 'BUY';
var dp = dpOf(s);
var head = '<header><b>' + esc(market(s.instrument)) + '</b><span class="side ' + (s.side === 'short' ? 'is-sell' : 'is-buy') + '">' + side + '</span>' + time + '</header>';
var tps = (s.targets || []).map(function (t, i) {
return '<div class="' + (t.hitAt ? 'hit' : '') + '"><dt>TP' + (i + 1) + '</dt><dd>' + esc(level(t.price, dp)) + (t.hitAt ? ' <i aria-label="reached">✓</i>' : '') + '</dd></div>';
}).join('');
var live = s.outcome === 'active';
var timeline = live ? '' : (s.targets || []).map(function (t, i) {
return t.hitAt ? 'TP' + (i + 1) + ' · ' + esc(when(t.hitAt)) : '';
}).filter(Boolean).concat(s.outcomeAt ? ['Closed · ' + esc(when(s.outcomeAt))] : []).join('<br>');
return '<article class="sig-card" data-cat="' + esc(s.category) + '">' + head +
'<dl class="lv"><div><dt>Entry</dt><dd>' + esc(level(s.entry, dp)) + '</dd></div><div class="stop' + (s.outcome === 'invalidated' ? ' hit' : '') + '"><dt>Stop</dt><dd>' + esc(level(s.stop, dp)) + '</dd></div>' + tps + '</dl>' +
(timeline ? '<div class="sig-times">' + timeline + '</div>' : '') +
(s.addedLater ? '<div class="sig-times">Historical' + (s.addedAt ? ' · added ' + esc(day(s.addedAt)) : '') + '</div>' : '') +
'<footer><span class="oc ' + o.tone + '">' + esc(o.label) + (s.free && live ? ' · Free' : '') + (s.edited ? ' · Edited' : '') +
'</span><span class="mv">' + esc(live ? moveOf(s.bestMove) : move(s)) + '</span></footer></article>';
}).join('');
},
telegram: function (c) {
var on = !!(c && c.live && c.live.telegram);
return on
? '<span class="dot is-on"></span>Open to members. The app gives you a one-time link.'
: '<span class="dot"></span>Not open yet. Every signal reaches the app with a notification meanwhile.';
},
since: function (c) { var g = recordOf(c, ''); return g.since ? 'since ' + day(g.since) : ''; },
replay: function (c) {
var list = signals(c).filter(function (s) {
return decided(s) && num(s.entry) !== null && num(s.stop) !== null && s.outcomeAt;
}).slice(0, 12).map(function (s) {
return {
id: s.id, instrument: s.instrument, name: market(s.instrument), category: s.category, side: s.side, dp: dpOf(s),
entry: s.entry, stop: s.stop, exit: exitOf(s), outcome: s.outcome, r: num(s.outcomeR),
targets: (s.targets || []).map(function (t) { return { price: t.price, at: t.hitAt || null }; }),
from: s.filledAt || s.postedAt, to: s.outcomeAt, when: when(s.postedAt) + (s.addedLater ? ' · Historical' : ''), move: move(s),
};
});
return JSON.stringify(list).replace(/</g, '\\u003c');
},
levels: function (c) {
var out = {};
signals(c).forEach(function (s) {
if (!decided(s) || out[s.category] || num(s.entry) === null || num(s.stop) === null) return;
out[s.category] = {
instrument: s.instrument, name: market(s.instrument), side: s.side, entry: s.entry, stop: s.stop,
targets: (s.targets || []).map(function (t) { return t.price; }), postedAt: s.postedAt, when: when(s.postedAt),
};
});
return JSON.stringify(out).replace(/</g, '\\u003c');
},
guarantee: function (c) {
var g = c && c.guarantee;
if (!g || !g.enabled || !Array.isArray(g.terms) || !g.terms.length) return '';
return '<ol class="gt-terms">' + g.terms.map(function (t) {
return '<li>' + esc(String(t).split('{days}').join(String(g.days))) + '</li>';
}).join('') + '</ol>';
},
};
if (typeof document === 'undefined') return;
if (document.documentElement.hasAttribute('data-framed')) return;
var html = document.documentElement;
function meta(name) { var m = document.querySelector('meta[name="' + name + '"]'); return m ? m.content : ''; }
var API = meta('fl-api');
var FKEY = meta('fl-key');
var STORES = { ios: meta('fl-ios'), android: meta('fl-android') };
var LOGO = '<svg class="mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect class="mark-bg" width="32" height="32" rx="9.6"/><path class="mark-fg" d="M9.55 14.6v11.4M16 10.4v14.9M22.45 6.2v18.1" stroke-width="1.5" stroke-linecap="round"/><rect class="mark-fg" x="7.6" y="17.3" width="3.9" height="7.6" rx="1.95"/><rect class="mark-fg" x="14.05" y="13.4" width="3.9" height="10.9" rx="1.95"/><rect class="mark-fg" x="20.5" y="9" width="3.9" height="13" rx="1.95"/></svg>';
var ua = navigator.userAgent || '';
var isAndroid = /Android/i.test(ua);
var isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
FL.device = isAndroid ? 'android' : isIOS ? 'ios' : 'desktop';
FL.storeUrl = isAndroid ? STORES.android : isIOS ? STORES.ios : '';
html.setAttribute('data-device', FL.device);
function routeStores() {
if (!FL.storeUrl) return;
document.querySelectorAll('a[data-get-app], a[href="/download/"], a[href="/get/"]').forEach(function (a) {
if (a.closest('.store-badges') || a.hasAttribute('data-keep')) return;
a.href = FL.storeUrl;
a.rel = 'noopener';
});
document.querySelectorAll('.store-badges').forEach(function (box) {
var mine = box.querySelector(isAndroid ? 'a[href*="play.google.com"]' : 'a[href*="apps.apple.com"]');
if (!mine) return;
box.insertBefore(mine, box.firstChild);
mine.classList.add('is-mine');
box.classList.add('has-mine');
});
}
function getBar() {
if (!FL.storeUrl || document.querySelector('[data-no-getbar]')) return;
var safari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|Line\/|Telegram|Snapchat/.test(ua);
if (safari) return;
try { if (sessionStorage.getItem('fl-getbar') === 'off') return; } catch (e) { }
var bar = document.createElement('div');
bar.className = 'get-bar';
bar.innerHTML = '<a class="gb-link" href="' + esc(FL.storeUrl) + '" rel="noopener">' + LOGO +
'<span class="gb-t"><b>FundedLot: Prop Firm Signals</b><small>Free on ' + (isAndroid ? 'Google Play' : 'the App Store') + '</small></span>' +
'<span class="gb-btn">Get</span></a><button class="gb-x" type="button" aria-label="Hide">×</button>';
document.body.appendChild(bar);
bar.querySelector('.gb-x').addEventListener('click', function () {
bar.remove();
try { sessionStorage.setItem('fl-getbar', 'off'); } catch (e) { }
});
var shown = false;
function onScroll() {
var want = window.scrollY > 420;
if (want !== shown) { shown = want; bar.classList.toggle('is-in', want); }
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();
}
var IDP = 'https://identitytoolkit.googleapis.com/v1/accounts:';
var STS = 'https://securetoken.googleapis.com/v1/token?key=';
var STORE_KEY = 'fl-auth';
var MSG = {
EMAIL_NOT_FOUND: 'That email and password do not match an account.',
INVALID_PASSWORD: 'That email and password do not match an account.',
INVALID_LOGIN_CREDENTIALS: 'That email and password do not match an account.',
EMAIL_EXISTS: 'An account with this email exists. Sign in instead.',
WEAK_PASSWORD: 'Use a password of at least 6 characters.',
INVALID_EMAIL: 'Check the email address.',
MISSING_PASSWORD: 'Enter your password.',
MISSING_EMAIL: 'Enter your email.',
TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes, then try again.',
USER_DISABLED: 'This account is switched off. Write to support@fundedlot.com.',
OPERATION_NOT_ALLOWED: 'Email sign-in is closed right now. Try again later.',
};
function readSession() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; } }
var session = readSession();
var listeners = [];
function emit() {
var u = FL.auth.user();
html.setAttribute('data-auth', u ? 'in' : 'out');
listeners.forEach(function (fn) { try { fn(u); } catch (e) { } });
}
function keep(s) {
session = s;
try { if (s) localStorage.setItem(STORE_KEY, JSON.stringify(s)); else localStorage.removeItem(STORE_KEY); } catch (e) { }
emit();
}
function idp(method, body, msg) {
return fetch(IDP + method + '?key=' + encodeURIComponent(FKEY), {
method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}).then(function (r) {
return r.json().catch(function () { return {}; }).then(function (j) {
if (r.ok) return j;
var code = String((j && j.error && j.error.message) || '').split(' ')[0];
var e = new Error((msg && msg[code]) || MSG[code] || 'Something went wrong. Try again.');
e.code = code;
throw e;
});
}, function () { throw new Error('No connection. Check your internet and try again.'); });
}
function fromIdp(j) {
return { uid: j.localId, email: j.email || '', idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (parseInt(j.expiresIn, 10) || 3600) * 1000 };
}
FL.auth = {
user: function () { return session ? { uid: session.uid, email: session.email } : null; },
signIn: function (email, password) {
return idp('signInWithPassword', { email: email, password: password, returnSecureToken: true }).then(function (j) { keep(fromIdp(j)); return FL.auth.user(); });
},
signUp: function (email, password) {
return idp('signUp', { email: email, password: password, returnSecureToken: true }).then(function (j) { keep(fromIdp(j)); return FL.auth.user(); });
},
reset: function (email) { return idp('sendOobCode', { requestType: 'PASSWORD_RESET', email: email }); },
signOut: function () { keep(null); },
token: function () {
if (!session) return Promise.reject(new Error('Sign in first.'));
if (session.exp - Date.now() > 120000) return Promise.resolve(session.idToken);
return fetch(STS + encodeURIComponent(FKEY), {
method: 'POST',
headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken),
}).then(function (r) {
return r.json().catch(function () { return {}; }).then(function (j) {
if (!r.ok) { keep(null); throw new Error('Your session ended. Sign in again.'); }
keep({ uid: j.user_id, email: session.email, idToken: j.id_token, refreshToken: j.refresh_token, exp: Date.now() + (parseInt(j.expires_in, 10) || 3600) * 1000 });
return session.idToken;
});
});
},
onChange: function (fn) { listeners.push(fn); },
};
window.addEventListener('storage', function (e) { if (e.key === STORE_KEY) { session = readSession(); emit(); } });
var GID = meta('fl-gid');
var AID = meta('fl-apple');
var IDP_KEY = 'fl-idp-site';
var IDP_TTL = 600000;
var IDP_BACK = '/account/';
var APPLE_JS = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';
function hexOf(a) { var t = ''; for (var i = 0; i < a.length; i++) t += ('0' + a[i].toString(16)).slice(-2); return t; }
function rnd() { var a = new Uint8Array(16); crypto.getRandomValues(a); return hexOf(a); }
function sha256(t) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)).then(function (b) { return hexOf(new Uint8Array(b)); }); }
function claimsOf(jwt) {
try {
var p = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
while (p.length % 4) p += '=';
var bin = atob(p), bytes = new Uint8Array(bin.length);
for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
var c = JSON.parse(new TextDecoder().decode(bytes));
return c && typeof c === 'object' ? c : null;
} catch (e) { return null; }
}
function siteNext(n) {
return typeof n === 'string' && n.length < 300 && /^\/[A-Za-z0-9._~\-\/]*(\?[A-Za-z0-9._~\-=&%]*)?$/.test(n) && n.indexOf('//') < 0 && n.indexOf('/..') < 0 ? n : null;
}
function idpMsg(name) {
var again = name + ' sign-in did not finish. Try again.';
return {
OPERATION_NOT_ALLOWED: name + ' sign-in is switched off right now. Use your email and password.',
INVALID_IDP_RESPONSE: again, MISSING_OR_INVALID_NONCE: again, INVALID_CREDENTIAL_OR_PROVIDER_ID: again,
FEDERATED_USER_ID_ALREADY_LINKED: 'That account is already tied to another FundedLot account. Write to support@fundedlot.com.',
EMAIL_EXISTS: 'An account with this email exists. Sign in with your email and password.',
};
}
function withIdp(providerId, name, idToken, rawNonce) {
var post = 'id_token=' + encodeURIComponent(idToken) + '&providerId=' + providerId + (rawNonce ? '&nonce=' + encodeURIComponent(rawNonce) : '');
return idp('signInWithIdp', { postBody: post, requestUri: location.origin, returnSecureToken: true, returnIdpCredential: true }, idpMsg(name)).then(function (j) {
if (!j.idToken || !j.refreshToken || !j.localId) {
var e = new Error('An account with this email exists. Sign in the way you first did, with your email and password or the other button.');
e.code = 'NEED_CONFIRMATION';
throw e;
}
keep(fromIdp(j));
return FL.auth.user();
});
}
FL.auth.providers = function () { return [GID && 'google', AID && 'apple'].filter(Boolean); };
FL.auth.google = function (next) {
var p = { provider: 'google', state: rnd(), nonce: rnd(), next: siteNext(next), at: Date.now() };
try { sessionStorage.setItem(IDP_KEY, JSON.stringify(p)); } catch (e) {
return Promise.reject(new Error('This browser is blocking the storage Google sign-in needs. Use your email and password, or allow site data for this page.'));
}
var q = [['client_id', GID], ['redirect_uri', location.origin + IDP_BACK], ['response_type', 'id_token'], ['scope', 'openid email profile'],
['state', p.state], ['nonce', p.nonce], ['prompt', 'select_account']];
location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q.map(function (kv) { return kv[0] + '=' + encodeURIComponent(kv[1]); }).join('&'));
return new Promise(function () { });
};
function googleReturn() {
if (location.pathname !== IDP_BACK || !GID) return;
var q = new URLSearchParams(location.hash.replace(/^#/, ''));
var tok = q.get('id_token'), err = q.get('error');
if (!tok && !err) return;
var p = null;
try { p = JSON.parse(sessionStorage.getItem(IDP_KEY) || 'null'); sessionStorage.removeItem(IDP_KEY); } catch (e) { p = null; }
history.replaceState(null, '', location.pathname + location.search);
var next = p ? siteNext(p.next) : null;
var fail = function (m) { FL.openSignIn({ next: next, error: m }); };
var bad = 'That Google sign-in did not finish. Try again.';
if (!p || p.provider !== 'google' || !p.state || q.get('state') !== p.state || !(Date.now() - p.at < IDP_TTL)) return fail(bad);
if (err) { if (err !== 'access_denied') fail(bad); return; }
var c = claimsOf(tok);
if (!c || c.nonce !== p.nonce || c.aud !== GID) return fail(bad);
withIdp('google.com', 'Google', tok).then(function () {
location.replace(next && next !== IDP_BACK ? next : '/app/');
}, function (e) { fail(e.message); });
}
var appleP = null, appleN = null;
function appleNonce(api) { var raw = rnd(); return sha256(raw).then(function (h) { appleN = { api: api, raw: raw, hashed: h }; return appleN; }); }
function appleLoad() {
if (!appleP) {
appleP = new Promise(function (ok, no) {
if (window.AppleID) return ok(window.AppleID);
var el = document.createElement('script');
el.src = APPLE_JS; el.async = true;
el.onload = function () { if (window.AppleID) ok(window.AppleID); else no(new Error('Apple script did not start')); };
el.onerror = function () { no(new Error('Apple script did not load')); };
document.head.appendChild(el);
}).then(appleNonce);
appleP.catch(function () { appleP = null; });
}
return appleP;
}
var APPLE_CANCEL = { popup_closed_by_user: 1, user_cancelled_authorize: 1, user_trigger_new_signin_flow: 1 };
FL.auth.apple = function () {
if (!AID) return Promise.reject(new Error('Apple sign-in is not available on the web yet. Use Google or your email and password.'));
if (!appleN) {
return appleLoad().then(function () { return FL.auth.apple(); }, function () { throw new Error('Apple sign-in could not load. Check your connection, then try again.'); });
}
var n = appleN, state = rnd(), asked;
try {
n.api.auth.init({ clientId: AID, scope: 'name email', redirectURI: location.origin + IDP_BACK, state: state, nonce: n.hashed, usePopup: true });
asked = n.api.auth.signIn();
} catch (e) { asked = Promise.reject(e); }
appleNonce(n.api);
return asked.then(function (r) {
var a = (r && r.authorization) || {};
var c = claimsOf(a.id_token);
if (!a.id_token || a.state !== state || !c || c.nonce !== n.hashed) throw new Error('Apple sign-in did not finish. Try again.');
return withIdp('apple.com', 'Apple', a.id_token, n.raw);
}, function (e) {
var code = String((e && e.error) || '');
if (APPLE_CANCEL[code]) return null;
if (code === 'popup_blocked_by_browser') throw new Error('Your browser blocked Apple\u2019s window. Allow pop-ups for this page, then press Continue with Apple again.');
throw new Error(e && e.message && !e.error ? e.message : 'Apple sign-in did not finish. Try again.');
});
};
FL.api = function (path, opts) {
opts = opts || {};
function go(token) {
var h = {};
if (opts.body !== undefined) h['Content-Type'] = 'application/json';
if (token) h.Authorization = 'Bearer ' + token;
return fetch(API + path, { method: opts.method || 'GET', headers: h, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) })
.then(function (r) {
return r.json().catch(function () { return {}; }).then(function (j) {
if (r.ok) return j;
var e = new Error(j.error || 'Something went wrong. Try again.');
e.status = r.status;
e.code = j.code;
throw e;
});
}, function () { throw new Error('No connection to FundedLot. Try again in a moment.'); });
}
return opts.auth ? FL.auth.token().then(go) : go(null);
};
FL.catalog = function () {
if (!FL._catalog || Date.now() - FL._catalogAt >= 60000) {
FL._catalogAt = Date.now();
FL._catalog = FL.api('/api/web/mentor/catalog').catch(function () { return null; });
}
return FL._catalog;
};
function refreshRecord() {
var slots = document.querySelectorAll('[data-rec]');
if (!slots.length) return;
var request = FL.catalog();
request.then(function (c) {
if (!c || FL._catalog !== request) return;
slots.forEach(function (el) {
var fn = FL.rec[el.getAttribute('data-rec')];
if (!fn) return;
var out = fn(c, el.getAttribute('data-cat') || '', parseInt(el.getAttribute('data-n') || '6', 10));
if (el._lastRecord === out) return;
el._lastRecord = out;
if (el.tagName === 'SCRIPT') {
if (el.textContent === out) return;
el.textContent = out;
if (el.hasAttribute('data-rec') && el.getAttribute('data-rec') === 'replay') replay(el.parentNode);
} else el.innerHTML = out;
if (el.hasAttribute('data-hide-empty')) el.hidden = !out;
});
document.dispatchEvent(new CustomEvent('fl:catalog', { detail: c }));
});
}
var dlg = null;
var mode = 'in';
function setMode(m) {
mode = m;
if (!dlg) return;
dlg.querySelector('#auth-title').textContent = m === 'up' ? 'Create your FundedLot account' : m === 'reset' ? 'Reset your password' : 'Sign in to FundedLot';
dlg.querySelectorAll('.auth-tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === m); b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
dlg.querySelector('.auth-tabs').hidden = m === 'reset';
dlg.querySelectorAll('.auth-idp, .auth-or').forEach(function (el) { el.hidden = m === 'reset'; });
dlg.querySelector('.pw').hidden = m === 'reset';
var pw = dlg.querySelector('input[name="password"]');
pw.required = m !== 'reset';
pw.autocomplete = m === 'up' ? 'new-password' : 'current-password';
dlg.querySelector('.auth-go').textContent = m === 'up' ? 'Create account' : m === 'reset' ? 'Send the reset link' : 'Sign in';
dlg.querySelector('.auth-forgot').textContent = m === 'reset' ? 'Back to sign in' : 'Forgot password?';
dlg.querySelector('.auth-hint').hidden = m !== 'up';
say('', false);
}
function say(text, good) {
var p = dlg.querySelector('.auth-err');
p.textContent = text;
p.hidden = !text;
p.classList.toggle('is-good', !!good);
if (text && dlg.open && p.scrollIntoView) p.scrollIntoView({ block: 'nearest' });
}
var G_MARK = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
var A_MARK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.05 12.54c-.03-2.89 2.36-4.27 2.47-4.34-1.34-1.96-3.43-2.23-4.18-2.26-1.78-.18-3.47 1.05-4.37 1.05-.9 0-2.29-1.02-3.77-1-1.94.03-3.72 1.13-4.72 2.86-2.01 3.49-.51 8.66 1.45 11.49.96 1.39 2.1 2.95 3.6 2.89 1.44-.06 1.99-.93 3.73-.93s2.23.93 3.76.9c1.55-.03 2.53-1.41 3.48-2.8 1.1-1.61 1.55-3.17 1.57-3.25-.03-.02-3-1.15-3.02-4.61zM14.16 4.06c.8-.96 1.33-2.3 1.19-3.64-1.15.05-2.53.76-3.35 1.72-.74.85-1.38 2.21-1.21 3.52 1.28.1 2.58-.65 3.37-1.6z"/></svg>';
function idpButtons() {
var list = FL.auth.providers();
if (!list.length) return '';
return '<div class="auth-idp">' + list.map(function (p) {
return '<button type="button" class="auth-idp-btn is-' + p + '" data-idp="' + p + '">' + (p === 'google' ? G_MARK : A_MARK) +
'<span>Continue with ' + (p === 'google' ? 'Google' : 'Apple') + '</span></button>';
}).join('') + '</div><div class="auth-or" role="separator">or</div>';
}
function signedIn() {
var next = dlg._next;
dlg.close();
location.href = next || '/app/';
}
var SHOT = '/assets/desk/terminal-';
function shotSet(ext) { return [768, 1280, 1920].map(function (w) { return SHOT + w + '.' + ext + ' ' + w + 'w'; }).join(', '); }
function stageHtml() {
var sizes = '(min-width: 900px) 620px, 92vw';
return '<div class="auth-stage" aria-hidden="true">' +
'<p class="auth-head"><span class="auth-l1">Trade the challenge</span> <span class="auth-hl"><span class="nx-ink"><canvas data-ht="press" data-ht-cell="0.06em" data-ht-zoom=".3" data-ht-ink=".25,.78"></canvas><span class="nx-ink-t">before you pay for it.</span></span></span></p>' +
'<p class="auth-lead">Real firm rules, live market prices and virtual funds, on the same account in your browser and the app.</p>' +
'<p class="auth-cap">Pictured: the web terminal on a test account, with example prices.</p>' +
'<div class="auth-scene"><canvas class="auth-plate" data-ht="dusk" data-ht-paper="none" data-ht-cell="7" data-ht-zoom=".8" data-ht-ink=".2,.8" data-ht-fade="0,1.5"></canvas>' +
'<div class="auth-shot"><div class="auth-chrome"><i></i><i></i><i></i><span>fundedlot.com/app/trade</span></div>' +
'<picture><source type="image/avif" srcset="' + shotSet('avif') + '" sizes="' + sizes + '"><source type="image/webp" srcset="' + shotSet('webp') + '" sizes="' + sizes + '">' +
'<img src="' + SHOT + '1280.webp" width="3840" height="2400" alt="" decoding="async"></picture></div></div>' +
'</div>';
}
var htAsked = false;
function plates(on) {
var cs = dlg.querySelectorAll('canvas[data-ht]');
if (window.FLHalftone) { [].forEach.call(cs, function (c) { if (on) window.FLHalftone.add(c); else window.FLHalftone.drop(c); }); return; }
var src = meta('fl-ht');
if (!on || htAsked || !src) return;
htAsked = true;
var s = document.createElement('script');
s.src = src;
s.async = true;
document.head.appendChild(s);
}
function buildDialog() {
dlg = document.createElement('dialog');
dlg.className = 'auth-dialog';
dlg.setAttribute('aria-labelledby', 'auth-title');
dlg.innerHTML =
'<button class="auth-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
'<div class="auth-pane">' +
'<div class="auth-mark">' + LOGO + '</div>' +
'<h2 id="auth-title">Sign in to FundedLot</h2>' +
'<p class="auth-sub">One account for the website and the app. Your plan, your signals and your membership follow you.</p>' +
idpButtons() +
'<div class="auth-tabs" role="group" aria-label="Sign in or create an account"><button type="button" data-mode="in" class="on" aria-pressed="true">Sign in</button><button type="button" data-mode="up" aria-pressed="false">Create account</button></div>' +
'<form class="auth-form" novalidate>' +
'<label>Email<input type="email" name="email" autocomplete="email" inputmode="email" required></label>' +
'<label class="pw">Password<input type="password" name="password" autocomplete="current-password" minlength="6" required></label>' +
'<p class="auth-hint" hidden>At least 6 characters. Use the same email in the app to see your plan there.</p>' +
'<p class="auth-err" role="alert" hidden></p>' +
'<button class="btn btn-volt auth-go" type="submit">Sign in</button>' +
'<button class="auth-forgot" type="button">Forgot password?</button>' +
'</form>' +
'<p class="auth-fine">By continuing you agree to the <a href="/terms/">terms</a> and the <a href="/privacy/">privacy policy</a>.</p>' +
'</div>' +
stageHtml();
document.body.appendChild(dlg);
dlg.querySelector('.auth-x').addEventListener('click', function () { dlg.close(); });
dlg.addEventListener('close', function () { plates(false); });
dlg.addEventListener('click', function (e) {
if (e.target !== dlg) return;
var r = dlg.getBoundingClientRect();
if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
});
dlg.querySelectorAll('.auth-tabs button').forEach(function (b) {
b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
});
dlg.querySelector('.auth-forgot').addEventListener('click', function () { setMode(mode === 'reset' ? 'in' : 'reset'); });
dlg.querySelectorAll('[data-idp]').forEach(function (b) {
b.addEventListener('click', function () {
var which = b.getAttribute('data-idp');
var all = dlg.querySelectorAll('[data-idp], .auth-go');
var label = b.querySelector('span'), was = label.textContent;
var done = function () { all.forEach(function (x) { x.disabled = false; }); label.textContent = was; };
all.forEach(function (x) { x.disabled = true; });
label.textContent = 'One moment\u2026';
say('', false);
var job = which === 'google' ? FL.auth.google(dlg._next || (/^\/account\/?$/.test(location.pathname) ? null : location.pathname + location.search)) : FL.auth.apple();
job.then(function (u) { done(); if (u) signedIn(); }, function (err) { done(); say(err.message); });
});
});
var form = dlg.querySelector('form');
form.addEventListener('submit', function (e) {
e.preventDefault();
var email = form.email.value.trim();
var pw = form.password.value;
if (!email) return say(MSG.MISSING_EMAIL);
if (mode !== 'reset' && pw.length < 6) return say(mode === 'up' ? MSG.WEAK_PASSWORD : MSG.MISSING_PASSWORD);
var go = form.querySelector('.auth-go');
go.disabled = true;
var job = mode === 'reset' ? FL.auth.reset(email) : mode === 'up' ? FL.auth.signUp(email, pw) : FL.auth.signIn(email, pw);
job.then(function () {
go.disabled = false;
if (mode === 'reset') {
say('Check ' + email + ' for a link to set a new password.', true);
return;
}
signedIn();
}, function (err) {
go.disabled = false;
say(err.message);
});
});
}
FL.openSignIn = function (opts) {
opts = opts || {};
var probe = document.createElement('dialog');
if (typeof probe.showModal !== 'function') { location.href = '/account/'; return; }
if (!dlg) buildDialog();
dlg._next = opts.next || null;
setMode(opts.mode || 'in');
if (AID) appleLoad();
dlg.scrollTop = 0;
dlg.showModal();
plates(true);
var input = dlg.querySelector('input[name="email"]');
var side = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
setTimeout(function () {
if (side) input.focus();
if (opts.error) say(opts.error);
}, 30);
};
function accountButtons(u) {
document.querySelectorAll('[data-signin] .lbl').forEach(function (label) {
label.textContent = u ? 'Dashboard' : 'Sign in';
label.parentElement.setAttribute('aria-label', u ? 'Dashboard' + (u.email ? ', signed in as ' + u.email : '') : 'Sign in');
});
document.querySelectorAll('.nav-user').forEach(function (a) {
a.setAttribute('href', u ? '/app/' : '/account/');
var av = a.querySelector('.av');
if (av) av.textContent = u ? ((u.email || '').trim().charAt(0).toUpperCase() || '•') : '';
});
document.querySelectorAll('[data-auth-in]').forEach(function (el) { el.hidden = !u; });
document.querySelectorAll('[data-auth-out]').forEach(function (el) { el.hidden = !!u; });
html.setAttribute('data-auth', u ? 'in' : 'out');
}
function lazyPosters() {
var vids = document.querySelectorAll('video[data-poster]');
if (!vids.length) return;
var set = function (v) { v.poster = v.getAttribute('data-poster'); v.removeAttribute('data-poster'); };
if (!('IntersectionObserver' in window)) { vids.forEach(set); return; }
var io = new IntersectionObserver(function (es) {
es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); set(e.target); } });
}, { rootMargin: '600px 0px' });
vids.forEach(function (v) { io.observe(v); });
}
function glow() {
if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
document.querySelectorAll('[data-glow]').forEach(function (el) {
var raf = 0, x = 0, y = 0;
el.addEventListener('pointermove', function (e) {
var r = el.getBoundingClientRect();
x = e.clientX - r.left; y = e.clientY - r.top;
if (!raf) raf = requestAnimationFrame(function () { raf = 0; el.style.setProperty('--mx', x + 'px'); el.style.setProperty('--my', y + 'px'); });
});
});
}
var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function seeded(str) {
var h = 2166136261;
for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
return function () { h += 0x6D2B79F5; var t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function unitValue(sig) {
if (sig.category === 'forex') return /USD$/.test(sig.instrument) ? 100000 : 100000 / sig.entry;
if (sig.category === 'metals') return /XAG/.test(sig.instrument) ? 5000 : 100;
return 1;
}
function money(n) { return (n < 0 ? '−' : '+') + '$' + Math.round(Math.abs(n)).toLocaleString('en-US'); }
function buildPath(sig) {
var dir = sig.side === 'short' ? -1 : 1;
var t0 = Date.parse(sig.from), t1 = Date.parse(sig.to);
if (!(t1 > t0)) t1 = t0 + 3600e3;
var risk = Math.abs(sig.entry - sig.stop);
var exit = sig.exit != null ? sig.exit : sig.outcome === 'invalidated' ? sig.stop : sig.entry;
var way = [{ t: t0, p: sig.entry, kind: 'fill' }];
sig.targets.forEach(function (tg, i) { if (tg.at) way.push({ t: Math.max(t0, Math.min(t1, Date.parse(tg.at))), p: tg.price, kind: 'tp', i: i }); });
way.sort(function (a, b) { return a.t - b.t; });
way.push({ t: t1, p: exit, kind: 'close' });
var rnd = seeded(sig.id || sig.instrument);
var pts = [], stopNow = sig.stop, hits = 0;
for (var w = 0; w < way.length - 1; w++) {
var a = way[w], b = way[w + 1];
if (a.kind === 'tp') { hits += 1; stopNow = sig.entry; }
var nextTp = sig.targets[hits] ? sig.targets[hits].price : null;
var n = Math.max(6, Math.round(22 * (b.t - a.t) / (t1 - t0)));
for (var k = 0; k < n; k++) {
var u = k / n;
var p = a.p + (b.p - a.p) * u + (rnd() - .5) * risk * .7 * Math.sin(Math.PI * u) + Math.sin(u * 9 + w) * risk * .08 * Math.sin(Math.PI * u);
var lo = dir > 0 ? stopNow + risk * .06 : (nextTp != null ? nextTp + risk * .06 : -Infinity);
var hi = dir > 0 ? (nextTp != null ? nextTp - risk * .06 : Infinity) : stopNow - risk * .06;
if (k > 0) p = Math.min(hi, Math.max(lo, p));
pts.push({ t: a.t + (b.t - a.t) * u, p: p });
}
}
pts.push({ t: t1, p: exit });
return { pts: pts, way: way, t0: t0, t1: t1, exit: exit, dir: dir };
}
function replay(root) {
var dataEl = root.querySelector('script[type="application/json"]');
if (root.stopReplay) root.stopReplay();
root.replaceChildren(dataEl);
var list = [];
try { list = JSON.parse(dataEl.textContent || '[]'); } catch (e) { list = []; }
if (!list.length) {
var sec = root.closest('section');
(sec || root).hidden = true;
return;
}
(root.closest('section') || root).hidden = false;
var startTimer;
root.stopReplay = function () {
cancelAnimationFrame(raf);
clearTimeout(startTimer);
if (io) io.disconnect();
root.classList.remove('is-playing');
};
var idx = 0, size = 100000, prog = 0, playing = false, raf = 0, last = 0, model = null, fired = {};
var DUR = 9000;
root.insertAdjacentHTML('beforeend',
'<div class="rp-head"><div class="rp-title"><span class="rp-tag">Replay</span><b class="rp-name"></b><span class="side"></span><span class="rp-when"></span></div>' +
'<div class="rp-acct" role="group" aria-label="Account size">' + [10000, 50000, 100000, 200000].map(function (v) {
return '<button type="button" class="opt" data-v="' + v + '" aria-pressed="' + (v === size) + '">$' + (v / 1000) + 'K</button>';
}).join('') + '</div></div>' +
'<div class="rp-stage"><div class="rp-lines"></div><svg class="rp-svg" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path class="rp-area"/><path class="rp-path"/></svg><span class="rp-dot"></span><div class="rp-toasts" aria-live="polite"></div></div>' +
'<div class="rp-foot"><button type="button" class="rp-play" aria-label="Play">▶</button>' +
'<input type="range" class="rp-scrub" min="0" max="1000" value="0" aria-label="Replay position">' +
'<div class="rp-pnl"><span class="rp-on">If sized on $100K</span><b class="rp-money">+$0</b><small class="rp-lots"></small></div>' +
'<button type="button" class="rp-next">Next signal →</button></div>' +
'<p class="rp-note">Real entry, stop, targets, the times they were reached and the close, from the desk\'s record. The line between them is drawn, not tick data. The money is hypothetical: what a 0.5% risk position on that account size would have made or lost, not anyone\'s real result.</p>');
var $ = function (s) { return root.querySelector(s); };
var lines = $('.rp-lines'), path = $('.rp-path'), area = $('.rp-area'), dot = $('.rp-dot'), toasts = $('.rp-toasts');
var lo, hi, levelEls = {};
function priceText(p) { var d = list[idx].dp; return typeof d === 'number' ? Number(p).toFixed(d) : String(p); }
function y(p) { return (1 - (p - lo) / (hi - lo)) * 100; }
function x(t) { return 3 + (t - model.t0) / (model.t1 - model.t0) * 94; }
function lots() {
var sig = list[idx], dist = Math.abs(sig.entry - sig.stop) * unitValue(sig);
var l = Math.floor((size * 0.005 / dist + 1e-9) / 0.01) * 0.01;
return Math.max(0.01, l);
}
function level(key, price, label, cls) {
var el = document.createElement('div');
el.className = 'rp-level ' + cls;
el.innerHTML = '<span>' + label + ' <b>' + priceText(price) + '</b></span>';
el.style.top = y(price) + '%';
lines.appendChild(el);
levelEls[key] = el;
}
function load(i) {
idx = (i + list.length) % list.length;
var sig = list[idx];
model = buildPath(sig);
var prices = [sig.entry, sig.stop].concat(sig.targets.map(function (t) { return t.price; }), model.pts.map(function (q) { return q.p; }));
lo = Math.min.apply(null, prices); hi = Math.max.apply(null, prices);
var pad = (hi - lo) * .1; lo -= pad; hi += pad;
$('.rp-name').textContent = sig.name;
var side = $('.rp-head .side');
side.textContent = sig.side === 'short' ? 'SELL' : 'BUY';
side.className = 'side ' + (sig.side === 'short' ? 'is-sell' : 'is-buy');
$('.rp-when').textContent = sig.when;
lines.innerHTML = ''; levelEls = {}; toasts.innerHTML = '';
sig.targets.forEach(function (t, k) { level('tp' + k, t.price, 'TP' + (k + 1), 'is-tp'); });
level('entry', sig.entry, 'Entry', 'is-entry');
level('stop', sig.stop, 'Stop', 'is-stop');
root.setAttribute('data-cat', sig.category);
fired = {};
seek(0);
}
function stopAt(hits) {
var sig = list[idx];
return hits <= 0 ? sig.stop : sig.entry;
}
function seek(p) {
prog = Math.max(0, Math.min(1, p));
var sig = list[idx], tNow = model.t0 + (model.t1 - model.t0) * prog;
var vis = model.pts.filter(function (q) { return q.t <= tNow; });
if (!vis.length) vis = [model.pts[0]];
var last = vis[vis.length - 1];
var nxt = model.pts[vis.length];
var head = last;
if (nxt && nxt.t > last.t) { var u = (tNow - last.t) / (nxt.t - last.t); head = { t: tNow, p: last.p + (nxt.p - last.p) * u }; }
var d = vis.map(function (q, k) { return (k ? 'L' : 'M') + (x(q.t) * 10).toFixed(1) + ' ' + (y(q.p) * 4).toFixed(1); }).join(' ') + ' L' + (x(head.t) * 10).toFixed(1) + ' ' + (y(head.p) * 4).toFixed(1);
path.setAttribute('d', d);
area.setAttribute('d', d + ' L' + (x(head.t) * 10).toFixed(1) + ' 400 L' + (x(model.t0) * 10).toFixed(1) + ' 400 Z');
dot.style.left = x(head.t) + '%';
dot.style.top = y(head.p) + '%';
var hits = model.way.filter(function (w) { return w.kind === 'tp' && w.t <= tNow; }).length;
var done = prog >= 1;
var st = levelEls.stop;
st.style.top = y(stopAt(hits)) + '%';
st.querySelector('b').textContent = priceText(stopAt(hits));
st.classList.toggle('moved', hits > 0);
sig.targets.forEach(function (t, k) { levelEls['tp' + k].classList.toggle('hit', !!t.at && Date.parse(t.at) <= tNow); });
var price = done ? model.exit : head.p;
var pnl = (price - sig.entry) * model.dir * lots() * unitValue(sig);
var m = $('.rp-money');
m.textContent = money(pnl);
m.className = 'rp-money ' + (pnl > 0 ? 'is-win' : pnl < 0 ? 'is-loss' : '');
$('.rp-on').textContent = 'If sized on $' + (size / 1000) + 'K';
$('.rp-lots').textContent = (Math.round(lots() * 100) / 100) + (sig.category === 'crypto' ? ' coins' : ' lots');
$('.rp-scrub').value = Math.round(prog * 1000);
root.classList.toggle('is-done', done);
model.way.forEach(function (w, k) {
if (w.kind === 'fill' || w.t > tNow || fired[k]) return;
fired[k] = true;
if (!playing) return;
if (w.kind === 'tp') {
var gain = (w.p - sig.entry) * model.dir * lots() * unitValue(sig);
toast('TP' + (w.i + 1) + ' reached ✓ ' + money(gain) + (w.i === 0 && w.i < sig.targets.length - 1 ? ' · stop to entry' : ''), 'is-win');
burst();
} else if (w.kind === 'close') {
var r = sig.r;
var label = sig.outcome === 'hit' ? 'Every target reached' : sig.outcome === 'invalidated' ? (r === 0 ? 'Stopped at entry' : 'Stopped') : 'Closed by the desk';
toast(label + (r != null ? ' · ' + (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(Math.round(r * 100) / 100) + 'R' : '') + (sig.move ? ' · ' + sig.move : ''), r > 0 ? 'is-win' : r < 0 ? 'is-loss' : '');
}
});
}
function toast(text, tone) {
var t = document.createElement('div');
t.className = 'rp-toast ' + (tone || '');
t.textContent = text;
toasts.appendChild(t);
setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, 2600);
}
function burst() {
if (REDUCED) return;
var colors = ['#FFB800', '#FF4F7B', '#3A5BFF', '#FFE9C4', '#EF6F26'];
for (var i = 0; i < 14; i++) {
var s = document.createElement('i');
s.className = 'rp-spark';
s.style.left = dot.style.left; s.style.top = dot.style.top;
s.style.background = colors[i % colors.length];
var a = Math.random() * Math.PI * 2, r = 30 + Math.random() * 50;
s.style.setProperty('--dx', Math.cos(a) * r + 'px');
s.style.setProperty('--dy', Math.sin(a) * r + 'px');
$('.rp-stage').appendChild(s);
setTimeout(function (el) { return function () { el.remove(); }; }(s), 900);
}
}
function frame(ts) {
if (!playing) return;
if (!last) last = ts;
var p = prog + (ts - last) / DUR;
last = ts;
seek(p);
if (p >= 1) { pause(); return; }
raf = requestAnimationFrame(frame);
}
function play() {
if (prog >= 1) { fired = {}; toasts.innerHTML = ''; seek(0); }
playing = true; last = 0;
root.classList.add('is-playing');
$('.rp-play').textContent = '❚❚'; $('.rp-play').setAttribute('aria-label', 'Pause');
raf = requestAnimationFrame(frame);
}
function pause() {
playing = false; cancelAnimationFrame(raf);
root.classList.remove('is-playing');
$('.rp-play').textContent = prog >= 1 ? '↻' : '▶';
$('.rp-play').setAttribute('aria-label', prog >= 1 ? 'Replay' : 'Play');
}
$('.rp-play').addEventListener('click', function () { if (playing) pause(); else play(); });
$('.rp-next').addEventListener('click', function () { pause(); load(idx + 1); play(); });
$('.rp-scrub').addEventListener('input', function (e) {
pause();
var p = e.target.value / 1000;
if (p < prog) fired = {};
seek(p);
model.way.forEach(function (w, k) { if (w.t <= model.t0 + (model.t1 - model.t0) * p) fired[k] = true; });
});
root.querySelectorAll('.rp-acct .opt').forEach(function (b) {
b.addEventListener('click', function () {
size = parseInt(b.getAttribute('data-v'), 10);
root.querySelectorAll('.rp-acct .opt').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
seek(prog);
});
});
var first = 0;
for (var f = 0; f < list.length; f++) { if (list[f].targets.some(function (t) { return t.at; })) { first = f; break; } }
load(first);
if (REDUCED) { seek(1); pause(); return; }
if ('IntersectionObserver' in window) {
var io = new IntersectionObserver(function (es) {
es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); startTimer = setTimeout(play, 350); } });
}, { threshold: .45 });
io.observe(root);
}
}
function motion() {
if (REDUCED) return;
var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
if (fine) {
document.querySelectorAll('.bx, .sig-card, a.mk, .cards > .card, .join > li, .post-card').forEach(function (el) {
var raf2 = 0;
el.addEventListener('pointermove', function (e) {
el.style.transition = 'transform .35s cubic-bezier(.2,.8,.2,1)';
var r = el.getBoundingClientRect();
var px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5;
if (raf2) return;
raf2 = requestAnimationFrame(function () {
raf2 = 0;
el.style.transform = 'perspective(900px) rotateX(' + (-py * 7).toFixed(2) + 'deg) rotateY(' + (px * 9).toFixed(2) + 'deg) translateY(-4px)';
el.style.setProperty('--gx', ((px + .5) * 100).toFixed(1) + '%');
el.style.setProperty('--gy', ((py + .5) * 100).toFixed(1) + '%');
});
});
el.addEventListener('pointerleave', function () { el.style.transform = ''; });
el.classList.add('tilt');
});
document.querySelectorAll('.btn-lg').forEach(function (b) {
b.addEventListener('pointermove', function (e) {
var r = b.getBoundingClientRect();
b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * .12).toFixed(1) + 'px,' + ((e.clientY - r.top - r.height / 2) * .2).toFixed(1) + 'px)';
});
b.addEventListener('pointerleave', function () { b.style.transform = ''; });
});
}
var stickers = document.querySelectorAll('[data-par]');
if (stickers.length) {
var tick = false;
window.addEventListener('scroll', function () {
if (tick) return;
tick = true;
requestAnimationFrame(function () {
tick = false;
var sy = window.scrollY;
stickers.forEach(function (s) { s.style.setProperty('--py', (sy * parseFloat(s.getAttribute('data-par'))).toFixed(1) + 'px'); });
});
}, { passive: true });
}
}
FL.whop = null;
function whopShow(on, plans) {
document.querySelectorAll('[data-whop]').forEach(function (el) { el.hidden = !on; });
document.querySelectorAll('[data-whop-off]').forEach(function (el) { el.hidden = on; });
if (!on) return;
var keys = plans.map(function (p) { return p.key; });
document.querySelectorAll('[data-whop-plan]').forEach(function (b) { b.hidden = keys.indexOf(b.getAttribute('data-whop-plan')) < 0; });
plans.forEach(function (p) {
document.querySelectorAll('[data-whop-label="' + p.key + '"]').forEach(function (el) { el.textContent = p.label || ''; });
});
var labelled = plans.filter(function (p) { return p.label; }).length;
document.querySelectorAll('[data-whop-sep]').forEach(function (el) { el.hidden = labelled < 2; });
}
function whopSay(btn, text) {
var box = btn.closest('.whop-buy');
var p = box && box.querySelector('.whop-err');
if (!p) return;
p.innerHTML = text;
p.hidden = !text;
}
function whopStart(plan, btn) {
if (!FL.auth.user()) {
FL.openSignIn({ next: location.pathname + '?buy=' + encodeURIComponent(plan) + '#join' });
return;
}
var label = btn.textContent;
btn.disabled = true;
btn.textContent = 'Opening the secure checkout…';
whopSay(btn, '');
FL.api('/api/web/whop/checkout', { method: 'POST', auth: true, body: { plan: plan } }).then(function (r) {
location.href = r.url;
}, function (e) {
btn.disabled = false;
btn.textContent = label;
whopSay(btn, e.code === 'ALREADY_MEMBER'
? esc(e.message) + ' <a href="/download/" data-get-app>Get the app</a>'
: esc(e.message));
});
}
function whopInit() {
var params = new URLSearchParams(location.search);
if (params.get('paid') === 'whop') {
document.querySelectorAll('[data-whop-paid]').forEach(function (el) { el.hidden = false; });
}
if (!document.querySelector('[data-whop], [data-whop-off], [data-whop-plan]')) return;
document.addEventListener('click', function (e) {
var b = e.target.closest && e.target.closest('[data-whop-plan]');
if (!b) return;
e.preventDefault();
whopStart(b.getAttribute('data-whop-plan'), b);
});
FL.api('/api/web/whop/plans').then(function (p) {
var on = !!(p && p.enabled && p.plans && p.plans.length);
FL.whop = on ? p : null;
whopShow(on, on ? p.plans : []);
var buy = params.get('buy');
if (on && buy && FL.auth.user()) {
var b = document.querySelector('[data-whop-plan="' + buy + '"]');
if (b && !b.hidden) whopStart(buy, b);
}
}, function () { whopShow(false, []); });
}
function partnersInit() {
var box = document.querySelector('[data-partners]');
var list = box && box.querySelector('[data-partner-list]');
if (!list) return;
FL.api('/api/web/partners').then(function (p) {
var firms = (p && p.enabled && p.firms || []).filter(function (f) { return f && f.name && /^https:\/\//.test(f.url || ''); });
if (!firms.length) return;
list.innerHTML = firms.map(function (f) {
return '<li class="partner"><div class="p-top"><b>' + esc(f.name) + '</b><span class="ptag">Partner</span></div>' +
(f.blurb ? '<p class="p-blurb">' + esc(f.blurb) + '</p>' : '') +
(f.offer ? '<p class="p-offer">' + esc(f.offer) + '</p>' : '') +
(f.code ? '<p class="p-code">Code <code>' + esc(f.code) + '</code></p>' : '') +
'<a class="btn btn-volt p-go" href="' + esc(f.url) + '" rel="sponsored noopener" target="_blank">Open ' + esc(f.name) + '</a></li>';
}).join('');
firms.forEach(function (f) {
var b = document.querySelector('[data-firm="' + String(f.name).toLowerCase().replace(/["\\]/g, '') + '"] b');
if (b && !b.querySelector('.ptag')) b.insertAdjacentHTML('beforeend', ' <span class="ptag">Partner</span>');
});
box.hidden = false;
}, function () { });
}
function start() {
googleReturn();
routeStores();
getBar();
accountButtons(FL.auth.user());
FL.auth.onChange(accountButtons);
document.addEventListener('click', function (e) {
var a = e.target.closest && e.target.closest('[data-signin]');
if (!a || FL.auth.user()) return;
e.preventDefault();
FL.openSignIn({ next: a.getAttribute('data-next') || null });
});
if (document.querySelector('[data-rec]')) {
var refreshVisible = function () { if (!document.hidden) refreshRecord(); };
var beginRefresh = function () {
refreshVisible();
setInterval(refreshVisible, 60000);
document.addEventListener('visibilitychange', refreshVisible);
};
var refreshLater = function () {
if ('requestIdleCallback' in window) requestIdleCallback(beginRefresh, { timeout: 4000 });
else setTimeout(beginRefresh, 1500);
};
if (document.readyState === 'complete') refreshLater(); else window.addEventListener('load', refreshLater);
}
glow();
document.querySelectorAll('[data-replay]').forEach(replay);
motion();
lazyPosters();
whopInit();
partnersInit();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
})(typeof window !== 'undefined' ? window : this);
