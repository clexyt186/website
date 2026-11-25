/* ═══════════════════════════════════════════════════════════════
   CLEXYT photo-fx.js: effects for the photography page only.
   1. Hero sparks: drifting particles around the hero photo. A CSS mask
      keeps the centre (the subject) clear.
   2. Gallery parallax: three depth layers of stars behind the gallery
      that shift with scroll and mouse.
   Rules: never drawn on top of photos or buttons (canvases sit under
   content, pointer-events none), paused when off-screen or tab hidden,
   lighter on mobile, completely off with prefers-reduced-motion.
   starfield.js is not touched.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var isMob = ('ontouchstart' in window) || window.innerWidth < 768;
  var DPR = Math.min(window.devicePixelRatio || 1, isMob ? 1.5 : 2);

  function accentRGB() {
    var v = getComputedStyle(document.body).getPropertyValue('--accent-rgb').trim();
    return v || '240,165,0';
  }

  /* Shared helper: a canvas that fills its host, runs only while visible */
  function makeLayer(host, draw, setup) {
    var c = document.createElement('canvas');
    c.className = 'fx-layer';
    c.setAttribute('aria-hidden', 'true');
    host.insertBefore(c, host.firstChild);
    var ctx = c.getContext('2d');
    var st = { w: 0, h: 0, visible: false, raf: 0 };

    function size() {
      var r = host.getBoundingClientRect();
      st.w = r.width; st.h = r.height;
      c.width = Math.round(st.w * DPR); c.height = Math.round(st.h * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      setup(st);
    }
    function frame(t) {
      st.raf = 0;
      if (!st.visible || document.hidden) return;
      draw(ctx, st, t);
      st.raf = requestAnimationFrame(frame);
    }
    function start() { if (!st.raf && st.visible && !document.hidden) st.raf = requestAnimationFrame(frame); }

    new IntersectionObserver(function (es) {
      st.visible = es[0].isIntersecting; start();
    }, { rootMargin: '120px' }).observe(host);
    document.addEventListener('visibilitychange', start);
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(size, 150); }, { passive: true });
    size();
    return st;
  }

  /* Pointer position, normalised -1..1 (desktop only) */
  var mx = 0, my = 0, smx = 0, smy = 0;
  if (!isMob) {
    window.addEventListener('mousemove', function (e) {
      mx = (e.clientX / innerWidth) * 2 - 1;
      my = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }

  /* ── 1. HERO SPARKS ───────────────────────────────────────────── */
  var hero = document.querySelector('.ph-hero');
  if (hero) {
    var sparks = [];
    makeLayer(hero, function (ctx, st, t) {
      smx += (mx - smx) * 0.05; smy += (my - smy) * 0.05;
      var rgb = accentRGB();
      ctx.clearRect(0, 0, st.w, st.h);
      for (var i = 0; i < sparks.length; i++) {
        var p = sparks[i];
        p.y -= p.vy; p.x += Math.sin(t * 0.0006 + p.ph) * 0.25;
        if (p.y < -10) { p.y = st.h + 10; p.x = Math.random() * st.w; }
        var tw = 0.55 + 0.45 * Math.sin(t * 0.002 * p.sp + p.ph);
        var x = p.x + smx * 18 * p.z, y = p.y + smy * 12 * p.z;
        ctx.beginPath();
        ctx.arc(x, y, p.r * 3, 0, 6.283);
        ctx.fillStyle = 'rgba(' + (p.warm ? rgb : '255,255,255') + ',' + (0.12 * tw) + ')';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, p.r, 0, 6.283);
        ctx.fillStyle = 'rgba(' + (p.warm ? rgb : '255,250,240') + ',' + (0.9 * tw) + ')';
        ctx.fill();
      }
    }, function (st) {
      var n = Math.round((st.w * st.h) / (isMob ? 9000 : 5200));
      sparks = [];
      for (var i = 0; i < n; i++) sparks.push({
        x: Math.random() * st.w, y: Math.random() * st.h,
        r: 0.6 + Math.random() * 1.6, z: 0.3 + Math.random() * 0.9,
        vy: 0.12 + Math.random() * 0.4, sp: 0.5 + Math.random() * 1.5,
        ph: Math.random() * 6.283, warm: Math.random() < 0.45
      });
    });
  }

  /* ── 2. GALLERY PARALLAX ──────────────────────────────────────── */
  var gal = document.getElementById('gallery');
  if (gal) {
    var layers = [];
    makeLayer(gal, function (ctx, st) {
      smx += (mx - smx) * 0.05; smy += (my - smy) * 0.05;
      var rgb = accentRGB();
      var r = gal.getBoundingClientRect();
      var scroll = -r.top;               // px scrolled into the section
      ctx.clearRect(0, 0, st.w, st.h);
      for (var L = 0; L < layers.length; L++) {
        var layer = layers[L];
        var offY = (scroll * layer.speed) % st.h;
        var offX = smx * layer.mouse;
        for (var i = 0; i < layer.stars.length; i++) {
          var s = layer.stars[i];
          var x = s.x + offX, y = s.y - offY - smy * layer.mouse;
          y = ((y % st.h) + st.h) % st.h;
          ctx.beginPath();
          ctx.arc(x, y, s.r, 0, 6.283);
          ctx.fillStyle = 'rgba(' + (s.warm ? rgb : '235,240,255') + ',' + layer.alpha + ')';
          ctx.fill();
        }
      }
    }, function (st) {
      var area = st.w * st.h, k = isMob ? 0.45 : 1;
      var defs = [
        { per: 14000, speed: 0.12, mouse: 8,  rMin: 0.5, rMax: 1.0, alpha: 0.45 },
        { per: 26000, speed: 0.28, mouse: 18, rMin: 0.9, rMax: 1.6, alpha: 0.7 },
        { per: 60000, speed: 0.5,  mouse: 34, rMin: 1.4, rMax: 2.4, alpha: 0.9 }
      ];
      layers = defs.map(function (d) {
        var n = Math.round(area / d.per * k), stars = [];
        for (var i = 0; i < n; i++) stars.push({
          x: Math.random() * st.w, y: Math.random() * st.h,
          r: d.rMin + Math.random() * (d.rMax - d.rMin), warm: Math.random() < 0.3
        });
        return { stars: stars, speed: d.speed, mouse: isMob ? 0 : d.mouse, alpha: d.alpha };
      });
    });
  }
})();
