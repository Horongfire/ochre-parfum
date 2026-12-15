/* Ochre — the scroll scenes around the canyon: the descent, each scent's
   world and the rise at night. Each pinned scene scrubs WebP frames on a canvas. */
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const scenes = $$('.scrub').map((el) => {
    const pair = (v) => { const [a, b] = (v || '0.5').split(',').map(Number); return [a, b ?? a]; };
    const cv = el.querySelector('.seq');
    return { el, cv, cx: cv.getContext('2d'), name: el.dataset.seq, n: Number(el.dataset.frames), imgs: [], narrow: pair(el.dataset.focus), wide: pair(el.dataset.focusWide || '0.5'), last: -1, p: 0 };
  });
  const load = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

  function size(s) {
    const r = s.cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    s.W = r.width; s.H = r.height;
    s.cv.width = Math.round(r.width * dpr); s.cv.height = Math.round(r.height * dpr);
    s.cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    s.last = -1;
  }
  function nearest(s, i) {
    for (let d = 0; d < s.n; d++) { if (s.imgs[i - d]) return s.imgs[i - d]; if (s.imgs[i + d]) return s.imgs[i + d]; }
    return null;
  }
  function draw(s, force) {
    const i = Math.round(s.p * (s.n - 1));
    if (!force && i === s.last) return;
    const im = nearest(s, i);
    if (!im) return;
    s.last = s.imgs[i] ? i : -1;
    const iw = im.naturalWidth, ih = im.naturalHeight, k = Math.max(s.W / iw, s.H / ih);
    const dw = iw * k, dh = ih * k;
    const [f0, f1] = s.W / s.H > 1.15 ? s.wide : s.narrow; // portrait screens follow the bottle
    const x = clamp(s.W / 2 - lerp(f0, f1, s.p) * dw, s.W - dw, 0);
    s.cx.drawImage(im, x, (s.H - dh) / 2, dw, dh);
  }
  // first frame, then a coarse pass, then the rest, so scrubbing works early
  async function loadSeq(s) {
    const order = [0];
    for (let step = 16; step >= 1; step >>= 1) for (let i = 0; i < s.n; i += step) if (!order.includes(i)) order.push(i);
    for (let k = 0; k < order.length; k += 10) {
      await Promise.all(order.slice(k, k + 10).map((i) => load(`assets/seq/${s.name}/${String(i + 1).padStart(3, '0')}.webp`).then((im) => { s.imgs[i] = im; })));
      if (k === 0) { if (!s.imgs[0]) return; s.el.classList.add('ready'); size(s); draw(s, true); }
    }
  }

  const progress = (el) => { const r = el.getBoundingClientRect(); return clamp(-r.top / (r.height - innerHeight)); };
  let ticking = false;
  function update() {
    ticking = false;
    for (const s of scenes) {
      s.p = progress(s.el);
      draw(s);
      $$('[data-from]', s.el).forEach((c) => c.classList.toggle('on', s.p >= Number(c.dataset.from) && s.p < Number(c.dataset.to)));
    }
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', () => { scenes.forEach(size); update(); scenes.forEach((s) => draw(s, true)); });

  scenes.forEach(size);
  update();
  // load the scene nearest the reader first
  (async () => { for (const s of scenes) await loadSeq(s); })();
})();
