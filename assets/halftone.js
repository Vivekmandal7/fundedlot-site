/* FundedLot halftone plates.
 *
 * A slow field of colour printed through a dot screen. The field is read as
 * height: each palette is a ramp of five stops from paper to the heaviest ink,
 * and between two stops the next ink arrives as dots that grow until they merge
 * into solid colour. Every <canvas data-ht="palette"> on the page is a plate.
 * One WebGL context draws all of them (browsers allow only a few contexts) and
 * copies each frame into the plate's own 2D canvas. Plates draw only while on
 * screen, at most 30 times a second, and once (still) for
 * prefers-reduced-motion. With no WebGL a plate keeps the CSS background it
 * already has.
 *
 *   data-ht        palette name (below)
 *   data-ht-paper  "none" leaves the paper stop clear so the page shows through
 *   data-ht-cell   dot pitch in CSS px (default 7), or in em of the plate's own
 *                  type size ("0.06em", never under 4 px) for a plate set in a line of type
 *   data-ht-zoom   size of the colour field (default 1; larger = finer forms)
 *   data-ht-seed   which part of the field (default 0)
 *   data-ht-ink    field values mapped to the ramp's ends "lo,hi" (default .16,.74)
 *   data-ht-fade   ink at the "top,bottom" of the plate (default 1,1)
 *   data-ht-side   ink at the "left,right" of the plate (default 1,1)
 *   data-ht-rise   "from,to" down the plate (0 top, 1 bottom): between the two
 *                  the whole field climbs to the last stop, so a plate can
 *                  end on a solid edge that meets the next section
 *   data-ht-clear  a soft clear patch "cx,cy,rx,ry,amount" in plate fractions
 *   data-ht-spot   keep ink only inside a soft patch "cx,cy,rx,ry"
 *   data-ht-speed  drift speed (default 1; 0 = still)
 *
 * Plates in the page when this script runs start by themselves. A page that
 * adds one later (the workspace does) hands it to FLHalftone.add(canvas) and
 * takes it back with FLHalftone.drop(canvas).
 */
