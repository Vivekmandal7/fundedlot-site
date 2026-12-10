(function () {
'use strict';
if (typeof document === 'undefined') return;
var d = document, w = window;
var blob = d.getElementById('ch-data');
if (!blob) return;
var D;
try { D = JSON.parse(blob.textContent); } catch (e) { return; }
var REDUCED = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
if (!REDUCED) d.documentElement.classList.add('ch-anim');
function all(sel, root) { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); }
function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
function price(c) { return c % 100 ? '$' + (c / 100).toFixed(2) : '$' + fmt(c / 100); }
function prod(id) {
for (var i = 0; i < D.products.length; i++) if (D.products[i].id === id) return D.products[i];
return null;
}
function find(prog, size) {
for (var i = 0; i < D.products.length; i++) {
var p = D.products[i];
if (p.program === prog && p.size === size) return p;
}
return null;
}
function shows(el) {
var ok = true, id;
if (el.hasAttribute('data-ch-on')) ok = ok && D.selling;
if (el.hasAttribute('data-ch-off')) ok = ok && !D.selling;
if (el.hasAttribute('data-ch-trial')) ok = ok && !!D.trial.enabled;
id = el.getAttribute('data-ch-buy');
if (id) ok = ok && D.selling && !!(prod(id) || {}).active;
id = el.getAttribute('data-ch-na');
if (id) ok = ok && D.selling && !(prod(id) || {}).active;
return ok;
}
function paint() {
all('[data-ch-on],[data-ch-off],[data-ch-trial],[data-ch-buy],[data-ch-na]').forEach(function (el) { el.hidden = !shows(el); });
all('[data-ch-price]').forEach(function (el) {
var p = prod(el.getAttribute('data-ch-price'));
if (p) el.textContent = price(p.priceCents);
});
all('[data-ch-per]').forEach(function (el) {
var p = prod(el.getAttribute('data-ch-per'));
if (p) el.textContent = '$' + (p.priceCents / 100 / (p.size / 1000)).toFixed(2);
});
all('[data-ch-notice]').forEach(function (el) {
el.textContent = D.notice || '';
el.hidden = !D.notice;
});
var pr = D.passRate;
all('[data-ch-pass]').forEach(function (el) {
el.hidden = !pr;
if (!pr) return;
var a = el.querySelector('[data-ch-pass-pct]'), b = el.querySelector('[data-ch-pass-n]');
if (a) a.textContent = Math.round(pr.pct * 10) / 10 + '%';
if (b) b.textContent = fmt(pr.passed) + ' of ' + fmt(pr.ended);
});
}
function tween(el, from, to, pre) {
el.setAttribute('data-ch-v', to);
if (REDUCED || from === to || isNaN(from)) { el.textContent = pre + fmt(to); return; }
var t0 = 0;
function step(ts) {
if (!t0) t0 = ts;
var k = Math.min(1, (ts - t0) / 480);
el.textContent = pre + fmt(from + (to - from) * (1 - Math.pow(1 - k, 3)));
if (k < 1 && +el.getAttribute('data-ch-v') === to) requestAnimationFrame(step);
}
requestAnimationFrame(step);
}
function geometry(prog, p) {
var days = D.paths[prog], R = D.range;
var k = p.t / days[days.length - 1][3];
function top(y) { return 50 - y * 45 / R; }
function pt(x, y) { return Math.round(x * 6000) / 10 + ',' + Math.round(top(y) * 30) / 10; }
var eq = [pt(0, 0)], fl = [], y = 0;
for (var i = 0; i < days.length; i++) {
fl.push(pt(i / days.length, y - p.d), pt((i + 1) / days.length, y - p.d));
for (var j = 0; j < days[i].length; j++) eq.push(pt((i + (j + 1) / days[i].length) / days.length, days[i][j] * k));
y = days[i][days[i].length - 1] * k;
}
function r(n) { return Math.round(n * 10) / 10; }
return { eq: 'M' + eq.join('L'), floor: 'M' + fl.join('L'), target: r(top(p.t)), start: r(top(0)), max: r(top(-p.m)) };
}
function drawChart(chart, animate) {
var prog = chart.getAttribute('data-ch-prog'), size = +chart.getAttribute('data-ch-size');
var p = find(prog, size);
if (!p) return;
var g = geometry(prog, p);
var eq = chart.querySelector('.ch-eq'), fl = chart.querySelector('.ch-day');
if (eq) eq.setAttribute('d', g.eq);
if (fl) fl.setAttribute('d', g.floor);
[['is-target', g.target], ['is-start', g.start], ['is-max', g.max]].forEach(function (x) {
var el = chart.querySelector('.ch-lv.' + x[0]);
if (el) el.style.top = x[1] + '%';
});
var vals = { target: size + size * p.t / 100, start: size, daily: size * p.d / 100, floor: size - size * p.m / 100 };
all('[data-ch-l]', chart).forEach(function (el) {
var key = el.getAttribute('data-ch-l');
if (key === 'targetName') { el.textContent = p.t2 ? 'Phase 1 target' : 'target'; return; }
if (!(key in vals)) return;
var was = el.hasAttribute('data-ch-v') ? +el.getAttribute('data-ch-v') : vals[key];
tween(el, animate ? was : vals[key], vals[key], '$');
});
var plot = chart.querySelector('.ch-plot');
if (animate && plot && !REDUCED) {
plot.classList.remove('is-drawn');
void plot.offsetWidth;
plot.classList.add('is-drawn');
}
}
function watch(chart) {
var plot = chart.querySelector('.ch-plot');
if (!plot) return;
if (REDUCED || !('IntersectionObserver' in w)) { plot.classList.add('is-drawn'); return; }
var io = new IntersectionObserver(function (es) {
es.forEach(function (e) {
if (!e.isIntersecting) return;
plot.classList.add('is-drawn');
io.disconnect();
});
}, { threshold: 0.3 });
io.observe(plot);
setTimeout(function () { plot.classList.add('is-drawn'); }, 6000);
}
var pick = d.querySelector('[data-ch-pick]');
var cur = { prog: '2step', size: 10000 };
var last = {};
function toggle(a, on) {
a.setAttribute('role', 'button');
a.setAttribute('aria-pressed', on ? 'true' : 'false');
a.classList.toggle('is-on', on);
}
function rowKey(el) {
var row = el.closest('div'), dt = row && row.querySelector('dt');
var k = dt ? dt.textContent : '';
return k === 'Phase 1 target' ? 'Profit target' : k;
}
function roll(pane, animate) {
all('[data-ch-n]', pane).forEach(function (el) {
var key = rowKey(el), to = +el.getAttribute('data-ch-n');
var from = key in last ? last[key] : to;
last[key] = to;
if (animate) tween(el, from, to, '$');
});
}
function showPick(animate) {
var p = find(cur.prog, cur.size);
if (!p) return;
all('[data-ch-set-prog]', pick).forEach(function (a) { toggle(a, a.getAttribute('data-ch-set-prog') === cur.prog); });
all('[data-ch-set-size]', pick).forEach(function (a) { toggle(a, +a.getAttribute('data-ch-set-size') === cur.size); });
all('[data-ch-pane]', pick).forEach(function (el) {
var hit = el.getAttribute('data-ch-pane') === p.id;
el.hidden = !hit;
if (hit) roll(el, animate);
});
var chart = pick.querySelector('[data-ch-chart]');
if (chart) {
chart.setAttribute('data-ch-prog', cur.prog);
chart.setAttribute('data-ch-size', String(cur.size));
drawChart(chart, animate);
}
}
d.addEventListener('click', function (e) {
var t = e.target && e.target.closest ? e.target.closest('[data-ch-set-prog],[data-ch-set-size]') : null;
if (!t || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
var inPick = pick && pick.contains(t);
var chart = inPick ? null : t.closest('[data-ch-chart]');
if (!inPick && !chart) return;
e.preventDefault();
if (inPick) {
if (t.hasAttribute('data-ch-set-prog')) cur.prog = t.getAttribute('data-ch-set-prog');
else cur.size = +t.getAttribute('data-ch-set-size');
showPick(true);
return;
}
chart.setAttribute('data-ch-size', t.getAttribute('data-ch-set-size'));
all('[data-ch-set-size]', chart).forEach(function (a) { toggle(a, a === t); });
drawChart(chart, true);
});
d.addEventListener('keydown', function (e) {
if (e.key !== ' ' || !e.target || !e.target.closest) return;
var t = e.target.closest('[role="button"][data-ch-set-prog],[role="button"][data-ch-set-size]');
if (!t) return;
e.preventDefault();
t.click();
});
function live() {
var FL = w.FL;
if (!FL || !FL.api) return;
FL.api('/api/web/challenges/catalog').then(function (a) {
if (!a || typeof a.selling !== 'boolean' || !Array.isArray(a.products)) return;
D.selling = a.selling;
if (a.trial && typeof a.trial.enabled === 'boolean') D.trial.enabled = a.trial.enabled;
D.notice = typeof a.notice === 'string' ? a.notice.trim().slice(0, 400) : '';
var pr = a.passRate;
D.passRate = pr && pr.ended >= 30 && pr.passed >= 0 && pr.passed <= pr.ended && typeof pr.pct === 'number' && pr.pct >= 0 && pr.pct <= 100 ? pr : null;
var seen = {};
a.products.forEach(function (l) {
var p = l && prod(l.id);
if (!p) return;
seen[p.id] = true;
if (typeof l.priceCents === 'number' && l.priceCents >= 100 && l.priceCents % 1 === 0) p.priceCents = l.priceCents;
if (typeof l.active === 'boolean') p.active = l.active;
});
D.products.forEach(function (p) { if (!seen[p.id]) p.active = false; });
if (Array.isArray(a.rules)) {
a.rules.forEach(function (r) {
if (!r || typeof r.id !== 'string' || typeof r.text !== 'string' || !r.text) return;
var text = r.text.split(', UPI or PayPal').join(' or PayPal');
all('[data-ch-rule]').forEach(function (el) {
if (el.getAttribute('data-ch-rule') === r.id && el.textContent !== text) el.textContent = text;
});
});
}
paint();
}, function () { });
}
function notify(form) {
var input = form.querySelector('input[type="email"]');
var btn = form.querySelector('button');
var out = form.querySelector('[data-ch-notify-out]');
if (!input || !btn || !out) return;
form.hidden = false;
form.addEventListener('submit', function (e) {
e.preventDefault();
var email = (input.value || '').trim();
var at = email.indexOf('@');
if (at < 1 || email.lastIndexOf('.') < at || email.length > 200) {
out.textContent = 'Enter your email address.';
input.focus();
return;
}
if (!w.FL || !w.FL.api) { out.textContent = 'No connection to FundedLot. Try again in a moment.'; return; }
btn.disabled = true;
out.textContent = '';
w.FL.api('/api/web/challenges/waitlist', { method: 'POST', body: { email: email } }).then(function () {
form.classList.add('is-done');
input.disabled = true;
out.textContent = 'You are on the list. We will email you when sales open.';
}, function (err) {
btn.disabled = false;
out.textContent = err && err.status === 429 ? 'Too many tries. Wait a minute, then try again.' : (err && err.message) || 'Something went wrong. Try again.';
});
});
}
function start() {
paint();
if (pick) {
var a = pick.querySelector('.ch-tab.is-on'), b = pick.querySelector('.ch-sizes .is-on');
if (a) cur.prog = a.getAttribute('data-ch-set-prog');
if (b) cur.size = +b.getAttribute('data-ch-set-size');
all('[data-ch-set-prog],[data-ch-set-size]', pick).forEach(function (x) { toggle(x, x.classList.contains('is-on')); });
all('[data-ch-pane]', pick).forEach(function (el) { if (!el.hidden) roll(el, false); });
}
all('[data-ch-chart]').forEach(function (c) {
all('[data-ch-set-size]', c).forEach(function (x) { toggle(x, x.classList.contains('is-on')); });
watch(c);
});
all('[data-ch-notify]').forEach(notify);
live();
}
if (d.readyState === 'complete') start();
else d.addEventListener('DOMContentLoaded', start);
})();
