/* Ochre — buttons that travel through the film, hotspots on the canyon floor,
   and the bag. The film itself lives in film.js. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const P = {
    mesa:    { name: 'Mesa',    prices: [160, 230], thumb: '33% 52%' },
    arroyo:  { name: 'Arroyo',  prices: [145, 210], thumb: '73% 52%' },
    sirocco: { name: 'Sirocco', prices: [175, 250], thumb: '33% 52%' },
  };
  const SIZES = ['50 ml', '100 ml'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- travelling through the film ---------- */
  // a perfume button walks the camera up to that bottle; "pick" returns to the three
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (!go || !window.film) return;
    e.preventDefault();
    const id = go.dataset.go;
    window.film.jump(id, id === 'pick' ? 0.3 : 0);
  });

  // keep the hotspots over the bottles whatever the screen shape
  function placeSpots() {
    if (!window.film) return;
    const f = window.film.fit('pick', { naturalWidth: 1280, naturalHeight: 720 });
    if (!f) return;
    $$('.spot').forEach((b) => {
      const [ax, ay] = b.dataset.at.split(',').map(Number);
      b.style.setProperty('--px', `${f.x + ax * f.w}px`);
      b.style.setProperty('--py', `${f.y + ay * f.h}px`);
    });
  }
  addEventListener('resize', placeSpots);
  addEventListener('load', placeSpots);

  /* ---------- bag ---------- */
  let bag = [];
  try { bag = JSON.parse(localStorage.getItem('ochre-bag') || '[]').filter((x) => P[x.id]); } catch (e) { bag = []; }
  const save = () => { try { localStorage.setItem('ochre-bag', JSON.stringify(bag)); } catch (e) { /* private mode */ } };
  const bagEl = $('#bag'), bagBtn = $('#bagBtn');

  function renderBag() {
    $('#bagCount').textContent = bag.reduce((a, x) => a + x.q, 0);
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
    const size = Number(($(`input[name="size-${id}"]:checked`) || {}).value ?? 1);
    const hit = bag.find((x) => x.id === id && x.size === size);
    if (hit) hit.q++; else bag.push({ id, size, q: 1 });
    save();
    const label = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.classList.add('done'); btn.textContent = 'Added';
    setTimeout(() => { btn.classList.remove('done'); btn.textContent = label; }, 1600);
    const done = () => {
      renderBag();
      const c = $('#bagCount'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
      toast(`${P[id].name}, ${SIZES[size]}, added to your bag`);
    };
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

  document.addEventListener('click', (e) => {
    const ad = e.target.closest('[data-add]');
    if (ad) { add(ad.dataset.add, ad); return; }
    const q = e.target.closest('[data-q]');
    if (q) {
      const it = bag[Number(q.dataset.q)];
      it.q += Number(q.dataset.d);
      if (it.q < 1) bag.splice(bag.indexOf(it), 1);
      save(); renderBag();
    }
  });
  bagBtn.addEventListener('click', () => openBag(!bagEl.classList.contains('open')));
  $('#bagClose').addEventListener('click', () => { openBag(false); bagBtn.focus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bagEl.classList.contains('open')) { openBag(false); bagBtn.focus(); } });

  renderBag();
  placeSpots();
})();