(function () {
  'use strict';
  var d = document, w = window;
  if (w.FLHalftone) return;

  /* ramps, paper first. The eight from the halftone set, plus two on the night
     paper with the riso inks: dusk ends on a pale highlight, dawn on the page's
     paper, so it can carry a night section into a paper one. press is for
     letters cut out of a plate on the night paper: every stop is a bright ink,
     so the words read wherever the field stands. */
  var PAL = {
    sun:    ['#FFF4ED', '#FFE9C4', '#FFD23F', '#EF6F26', '#A32D0C'],
    ember:  ['#120806', '#1A0B07', '#FF5A1F', '#FF9B3D', '#FFE1B8'],
    tide:   ['#F3ECE0', '#EFE2CC', '#FFD23F', '#E2452F', '#1A2440'],
    riso:   ['#F6F1E7', '#F1E9DA', '#FFB800', '#FF4F7B', '#3A5BFF'],
    cyan:   ['#FFFFFF', '#EEF6FF', '#FF5CAE', '#00A3D9', '#0B3D91'],
    night:  ['#0B090C', '#0F1218', '#1F3FFF', '#47C6FF', '#D9F8FF'],
    sage:   ['#EEF0E6', '#E3E7D6', '#A8C78A', '#5C8A68', '#2F4A3A'],
    forest: ['#EEF3E4', '#DFE9D0', '#B8E04B', '#2F7A44', '#16341F'],
    dusk:   ['#0B090C', '#1F3FFF', '#FF4F7B', '#FFB800', '#FFE9C4'],
    dawn:   ['#0B090C', '#1F3FFF', '#FF4F7B', '#FFB800', '#F6F1E7'],
    press:  ['#FFD23F', '#FFB80C', '#FF7A1F', '#FF4F7B', '#FF4F7B']
  };
  var rgb = function (h) { var n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  var nums = function (s, def) { if (!s) return def; var a = s.split(',').map(Number); return a.some(isNaN) || a.length !== def.length ? def : a; };

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;uniform float uT,uCell,uZoom,uSeed,uClearAmt;',
    'uniform vec4 uS[5];uniform vec2 uInk,uFade,uSide,uRise;uniform vec4 uClear,uSpot;uniform float uSpotAmt;',
    'vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return -1.+2.*fract(sin(p)*43758.5453123);}',
    'float gn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);',
    ' return mix(mix(dot(h2(i),f),dot(h2(i+vec2(1.,0.)),f-vec2(1.,0.)),u.x),mix(dot(h2(i+vec2(0.,1.)),f-vec2(0.,1.)),dot(h2(i+vec2(1.,1.)),f-vec2(1.,1.)),u.x),u.y);}',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<2;i++){s+=a*gn(p);p=p*2.03+vec2(17.3,-9.1);a*=.5;}return s;}',
    'void main(){',
    ' vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);',
    ' mat2 R=mat2(.7071,.7071,-.7071,.7071);',
    ' vec2 g=R*px/uCell;vec2 c=((floor(g)+.5)*uCell)*R;',   /* the centre of this dot, back in plate pixels */
    ' vec2 uv=c/uRes;vec2 p=c/uRes.y*uZoom+uSeed;',
    ' vec2 q=vec2(fbm(p+vec2(0.,uT*.11)),fbm(p+vec2(5.2,1.3)-uT*.09));',
    ' vec2 r=vec2(fbm(p+1.9*q+vec2(1.7,9.2)+uT*.07),fbm(p+1.9*q+vec2(8.3,2.8)-uT*.05));',
    ' float v=.5+1.05*fbm(p*.9+1.7*r);',
    ' float m=mix(uFade.x,uFade.y,smoothstep(0.,1.,uv.y))*mix(uSide.x,uSide.y,smoothstep(0.,1.,uv.x));',
    ' vec2 hd=(uv-uClear.xy)/uClear.zw;m*=1.-uClearAmt*exp(-dot(hd,hd));',
    ' vec2 sd=(uv-uSpot.xy)/uSpot.zw;float sp=clamp(1.-dot(sd,sd),0.,1.);m*=mix(1.,sp*sp,uSpotAmt);',
    ' float rz=uRise.y-uRise.x;float up=abs(rz)<.0001?0.:clamp((uv.y-uRise.x)/rz,0.,1.);up=up*up*(3.-2.*up);',
    ' float s=min(clamp(smoothstep(uInk.x,uInk.y,v)*m+up,0.,1.)*4.,3.999);',   /* height on the ramp, 0..4 */
    ' vec4 lo=uS[0],hi=uS[1];float f=s;',
    ' for(int i=1;i<4;i++){if(s>=float(i)){lo=uS[i];hi=uS[i+1];f=s-float(i);}}',
    ' float rad=.74*sqrt(f);float dd=length(fract(g)-.5);float aa=.8/uCell;',
    ' float cov=(1.-smoothstep(rad-aa,rad+aa,dd))*step(.05,rad);',
    ' gl_FragColor=mix(lo,hi,cov);',
    '}'
  ].join('\n');

  var glc, gl, U = {}, ok = false, tried = false;
  function boot() {
    try {
      glc = d.createElement('canvas');
      gl = glc.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!gl) return false;
      var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['uRes', 'uT', 'uCell', 'uZoom', 'uSeed', 'uClearAmt', 'uS', 'uInk', 'uFade', 'uSide', 'uRise', 'uClear', 'uSpot', 'uSpotAmt'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
      return true;
    } catch (e) { return false; }
  }

  var calm = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var state = [];
  function make(el) {
    var pal = PAL[el.getAttribute('data-ht')] || PAL.dusk, stops = [];
    for (var i = 0; i < 5; i++) { var c = rgb(pal[i]); stops.push(c[0], c[1], c[2], 1); }
    if (el.getAttribute('data-ht-paper') === 'none') stops[0] = stops[1] = stops[2] = stops[3] = 0;
    var clear = nums(el.getAttribute('data-ht-clear'), [.5, .5, 1, 1, 0]);
    var spot = el.getAttribute('data-ht-spot');
    return {
      el: el, ctx: null, w: 0, h: 0, k: 1, seen: false, drawn: false, last: 0,
      stops: new Float32Array(stops),
      cell: +el.getAttribute('data-ht-cell') || 7, cellEm: /em$/.test(el.getAttribute('data-ht-cell') || '') ? parseFloat(el.getAttribute('data-ht-cell')) || 0 : 0, zoom: +el.getAttribute('data-ht-zoom') || 1,
      seed: +el.getAttribute('data-ht-seed') || 0, ink: nums(el.getAttribute('data-ht-ink'), [.16, .74]),
      fade: nums(el.getAttribute('data-ht-fade'), [1, 1]), side: nums(el.getAttribute('data-ht-side'), [1, 1]), rise: nums(el.getAttribute('data-ht-rise'), [0, 0]),
      clear: clear, spot: nums(spot, [.5, .5, 1, 1]), spotAmt: spot ? 1 : 0,
      speed: el.hasAttribute('data-ht-speed') ? +el.getAttribute('data-ht-speed') : 1
    };
  }

  function size(s) {
    var r = s.el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    /* large plates render at 1.5x at most: the dots are coarse and the saving is large */
    var k = Math.min(w.devicePixelRatio || 1, r.width * r.height > 500000 ? 1.5 : 2);
    var cw = Math.round(r.width * k), ch = Math.round(r.height * k);
    if (cw !== s.w || ch !== s.h) {
      s.w = s.el.width = cw; s.h = s.el.height = ch; s.k = k; s.drawn = false;
      if (s.cellEm) s.cell = Math.max(4, s.cellEm * (parseFloat(getComputedStyle(s.el).fontSize) || 16));
    }
    return true;
  }

  function draw(s, t) {
    if (!size(s)) return;
    if (!s.ctx) s.ctx = s.el.getContext('2d');
    if (glc.width < s.w || glc.height < s.h) { glc.width = Math.max(glc.width, s.w); glc.height = Math.max(glc.height, s.h); }
    gl.viewport(0, 0, s.w, s.h); gl.scissor(0, 0, s.w, s.h); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, s.w, s.h); gl.uniform1f(U.uT, t * s.speed); gl.uniform1f(U.uCell, s.cell * s.k);
    gl.uniform1f(U.uZoom, s.zoom); gl.uniform1f(U.uSeed, s.seed * 7.31);
    gl.uniform4fv(U.uS, s.stops);
    gl.uniform2fv(U.uInk, s.ink); gl.uniform2fv(U.uFade, s.fade); gl.uniform2fv(U.uSide, s.side); gl.uniform2fv(U.uRise, s.rise);
    gl.uniform4fv(U.uSpot, s.spot); gl.uniform1f(U.uSpotAmt, s.spotAmt);
    gl.uniform4f(U.uClear, s.clear[0], s.clear[1], s.clear[2], s.clear[3]); gl.uniform1f(U.uClearAmt, s.clear[4]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    s.ctx.clearRect(0, 0, s.w, s.h);
    s.ctx.drawImage(glc, 0, glc.height - s.h, s.w, s.h, 0, 0, s.w, s.h);
    if (!s.drawn) { s.drawn = true; s.el.classList.add('ht-on'); if (s.el.parentNode) s.el.parentNode.classList.add('ht-live'); }
  }

  var t0 = performance.now(), raf = 0, io = null;
  function frame(now) {
    raf = 0;
    var t = (now - t0) / 1000, busy = false;
    for (var i = 0; i < state.length; i++) {
      var s = state[i];
      if (!s.seen) continue;
      var still = calm || s.speed === 0;
      if (s.drawn && still) continue;
      if (!still) busy = true;
      if (s.drawn && now - s.last < 33) continue;
      s.last = now; draw(s, still ? 20 : t);
    }
    if (busy && !d.hidden) raf = requestAnimationFrame(frame);
  }
  function kick() { if (ok && !raf && !d.hidden) raf = requestAnimationFrame(frame); }

  /* the one context and its listeners, made when the first plate arrives */
  function ready() {
    if (tried) return ok;
    tried = true;
    ok = boot();
    if (!ok) return false;
    if ('IntersectionObserver' in w) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.target.__ht) e.target.__ht.seen = e.isIntersecting; });
        kick();
      }, { rootMargin: '120px' });
    }
    var rs = 0;
    w.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { state.forEach(function (s) { s.drawn = false; }); kick(); }, 120); });
    d.addEventListener('visibilitychange', kick);
    glc.addEventListener('webglcontextlost', function (e) { e.preventDefault(); ok = false; cancelAnimationFrame(raf); raf = 0; });
    glc.addEventListener('webglcontextrestored', function () { ok = boot(); state.forEach(function (s) { s.drawn = false; }); kick(); });
    return true;
  }

  function add(el) {
    if (!el || el.__ht || !ready()) return;
    var s = make(el);
    el.__ht = s; state.push(s);
    if (io) io.observe(el); else s.seen = true;
    kick();
  }
  function drop(el) {
    var s = el && el.__ht;
    if (!s) return;
    el.__ht = null;
    if (io) io.unobserve(el);
    var i = state.indexOf(s);
    if (i >= 0) state.splice(i, 1);
  }

  w.FLHalftone = { add: add, drop: drop };
  [].forEach.call(d.querySelectorAll('canvas[data-ht]'), add);
})();
