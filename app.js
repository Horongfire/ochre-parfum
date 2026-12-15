/* Ochre — one canyon, three bottles. Clicking a bottle plays a pre-rendered
   camera move (WebP frames on a canvas), then the stone panel slides in. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const ORDER = ['mesa', 'arroyo', 'sirocco'];
  const P = {
    mesa:    { name: 'Mesa',    prices: [160, 230], focus: 0.36, thumb: '33% 52%', at: [0.330, 0.715] },
    arroyo:  { name: 'Arroyo',  prices: [145, 210], focus: 0.70, thumb: '73% 52%', at: [0.500, 0.672] },
    sirocco: { name: 'Sirocco', prices: [175, 250], focus: 0.34, thumb: '33% 52%', at: [0.664, 0.700] },
  };
  // frames per camera move in assets/seq/<id>/001.webp…; 0 = no clip yet, a zoom stands in
  const CLIPS = { mesa: 96, arroyo: 96, sirocco: 124 };
  const SIZES = ['50 ml', '100 ml'];
  const PLAY_MS = 2600, BACK_MS = 2000, FADE_MS = 380;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = $('#stage'), cv = $('#canvas'), cx = cv.getContext('2d');
  const dustCv = $('#dust'), dx = dustCv.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const INK = css.getPropertyValue('--color-ink').trim();

  /* ---------- images ---------- */
  const load = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const STILL = {};
  const SEQ = {};
  ORDER.forEach((id) => { SEQ[id] = { n: CLIPS[id], imgs: [], ok: 0 }; });

  async function loadSeq(id) {
    const s = SEQ[id];
    for (let i = 0; i < s.n; i += 8) {
      const batch = [];
      for (let k = i; k < Math.min(i + 8, s.n); k++) {
        batch.push(load(`assets/seq/${id}/${String(k + 1).padStart(3, '0')}.webp`).then((im) => { s.imgs[k] = im; if (im) s.ok++; }));
      }
      await Promise.all(batch);
    }
  }
  const seqReady = (id) => SEQ[id].n > 0 && SEQ[id].ok >= SEQ[id].n * 0.9;

  /* ---------- drawing ---------- */
  let W = 0, H = 0, DPR = 1;
  function size() {
    const r = cv.getBoundingClientRect();
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    [cv, dustCv].forEach((c) => { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); });
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    dx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  // cover-fit with a horizontal focus point (0..1 of the image width)
  function fit(img, focus, zoom = 1, zx = 0.5, zy = 0.5) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const s = Math.max(W / iw, H / ih) * zoom;
    const dw = iw * s, dh = ih * s;
    let x = W / 2 - focus * dw;
    x = Math.min(0, Math.max(W - dw, x));
    let y = (H - dh) / 2;
    if (zoom !== 1) { // zoom toward an image point
      const base = Math.max(W / iw, H / ih);
      const bx = Math.min(0, Math.max(W - iw * base, W / 2 - focus * iw * base));
      const by = (H - ih * base) / 2;
      const px = bx + zx * iw * base, py = by + zy * ih * base;
      x = px - zx * dw; y = py - zy * dh;
    }
    return { x, y, w: dw, h: dh };
  }
  function paint(img, focus, alpha = 1, zoom, zx, zy) {
    if (!img) return;
    const f = fit(img, focus, zoom, zx, zy);
    cx.globalAlpha = alpha;
    cx.drawImage(img, f.x, f.y, f.w, f.h);
    cx.globalAlpha = 1;
  }

  const view = { mode: 'overview', id: null, busy: false };
  function redraw() {
    if (view.mode === 'overview') paint(STILL.wide, 0.5);
    else paint(STILL[view.id], P[view.id].focus);
    placeSpots();
  }
  function placeSpots() {
    if (!STILL.wide) return;
    const f = fit(STILL.wide, 0.5);
    $$('.spot').forEach((b) => {
      const [ax, ay] = P[b.dataset.go].at;
      b.style.setProperty('--px', `${f.x + ax * f.w}px`);
      b.style.setProperty('--py', `${f.y + ay * f.h}px`);
    });
  }

  /* ---------- camera moves ---------- */
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  function tween(ms, step) {
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        step(t);
        if (t < 1) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
  }
  function frameAt(id, i) {
    const s = SEQ[id];
    for (let d = 0; d < s.n; d++) { // nearest loaded frame
      if (s.imgs[i - d]) return s.imgs[i - d];
      if (s.imgs[i + d]) return s.imgs[i + d];
    }
    return null;
  }

  async function moveIn(id) {
    const p = P[id];
    if (reduce.matches) {
      await tween(FADE_MS, (t) => { paint(STILL.wide, 0.5); paint(STILL[id], p.focus, t); });
      return;
    }
    if (seqReady(id)) {
      const n = SEQ[id].n;
      await tween(PLAY_MS, (t) => paint(frameAt(id, Math.round(t * (n - 1))), lerp(0.5, p.focus, ease(t))));
      await tween(FADE_MS, (t) => { paint(frameAt(id, n - 1), p.focus); paint(STILL[id], p.focus, t); });
      return;
    }
    // no clip yet: push into the photograph, then dissolve into the close-up
    await tween(1500, (t) => {
      const e = ease(t);
      paint(STILL.wide, 0.5, 1, lerp(1, 2.4, e), p.at[0], p.at[1]);
      if (t > 0.55) paint(STILL[id], p.focus, (t - 0.55) / 0.45);
    });
  }
  async function moveOut(id, fast = false) {
    const p = P[id];
    if (reduce.matches) {
      await tween(FADE_MS, (t) => { paint(STILL[id], p.focus); paint(STILL.wide, 0.5, t); });
      return;
    }
    if (seqReady(id)) {
      const n = SEQ[id].n;
      await tween(fast ? 1100 : BACK_MS, (t) => paint(frameAt(id, Math.round((1 - t) * (n - 1))), lerp(p.focus, 0.5, ease(t))));
      paint(STILL.wide, 0.5);
      return;
    }
    await tween(1200, (t) => {
      const e = ease(t);
      paint(STILL.wide, 0.5, 1, lerp(2.4, 1, e), p.at[0], p.at[1]);
      if (t < 0.45) paint(STILL[id], p.focus, 1 - t / 0.45);
    });
  }

  /* ---------- state ---------- */
  const slab = (id) => $(`#p-${id}`);
  function markNav(id) { $$('.bar-link').forEach((b) => b.setAttribute('aria-current', String(b.dataset.go === id))); }
  function setHash(id) { try { history.replaceState(null, '', id ? `#${id}` : location.pathname); } catch (e) { /* file:// */ } }

  async function open(id, { instant = false } = {}) {
    if (view.busy || !P[id] || !STILL[id]) return;
    if (view.mode === 'detail' && view.id === id) return;
    view.busy = true;
    if (view.mode === 'detail') { await close({ keepBusy: true, fast: true }); }
    stage.classList.add('away');
    markNav(id);
    if (instant) paint(STILL[id], P[id].focus); else await moveIn(id);
    view.mode = 'detail'; view.id = id;
    const s = slab(id);
    s.classList.add('on');
    s.removeAttribute('inert');
    setHash(id);
    view.busy = false;
    if (!instant) s.querySelector('.slab-name').focus({ preventScroll: true });
  }
  async function close({ keepBusy = false, fast = false } = {}) {
    if (view.mode !== 'detail') return;
    if (!keepBusy) { if (view.busy) return; view.busy = true; }
    const id = view.id;
    const s = slab(id);
    s.classList.remove('on');
    s.setAttribute('inert', '');
    markNav(null);
    await moveOut(id, fast);
    view.mode = 'overview'; view.id = null;
    if (!keepBusy) {
      stage.classList.remove('away');
      setHash(null);
      view.busy = false;
      const spot = $(`.spot[data-go="${id}"]`);
      if (spot && matchMedia('(hover: hover)').matches) spot.focus({ preventScroll: true });
    }
  }
  function step(d) {
    if (view.mode !== 'detail') return;
    const i = ORDER.indexOf(view.id);
    open(ORDER[(i + d + ORDER.length) % ORDER.length]);
  }

  /* ---------- bag ---------- */
  let bag = [];
  try { bag = JSON.parse(localStorage.getItem('ochre-bag') || '[]').filter((x) => P[x.id]); } catch (e) { bag = []; }
  const save = () => { try { localStorage.setItem('ochre-bag', JSON.stringify(bag)); } catch (e) { /* private mode */ } };
  const bagEl = $('#bag'), bagBtn = $('#bagBtn');

  function renderBag() {
    const count = bag.reduce((a, x) => a + x.q, 0);
    $('#bagCount').textContent = count;
    $('#bagEmpty').hidden = bag.length > 0;
    $('#bagList').innerHTML = bag.map((x, i) => `
      <li>
        <span class="bag-thumb" style="background-image:url(assets/${x.id}.webp);background-position:${P[x.id].thumb}" aria-hidden="true"></span>
        <span><span class="bag-item-name">${P[x.id].name}</span><br><span class="bag-item-meta">Extrait de parfum, ${SIZES[x.size]}</span>
          <span class="bag-qty"><button type="button" data-q="${i}" data-d="-1" aria-label="One fewer ${P[x.id].name}">−</button><span class="num">${x.q}</span><button type="button" data-q="${i}" data-d="1" aria-label="One more ${P[x.id].name}">+</button></span></span>
        <span class="num">$${P[x.id].prices[x.size] * x.q}</span>
      </li>`).join('');
    $('#bagTotal').textContent = `$${bag.reduce((a, x) => a + P[x.id].prices[x.size] * x.q, 0)}`;
  }
  function openBag(show) {
    if (show) {
      bagEl.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => bagEl.classList.add('open')));
      bagBtn.setAttribute('aria-expanded', 'true');
      $('#bagClose').focus({ preventScroll: true });
    } else {
      bagEl.classList.remove('open');
      bagBtn.setAttribute('aria-expanded', 'false');
      setTimeout(() => { if (!bagEl.classList.contains('open')) bagEl.hidden = true; }, 450);
    }
  }
  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function add(id, btn) {
    const size = Number(($(`input[name="size-${id}"]:checked`) || {}).value || 1);
    const hit = bag.find((x) => x.id === id && x.size === size);
    if (hit) hit.q++; else bag.push({ id, size, q: 1 });
    save();
    const done = () => {
      renderBag();
      const c = $('#bagCount'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
      toast(`${P[id].name}, ${SIZES[size]}, added to your bag`);
    };
    const label = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.classList.add('done'); btn.textContent = 'Added';
    setTimeout(() => { btn.classList.remove('done'); btn.textContent = label; }, 1600);
    if (reduce.matches) { done(); return; }
    const a = btn.getBoundingClientRect(), b = bagBtn.getBoundingClientRect();
    const f = document.createElement('span');
    f.className = 'fly';
    f.style.backgroundImage = `url(assets/${id}.webp)`;
    f.style.backgroundPosition = P[id].thumb;
    f.style.left = `${a.left + a.width / 2 - 28}px`;
    f.style.top = `${a.top + a.height / 2 - 28}px`;
    document.body.appendChild(f);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.25)`;
      f.style.opacity = '0.2';
    }));
    setTimeout(() => { f.remove(); done(); }, 720);
  }

  /* ---------- dust in the sunbeam ---------- */
  const motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 1.6, v: 0.004 + Math.random() * 0.012, p: Math.random() * 6.28 }));
  let last = 0;
  function dust(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    dx.clearRect(0, 0, W, H);
    if (!document.hidden) {
      dx.fillStyle = INK;
      for (const m of motes) {
        m.y -= m.v * dt * 4; m.x += Math.sin(now / 2400 + m.p) * 0.00025;
        if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
        const beam = Math.exp(-Math.pow((m.x - 0.55 + (1 - m.y) * 0.08) / 0.16, 2)); // brighter inside the shaft of light
        dx.globalAlpha = 0.08 + beam * 0.45;
        dx.beginPath(); dx.arc(m.x * W, m.y * H, m.r, 0, 6.283); dx.fill();
      }
      dx.globalAlpha = 1;
    }
    if (!reduce.matches) requestAnimationFrame(dust);
  }

  /* ---------- wiring ---------- */
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); open(go.dataset.go); return; }
    if (e.target.closest('[data-back]')) { close(); return; }
    const st = e.target.closest('[data-step]');
    if (st) { step(Number(st.dataset.step)); return; }
    const ad = e.target.closest('[data-add]');
    if (ad) { add(ad.dataset.add, ad); return; }
    const q = e.target.closest('[data-q]');
    if (q) {
      const it = bag[Number(q.dataset.q)];
      it.q += Number(q.dataset.d);
      if (it.q < 1) bag.splice(bag.indexOf(it), 1);
      save(); renderBag(); return;
    }
    if (e.target.closest('.wordmark')) { e.preventDefault(); if (bagEl.classList.contains('open')) openBag(false); close(); }
  });
  bagBtn.addEventListener('click', () => openBag(!bagEl.classList.contains('open')));
  $('#bagClose').addEventListener('click', () => { openBag(false); bagBtn.focus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (bagEl.classList.contains('open')) { openBag(false); bagBtn.focus(); } else close(); }
    if (view.mode === 'detail' && !bagEl.classList.contains('open') && !e.target.closest('input')) {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    }
  });
  $$('.slab').forEach((s) => { s.setAttribute('inert', ''); s.querySelector('.slab-name').tabIndex = -1; });
  addEventListener('resize', () => { size(); redraw(); });
  // a panel left open should not float over the rest of the page
  new IntersectionObserver(([e]) => { if (!e.isIntersecting && view.mode === 'detail' && !view.busy) close(); }, { threshold: 0.35 }).observe(stage);

  /* ---------- boot ---------- */
  (async () => {
    size();
    renderBag();
    STILL.wide = await load('assets/wide.webp');
    if (!STILL.wide) return;
    paint(STILL.wide, 0.5);
    placeSpots();
    stage.classList.add('ready');
    if (!reduce.matches) requestAnimationFrame(dust);
    const stills = await Promise.all(ORDER.map((id) => load(`assets/${id}.webp`)));
    ORDER.forEach((id, i) => { STILL[id] = stills[i]; });
    const start = location.hash.slice(1);
    if (P[start]) open(start, { instant: true });
    for (const id of ORDER) if (SEQ[id].n) await loadSeq(id);
  })();
})();
