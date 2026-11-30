/* CadreBench site script: nav, reveals, moving backgrounds, leaders card, map,
   pinned steps, booking dialog and the talent pool form. No dependencies. */
(function () {
  'use strict';
  var doc = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* Booking link: set data-booking on <body> to the client's Cal.com or Calendly URL. */
  var BOOKING = document.body.getAttribute('data-booking') || '';

  /* ---------- Nav ---------- */
  var nav = $('.nav');
  if (nav) {
    var onScroll = function () { nav.classList.toggle('solid', window.scrollY > 24); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    var menu = $('.nmenu', nav);
    var setOpen = function (open) {
      nav.classList.toggle('open', open);
      if (menu) menu.setAttribute('aria-expanded', String(open));
      doc.classList.toggle('lock', open);
    };
    if (menu) menu.addEventListener('click', function () { setOpen(!nav.classList.contains('open')); });
    $$('.nsheet a', nav).forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    window.addEventListener('resize', function () { if (window.innerWidth > 900) setOpen(false); });
  }

  /* ---------- Reveal on scroll (anything already on screen stays put) ---------- */
  var rv = $$('.rv');
  if (!reduce && 'IntersectionObserver' in window && rv.length) {
    var vh = window.innerHeight;
    rv.forEach(function (el) { if (el.getBoundingClientRect().top < vh * 0.92) el.classList.add('in'); });
    doc.classList.add('rv-on');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    rv.forEach(function (el) { if (!el.classList.contains('in')) io.observe(el); });
  }

  /* Stroke lengths for line drawings */
  $$('.draw, .draw2').forEach(function (p) {
    try { p.style.setProperty('--len', Math.ceil(p.getTotalLength()) + 1); } catch (e) {}
  });

  /* ---------- WebGL moving backgrounds ---------- */
  var NOISE = [
    'precision mediump float;uniform vec2 r;uniform float t;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
    'return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;for(int k=0;k<5;k++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}'
  ].join('\n');

  /* Hero: the orange gradient drawn as slow silk, folded on the diagonal and lit from the top corner.
     s runs from 0 at the orange corner to 1 at the opposite corner, matching the CSS 212deg gradient. */
  var SILK = [
    'precision highp float;uniform vec2 r;uniform float t;uniform float flip;',
    'float diag(vec2 uv,float as){vec2 d=normalize(vec2(-.53,-.848));vec2 p=vec2(uv.x*as,uv.y);float mn=dot(vec2(as,1.),d);return clamp((dot(p,d)-mn)/(0.-mn),0.,1.);}',
    'vec3 grad(float s){vec3 c=vec3(1.,.525,.361);',
    ' c=mix(c,vec3(1.,.682,.522),smoothstep(0.,.16,s));c=mix(c,vec3(1.,.827,.729),smoothstep(.16,.31,s));',
    ' c=mix(c,vec3(1.,.918,.863),smoothstep(.31,.43,s));c=mix(c,vec3(.973,.933,.918),smoothstep(.43,.52,s));',
    ' c=mix(c,vec3(.914,.933,.961),smoothstep(.52,.64,s));c=mix(c,vec3(.882,.918,.957),smoothstep(.64,.74,s));',
    ' c=mix(c,vec3(.953,.965,.98),smoothstep(.74,.87,s));return mix(c,vec3(1.),smoothstep(.87,.97,s));}',
    'float H(vec2 q,float tt){vec2 A=vec2(.53,.848),B=vec2(.848,-.53);float b=dot(q,A),c=dot(q,B);',
    ' return .6*sin(b*6.5+2.4*sin(c*2.2+tt)+tt*.5)+.4*sin(b*10.5-tt*.8+2.6*sin(c*3.4-tt*.6+b*2.));}',
    'void main(){vec2 uv=gl_FragCoord.xy/r;if(flip>.5)uv.x=1.-uv.x;float as=r.x/r.y;vec2 p=vec2(uv.x*as,uv.y);',
    'float wide=smoothstep(.6,1.25,as);float s=diag(uv,max(as,1.25));s=mix(min(1.,s*.72+.32),s,wide);float tt=t*.18;',
    'float e=.003;float h0=H(p,tt);float hx=(H(p+vec2(e,0.),tt)-h0)/e;float hy=(H(p+vec2(0.,e),tt)-h0)/e;',
    'vec3 nr=normalize(vec3(-hx*.085,-hy*.085,1.));float li=dot(nr,normalize(vec3(.55,.7,.42)));',
    'float k=smoothstep(.92,.08,s)*(.35+.65*smoothstep(.2,.75,uv.x+uv.y*.35))*mix(.6,1.,wide);',
    'vec3 c=grad(clamp(s-.05*h0*k,0.,1.));',
    'float sheen=pow(clamp(li,0.,1.),7.);float shade=clamp(.5-li,0.,1.);',
    'c=mix(c,vec3(.9,.31,.16),shade*.55*k);c=mix(c,vec3(1.,.96,.92),sheen*.72*k);',
    'vec2 g=vec2((uv.x-.98)*max(as,1.25)*.85,(uv.y-1.02)*mix(2.4,1.05,wide));float glow=exp(-dot(g,g)*2.);',
    'c=mix(c,vec3(1.,.42,.27)*(.9+.2*li),glow*.6*mix(.45,1.,wide));',
    'gl_FragColor=vec4(c,1.);}'
  ].join('\n');

  /* Why panel: slow ember silk on ink */
  var EMBER = NOISE + [
    'void main(){vec2 uv=gl_FragCoord.xy/r;float as=r.x/r.y;vec2 p=vec2(uv.x*as,uv.y)*1.6;',
    'float s=t*.04;vec2 q=vec2(fbm(p+s),fbm(p+vec2(5.2,1.3)-s));',
    'float f=fbm(p+q*2.2+vec2(s*.6,0.));',
    'float band=smoothstep(.35,.85,f)*smoothstep(.0,.9,uv.x+.15);',
    'vec3 ink=vec3(.078,.086,.102);vec3 deep=vec3(.42,.12,.05);vec3 hot=vec3(1.,.42,.27);vec3 pale=vec3(1.,.71,.55);',
    'vec3 c=mix(ink,deep,band);c=mix(c,hot,smoothstep(.62,.95,f)*smoothstep(.2,1.,uv.x)*.85);',
    'c=mix(c,pale,smoothstep(.82,1.,f)*smoothstep(.45,1.,uv.x)*.5);',
    'gl_FragColor=vec4(c,1.);}'
  ].join('\n');

  function shaderLayer(canvas, frag, opts) {
    opts = opts || {};
    var gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { canvas.remove(); return; }
    var vs = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    }
    var v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, frag);
    if (!v || !f) { canvas.remove(); return; }
    var pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr); gl.useProgram(pr);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uF = gl.getUniformLocation(pr, 'flip');
    if (uF) gl.uniform1f(uF, opts.flip ? 1 : 0);
    var on = true, raf = 0, t0 = performance.now() - (opts.offset || 9000);
    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1 : 1.5) * (opts.scale || 1);
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(uR, w, h);
    }
    function frame(now) {
      size();
      gl.uniform1f(uT, (now - t0) / 1000 * (opts.speed || 1));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (on && !reduce) raf = requestAnimationFrame(frame);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        on = es[0].isIntersecting && !document.hidden;
        cancelAnimationFrame(raf);
        if (on || reduce) raf = requestAnimationFrame(frame);
      }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () {
      cancelAnimationFrame(raf);
      on = !document.hidden;
      if (on) raf = requestAnimationFrame(frame);
    });
    window.addEventListener('resize', function () { if (reduce) requestAnimationFrame(frame); });
    raf = requestAnimationFrame(frame);
  }
  $$('canvas.sky').forEach(function (c) { shaderLayer(c, SILK, { flip: c.hasAttribute('data-flip') }); });
  $$('canvas.ember').forEach(function (c) { shaderLayer(c, EMBER, { speed: 1.2, scale: 0.75 }); });

  /* ---------- Leaders panel: show the current month ---------- */
  var ml = $('.roster [data-month]');
  if (ml) ml.textContent = new Date().toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });

  /* ---------- Map: list rows highlight their country ---------- */
  var map = $('.map');
  if (map) {
    var btns = $$('.plist button');
    var hl = function (key) {
      map.classList.toggle('hl', !!key);
      $$('.c', map).forEach(function (c) { c.classList.toggle('on', !!key && c.getAttribute('data-c') === key); });
      btns.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-c') === key); });
    };
    btns.forEach(function (b) {
      var k = b.getAttribute('data-c');
      b.addEventListener('mouseenter', function () { hl(k); });
      b.addEventListener('focus', function () { hl(k); });
      b.addEventListener('click', function () { hl(b.classList.contains('on') ? '' : k); });
      b.addEventListener('mouseleave', function () { hl(''); });
      b.addEventListener('blur', function () { hl(''); });
    });
    $$('.c', map).forEach(function (c) {
      c.addEventListener('mouseenter', function () { hl(c.getAttribute('data-c')); });
      c.addEventListener('mouseleave', function () { hl(''); });
    });
  }

  /* ---------- How it works: pinned step-through on desktop ---------- */
  var how = $('.how');
  if (how) {
    var tiles = $$('.tile', how), track = $('.track', how), pinbox = $('.pinbox', how), box = $('.tiles', how);
    var dots = $$('.hdots i', how);
    var cur = -1;
    var setNow = function (k) {
      if (k === cur) return;
      cur = k;
      tiles.forEach(function (t, j) {
        t.classList.toggle('now', j === k);
        if (j === k) { t.classList.remove('play'); void t.offsetWidth; t.classList.add('play'); }
      });
    };
    var canPin = function () { return !reduce && window.innerWidth >= 861 && window.innerHeight >= 640; };
    var tick = function () {
      if (!how.classList.contains('pinned')) return;
      var r = track.getBoundingClientRect();
      var span = r.height - pinbox.offsetHeight;
      var p = Math.min(1, Math.max(0, -r.top / Math.max(1, span)));
      var k = Math.min(tiles.length - 1, Math.floor(p * tiles.length));
      setNow(k);
      tiles[k].style.setProperty('--f', Math.min(1, p * tiles.length - k).toFixed(3));
    };
    var layout = function () {
      var pin = canPin();
      how.classList.toggle('pinned', pin);
      if (pin) { tick(); } else { tiles.forEach(function (t) { t.classList.add('now'); }); cur = -1; }
    };
    tiles.forEach(function (t, j) {
      t.addEventListener('click', function () {
        if (!how.classList.contains('pinned') || t.classList.contains('now')) return;
        var r = track.getBoundingClientRect();
        var span = r.height - pinbox.offsetHeight;
        window.scrollTo({ top: window.scrollY + r.top + span * ((j + 0.15) / tiles.length), behavior: reduce ? 'auto' : 'smooth' });
      });
    });
    layout();
    window.addEventListener('scroll', tick, { passive: true });
    window.addEventListener('resize', layout);
    /* Phone swipe row: dots follow the scroll position and the drawings replay */
    if (box && dots.length) {
      box.addEventListener('scroll', function () {
        var k = Math.round(box.scrollLeft / Math.max(1, (box.scrollWidth - box.clientWidth)) * (tiles.length - 1));
        dots.forEach(function (d, j) { d.classList.toggle('on', j === k); });
      }, { passive: true });
      dots.forEach(function (d, j) {
        d.addEventListener('click', function () { tiles[j].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); });
      });
    }
    if (!reduce && 'IntersectionObserver' in window) {
      var tio = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && !how.classList.contains('pinned')) { e.target.classList.remove('play'); void e.target.offsetWidth; e.target.classList.add('play'); }
        });
      }, { threshold: 0.6 });
      tiles.forEach(function (t) { tio.observe(t); });
    }
  }

  /* ---------- Phone swipe rows: dots that follow the scroll ---------- */
  $$('.outs, .ccards').forEach(function (row) {
    var items = Array.prototype.slice.call(row.children);
    var dots = document.createElement('div');
    dots.className = 'sdots'; dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = items.map(function (_, j) { return '<i' + (j ? '' : ' class="on"') + '></i>'; }).join('');
    row.parentNode.insertBefore(dots, row.nextSibling);
    var ds = Array.prototype.slice.call(dots.children);
    row.addEventListener('scroll', function () {
      var k = Math.round(row.scrollLeft / Math.max(1, row.scrollWidth - row.clientWidth) * (items.length - 1));
      ds.forEach(function (d, j) { d.classList.toggle('on', j === k); });
    }, { passive: true });
    ds.forEach(function (d, j) {
      d.addEventListener('click', function () { row.scrollTo({ left: items[j].offsetLeft - row.offsetLeft - (row.clientWidth - items[j].offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' }); });
    });
  });

  /* ---------- Dialogs: booking calendar and talent pool form ---------- */
  var openDialog = function (dlg) {
    if (!dlg || dlg.open) return;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  };
  $$('.dlg').forEach(function (dlg) {
    $('.dx', dlg).addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  });
  var book = $('#book'), join = $('#join');
  if (book && !BOOKING) $('.dmail', book).hidden = true;
  var openBook = function (e) {
    if (e) e.preventDefault();
    var slot = book && $('.calslot', book);
    if (BOOKING && slot && !slot.querySelector('iframe')) {
      var f = document.createElement('iframe');
      f.className = 'cal'; f.title = 'Book a call with CadreBench'; f.loading = 'lazy';
      /* Calendly wants its inline-embed flags; Cal.com takes embed=true */
      var q = /calendly\.com/.test(BOOKING)
        ? 'embed_domain=' + encodeURIComponent(location.hostname) + '&embed_type=Inline&hide_gdpr_banner=1&primary_color=ff6b45&text_color=14161a'
        : 'embed=true';
      f.src = BOOKING + (BOOKING.indexOf('?') > -1 ? '&' : '?') + q;
      slot.innerHTML = ''; slot.appendChild(f);
    }
    openDialog(book);
  };
  var openJoin = function (e) { if (e) e.preventDefault(); openDialog(join); };
  $$('[data-book]').forEach(function (a) { a.addEventListener('click', openBook); });
  $$('[data-join]').forEach(function (a) { a.addEventListener('click', openJoin); });
  if (location.hash === '#book') openBook();
  if (location.hash === '#join') openJoin();
  window.addEventListener('hashchange', function () {
    if (location.hash === '#book') openBook();
    if (location.hash === '#join') openJoin();
  });

  /* Copy buttons for the email address */
  $$('.copy').forEach(function (b) {
    b.addEventListener('click', function () {
      var text = b.getAttribute('data-copy');
      var done = function () { var o = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = o; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    });
  });

  /* ---------- Talent pool form (Netlify Forms) ---------- */
  var form = $('form[name="talent-pool"]');
  if (form) {
    var live = /(^|\.)cadrebench\.com$|\.netlify\.app$/.test(location.hostname);
    var err = $('.ferr', form.parentNode);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var btn = $('button[type="submit"]', form);
      var show = function (preview) {
        var done = $('.fdone', form.parentNode);
        form.hidden = true; done.hidden = false;
        if (preview) $('.fnote', done).hidden = false;
        done.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      };
      if (!live) { show(true); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      var body = new URLSearchParams(new FormData(form)).toString();
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
        .then(function (r) { if (!r.ok) throw new Error(r.status); show(false); })
        .catch(function () {
          btn.disabled = false; btn.textContent = 'Join our talent pool';
          if (err) err.hidden = false;
        });
    });
  }
})();
