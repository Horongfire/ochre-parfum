/* One continuous film. A single pinned canvas plays a chain of scroll-scrubbed
   clips (WebP frames); where two clips do not share a frame they cross-fade.
   The drawn position chases the scroll position, so a wheel notch glides.
   Overlays ([data-seg], one or more segment ids) fade in and out on their own
   stretch of the film.

   Frames arrive as compressed blobs, nearest to the playhead first. Only a
   short window around the playhead is decoded (off the main thread, with
   createImageBitmap), so drawing never stalls on a decode and a thousand
   full-size frames never sit decoded in memory at once.

   Every clip also ships a small preview of each frame (seq-lo, about 8 KB),
   fetched ahead of its full frames, so on a first visit a fast wheel finds
   the right moment at low resolution instead of waiting on a frame that has
   not arrived; the full frame replaces it as soon as it is in. */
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
    s.focus = s.focus || [0.5, 0.5]; s.wide = s.wide || [0.5, 0.5];
  });
  const byId = Object.fromEntries(plan.map((s) => [s.id, s]));
  // portrait screens load a narrower, taller crop of each clip ("tall": the
  // slice of the frame, 0 to 1, that any portrait framing of the clip can show)
  const TALL = 0.8;
  let mode = '';
  const store = {};
  function setMode() {
    const m = innerWidth / innerHeight <= TALL && plan.some((s) => s.tall) ? 'tall' : 'wide';
    if (m === mode) return false;
    mode = m;
    // segments that show the same clip share one store: blobs, bitmaps, requests
    plan.forEach((s) => {
      const k = `${mode}:${s.seq}`;
      const tier = () => ({ blobs: [], bmps: [], asked: new Set(), decoding: new Set() });
      s.box = store[k] || (store[k] = { ...tier(), lo: tier() });
    });
    order = null;
    return true;
  }

  let unit = 1, W = 0, H = 0, pos = 0, shown = -1, order = null, orderFor = -1;
  const listeners = [];
  setMode();

  function layout() {
    unit = stage.getBoundingClientRect().height || innerHeight;
    film.style.height = `${(total + 1) * unit}px`;
    // the frames are 1920 wide: a sharper canvas than 2x shows nothing more and costs every frame
    const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    shown = -1;
  }
  const target = () => clamp(-film.getBoundingClientRect().top / unit, 0, total);
  const segAt = (p) => plan.find((s) => p < s.end) || plan[plan.length - 1];
  const indexAt = (s, t) => (s.hold != null ? s.hold : Math.round(t * (s.n - 1)));

  // the frame wanted (full, else its preview), else the nearest full one decoded
  const best = (s, i) => s.box.bmps[i] || s.box.lo.bmps[i];
  function frame(s, i) {
    if (best(s, i)) return best(s, i);
    const b = s.box.bmps;
    for (let d = 1; d < s.n; d++) { if (b[i - d]) return b[i - d]; if (b[i + d]) return b[i + d]; }
    return null;
  }
  // cover-fit with a horizontal focus point; narrow screens use their own focus.
  // A tall-crop image stands for its slice of the full frame.
  function fit(img, s, t) {
    const [f0, f1] = W / H > 1.15 ? s.wide : s.focus;
    const [c0, c1] = img.crop || [0, 1];
    const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
    const iw = nw / (c1 - c0), ih = nh, k = Math.max(W / iw, H / ih);
    const w = iw * k, h = ih * k;
    return { x: clamp(W / 2 - lerp(f0, f1, t) * w, W - w, 0), y: (H - h) / 2, w, h, cx: c0 * w, cw: nw * k };
  }
  // between two frames the next one is laid over at the fraction, so the
  // picture moves smoothly although only every other video frame is shipped
  function paint(s, t, alpha) {
    const at = s.hold != null ? s.hold : t * (s.n - 1), i = Math.floor(at), a = at - i;
    const img = frame(s, i);
    if (!img) return false;
    const f = fit(img, s, t);
    cx.globalAlpha = alpha;
    cx.drawImage(img, f.x + f.cx, f.y, f.cw, f.h);
    const nxt = a > 0.04 && img === best(s, i) ? best(s, i + 1) : null;
    if (nxt) { cx.globalAlpha = alpha * a; cx.drawImage(nxt, f.x + f.cx, f.y, f.cw, f.h); }
    cx.globalAlpha = 1;
    return true;
  }

  function render(force) {
    const s = segAt(pos), t = clamp((pos - s.start) / s.len, 0, 1);
    const key = `${s.i}:${Math.round(t * (s.n - 1) * 10)}:${Math.round(t * 200)}`;
    if (!force && key === shown) return;
    // the words follow the scroll even before a frame has arrived (a slow line, a page opened from disk)
    film.querySelectorAll('[data-seg]').forEach((el) => {
      const on = el.dataset.seg.split(' ').includes(s.id) && t >= Number(el.dataset.from || 0) && t <= Number(el.dataset.to || 1);
      el.classList.toggle('on', on);
    });
    listeners.forEach((fn) => fn(pos, s, t));
    if (!paint(s, t, 1)) return;
    shown = key;
    const next = plan[s.i + 1];
    if (s.fade && next && t > 1 - s.fade) paint(next, 0, (t - (1 - s.fade)) / s.fade);
  }

  /* ---------- decoding: a window around the playhead ---------- */
  const AHEAD = 26, BEHIND = 10, KEEP = 64;
  let dir = 1, decodingNow = 0;
  // frames wanted decoded, nearest first: this clip around the playhead, the
  // start of the next clip, the end of the one before
  function wanted() {
    const s = segAt(pos), i = indexAt(s, clamp((pos - s.start) / s.len, 0, 1));
    const out = [];
    const ahead = dir >= 0 ? AHEAD : BEHIND, behind = dir >= 0 ? BEHIND : AHEAD;
    for (let d = 0; d <= Math.max(ahead, behind); d++) {
      if (d <= ahead && i + d < s.n) out.push([s, i + d]);
      if (d && d <= behind && i - d >= 0) out.push([s, i - d]);
    }
    const next = plan[s.i + 1], prev = plan[s.i - 1];
    if (next && i > s.n - ahead) for (let k = 0; k < ahead - (s.n - 1 - i); k++) out.push([next, k]);
    if (prev && i < behind) for (let k = 0; k < behind - i; k++) out.push([prev, prev.n - 1 - k]);
    return out;
  }
  function decode() {
    const want = wanted();
    const keep = new Set(want.map(([s, i]) => `${s.seq}:${i}`));
    for (const [s, i] of want) {
      if (decodingNow >= 3) break;
      const box = s.box;
      if (box.bmps[i]) continue;
      // the full frame once it is in, its preview until then
      const t = box.blobs[i] ? box : !box.lo.bmps[i] && box.lo.blobs[i] ? box.lo : null;
      if (!t || t.decoding.has(i)) continue;
      t.decoding.add(i); decodingNow++;
      const tall = mode === 'tall' && s.tall;
      createImageBitmap(t.blobs[i]).then((bmp) => {
        if (tall) bmp.crop = s.tall;
        if (box !== s.box) { bmp.close(); return; }
        t.bmps[i] = bmp;
        if (t === box && box.lo.bmps[i]) { box.lo.bmps[i].close(); delete box.lo.bmps[i]; }
        shown = -1;
      }, () => {}).finally(() => { t.decoding.delete(i); decodingNow--; });
    }
    // let go of decoded frames far from the playhead
    for (const [tier, cap] of [[(b) => b, KEEP], [(b) => b.lo, KEEP]]) {
      let count = 0;
      for (const box of Object.values(store)) count += tier(box).bmps.reduce((n, b) => n + (b ? 1 : 0), 0);
      if (count <= cap) continue;
      for (const s of plan) {
        const bm = tier(s.box).bmps;
        bm.forEach((b, i) => { if (b && !keep.has(`${s.seq}:${i}`) && count > cap) { b.close(); delete bm[i]; count--; } });
      }
    }
  }

  /* ---------- fetching: nearest clip first, coarse to fine ---------- */
  // the fetch order, clip by clip from the one on screen (then the clips after
  // it, then the ones before), each from the playhead outward: a clip's
  // previews, its every 4th full frame, the next clip's previews, then the
  // rest of its full frames
  function buildOrder() {
    const s = segAt(pos), i = indexAt(s, clamp((pos - s.start) / s.len, 0, 1));
    const segs = [s, ...plan.slice(s.i + 1), ...plan.slice(0, s.i).reverse()];
    const list = [], seen = new Set();
    const add = (g, lo, pass) => {
      if (!g) return;
      const from = g === s ? i : 0;
      const idx = [...Array(g.n).keys()].sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
      for (const k of idx) if (pass(k)) { const key = `${g.seq}:${k}:${lo}`; if (!seen.has(key)) { seen.add(key); list.push([g, k, lo]); } }
    };
    const all = () => true, coarse = (k) => k % 4 === 0;
    segs.forEach((g, n) => { add(g, true, all); add(g, false, coarse); add(segs[n + 1], true, all); add(g, false, all); });
    order = list; orderFor = s.i;
  }
  let fetching = 0;
  function pump() {
    if (!order || segAt(pos).i !== orderFor) buildOrder();
    while (fetching < 6) {
      const item = order.find(([g, k, lo]) => !(lo ? g.box.lo : g.box).asked.has(k));
      if (!item) return;
      const [g, k, lo] = item, box = lo ? g.box.lo : g.box, m = mode;
      box.asked.add(k); fetching++;
      const dirName = (m === 'tall' && g.tall ? 'seq-tall' : 'seq') + (lo ? '-lo' : '');
      fetch(`assets/${dirName}/${g.seq}/${String(k + 1).padStart(3, '0')}.webp`)
        .then((r) => (r.ok ? r.blob() : null)) // a missing frame stays asked: never fetched again
        .then((b) => { if (b && m === mode) box.blobs[k] = b; })
        .catch(() => { setTimeout(() => { box.asked.delete(k); pump(); }, 3000); }) // offline for a moment: try later
        .finally(() => { fetching--; pump(); });
    }
  }

  function tick() {
    const goal = target(), d = goal - pos;
    if (Math.abs(d) > 0.0006) { dir = Math.sign(d); pos += reduce.matches ? d : d * 0.12; }
    else pos = goal;
    decode();
    render();
    if (!film.classList.contains('ready') && shown !== -1) film.classList.add('ready');
    requestAnimationFrame(tick);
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

  addEventListener('resize', () => { const turned = setMode(); layout(); shown = -1; if (turned) pump(); });
  layout();
  pos = target();
  requestAnimationFrame(tick);
  pump();
  // the playhead moved to a clip whose frames are not queued first yet
  setInterval(() => { if (segAt(pos).i !== orderFor) pump(); }, 400);
})();
