/* One continuous film. A single pinned canvas plays a chain of scroll-scrubbed
   clips (WebP frames); where two clips do not share a frame they cross-fade.
   The drawn position chases the scroll position, so a wheel notch glides.
   Overlays ([data-seg], one or more segment ids) fade in and out on their own
   stretch of the film. */
(() => {
  const film = document.querySelector('.film');
  if (!film) return;
  const stage = film.querySelector('.film-stage');
  const cv = film.querySelector('.film-canvas');
  const cx = cv.getContext('2d');
  const plan = JSON.parse(document.getElementById('filmPlan').textContent);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // segments laid end to end; len is in screen heights of scrolling
  let total = 0;
  plan.forEach((s, i) => {
    s.i = i; s.start = total; total += s.len; s.end = total;
    s.imgs = s.imgs || [];
    s.focus = s.focus || [0.5, 0.5]; s.wide = s.wide || [0.5, 0.5];
  });
  const byId = Object.fromEntries(plan.map((s) => [s.id, s]));
  // portrait screens load a narrower, taller crop of each clip ("tall": the
  // slice of the frame, 0 to 1, that any portrait framing of the clip can show)
  const TALL = 0.8;
  let mode = '';
  const cache = {};
  function setMode() {
    const m = innerWidth / innerHeight <= TALL && plan.some((s) => s.tall) ? 'tall' : 'wide';
    if (m === mode) return false;
    mode = m;
    // segments that show the same clip share one image cache
    plan.forEach((s) => { const k = `${mode}:${s.seq}`; s.imgs = cache[k] || (cache[k] = []); });
    return true;
  }
  setMode();

  let unit = 1, W = 0, H = 0, pos = 0, shown = -1;
  const listeners = [];

  function layout() {
    unit = stage.getBoundingClientRect().height || innerHeight;
    film.style.height = `${(total + 1) * unit}px`;
    const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 3);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    shown = -1;
  }
  const target = () => clamp(-film.getBoundingClientRect().top / unit, 0, total);

  function frame(s, i) {
    const imgs = s.imgs;
    for (let d = 0; d < s.n; d++) { if (imgs[i - d]) return imgs[i - d]; if (imgs[i + d]) return imgs[i + d]; }
    return null;
  }
  // cover-fit with a horizontal focus point; narrow screens use their own focus.
  // A tall-crop image stands for its slice of the full frame.
  function fit(img, s, t) {
    const [f0, f1] = W / H > 1.15 ? s.wide : s.focus;
    const [c0, c1] = img.crop || [0, 1];
    const iw = img.naturalWidth / (c1 - c0), ih = img.naturalHeight, k = Math.max(W / iw, H / ih);
    const w = iw * k, h = ih * k;
    return { x: clamp(W / 2 - lerp(f0, f1, t) * w, W - w, 0), y: (H - h) / 2, w, h, cx: c0 * w, cw: img.naturalWidth * k };
  }
  function paint(s, t, alpha) {
    const i = s.hold != null ? s.hold : Math.round(t * (s.n - 1));
    const img = frame(s, i);
    if (!img) return false;
    const f = fit(img, s, t);
    cx.globalAlpha = alpha;
    cx.drawImage(img, f.x + f.cx, f.y, f.cw, f.h);
    cx.globalAlpha = 1;
    return true;
  }
  const segAt = (p) => plan.find((s) => p < s.end) || plan[plan.length - 1];

  function render(force) {
    const s = segAt(pos), t = clamp((pos - s.start) / s.len, 0, 1);
    const key = `${s.i}:${s.hold != null ? s.hold : Math.round(t * (s.n - 1))}:${Math.round(t * 200)}`;
    if (!force && key === shown) return;
    shown = key;
    if (!paint(s, t, 1)) return;
    const next = plan[s.i + 1];
    if (s.fade && next && t > 1 - s.fade) paint(next, 0, (t - (1 - s.fade)) / s.fade);
    film.querySelectorAll('[data-seg]').forEach((el) => {
      const on = el.dataset.seg.split(' ').includes(s.id) && t >= Number(el.dataset.from || 0) && t <= Number(el.dataset.to || 1);
      el.classList.toggle('on', on);
    });
    listeners.forEach((fn) => fn(pos, s, t));
  }

  function tick() {
    const goal = target(), d = goal - pos;
    if (Math.abs(d) > 0.0006) { pos += reduce.matches ? d : d * 0.12; render(); }
    else if (pos !== goal) { pos = goal; render(); }
    requestAnimationFrame(tick);
  }

  // first frames everywhere, then every 8th, every 2nd, then the rest
  const load = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  async function preload() {
    const m = mode;
    const seqs = [...new Map(plan.map((s) => [s.seq, s])).values()];
    const passes = [(i) => i === 0, (i) => i % 8 === 0, (i) => i % 2 === 0, () => true];
    for (const pass of passes) {
      for (const s of seqs) {
        const want = [];
        for (let i = 0; i < s.n; i++) if (pass(i) && !s.imgs[i]) want.push(i);
        for (let k = 0; k < want.length; k += 12) {
          if (m !== mode) return; // the screen turned; a fresh pass has started
          const imgs = s.imgs, tall = m === 'tall' && s.tall, dir = tall ? 'seq-tall' : 'seq';
          await Promise.all(want.slice(k, k + 12).map((i) => load(`assets/${dir}/${s.seq}/${String(i + 1).padStart(3, '0')}.webp`).then((im) => {
            if (im && tall) im.crop = s.tall;
            imgs[i] = im;
          })));
        }
        if (pass === passes[0] && s.i === 0) { film.classList.add('ready'); render(true); }
      }
      render(true);
    }
  }

  window.film = {
    // scroll the film to a segment (optionally part-way into it)
    jump(id, at = 0) {
      const s = byId[id]; if (!s) return;
      const y = film.getBoundingClientRect().top + scrollY + (s.start + at * s.len) * unit + 2;
      if (window.lenis) window.lenis.scrollTo(y, { duration: 2.2 }); else scrollTo({ top: y, behavior: reduce.matches ? 'auto' : 'smooth' });
    },
    on(fn) { listeners.push(fn); },
    fit(id, img) { const s = byId[id]; return s && img ? fit(img, s, 0) : null; },
    get size() { return { W, H }; },
  };

  addEventListener('resize', () => { const turned = setMode(); layout(); render(true); if (turned) preload(); });
  layout();
  pos = target();
  render(true);
  requestAnimationFrame(tick);
  preload();
})();
