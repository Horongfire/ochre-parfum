/* OCHRE, the Sirocco gone: at the end of the storm the flask turns to sand and
   the wind takes it. The flask is drawn as points sampled from the last storm
   frame, laid exactly over it; the film underneath has already switched to a
   plate of the same frame without the flask, so whatever the wind lifts away
   uncovers only canyon. The windward side goes first, grains fly downwind,
   lose the amber of the glass and become sand. Scrolling back rebuilds it,
   and the pointer pushes the grains. */
(() => {
  const stage = document.querySelector('.film-stage');
  if (!stage || !window.film) return;
  const cv = document.createElement('canvas');
  cv.className = 'sand-canvas';
  cv.setAttribute('aria-hidden', 'true');
  stage.querySelector('.film-canvas').after(cv);
  const gl = cv.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

  // the flask in the full 1920 x 1080 frame: cap, collar and the round body
  const FW = 1920, FH = 1080, BOX = { x0: 418, x1: 850, y0: 330, y1: 897 };
  const inFlask = (x, y) => (x >= 558 && x <= 714 && y >= 332 && y <= 496) || (x >= 570 && x <= 705 && y >= 482 && y <= 510) ||
    (y <= 896 && ((x - 634) / 214) ** 2 + ((y - 690) / 204) ** 2 <= 1);
  const SAND = [0.86, 0.56, 0.31];
  const GRAINS = 2200; // loose sand blowing through the frame while it goes

  const vs = `attribute vec3 p; attribute vec3 c; uniform vec2 res; uniform float size;
    varying vec3 vc; varying float vf;
    void main(){ vc = c; vf = p.z;
      gl_Position = vec4(p.x / res.x * 2. - 1., 1. - p.y / res.y * 2., 0., 1.);
      gl_PointSize = size * (1. - p.z * 0.45); }`;
  const fs = `precision mediump float; varying vec3 vc; varying float vf; uniform float alpha;
    void main(){ float d = length(gl_PointCoord - 0.5);
      float a = mix(1., smoothstep(0.5, 0.1, d), clamp(vf * 3., 0., 1.)) * (1. - vf * 0.35) * alpha;
      if (a < 0.01) discard;
      // grains lose the glass colour and take the colour of the sand
      gl_FragColor = vec4(mix(vc, vec3(${SAND.join(',')}), smoothstep(0.15, 0.9, vf) * 0.75), a); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const U = (n) => gl.getUniformLocation(prog, n);
  const posBuf = gl.createBuffer(), colBuf = gl.createBuffer();
  const aP = gl.getAttribLocation(prog, 'p'), aC = gl.getAttribLocation(prog, 'c');

  let src = null, N = 0, home, pos, vel, par, gpu, W = 0, H = 0, step = 3, k = 1;
  // the frame's cover fit, the same as the film's: wide screens centre it, narrow ones hold the flask
  function fit() {
    k = Math.max(W / FW, H / FH);
    const w = FW * k, f = W / H > 1.15 ? 0.5 : 0.34;
    return { x: clamp(W / 2 - f * w, W - w, 0), y: (H - FH * k) / 2 };
  }

  function build() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    const o = fit();
    step = Math.max(2.1 / k, Math.sqrt(150000 / 32000));
    const px = src.data;
    const H0 = [], C0 = [], P0 = [];
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let y = BOX.y0; y <= BOX.y1; y += step) {
      for (let x = BOX.x0; x <= BOX.x1; x += step) {
        if (!inFlask(x, y)) continue;
        const i = ((y | 0) * FW + (x | 0)) * 4;
        H0.push(o.x + x * k, o.y + y * k);
        C0.push(px[i], px[i + 1], px[i + 2]);
        // the windward (left) side and the top go first, with a ragged front
        const g = ((x - BOX.x0) / (BOX.x1 - BOX.x0)) * 0.72 + ((y - BOX.y0) / (BOX.y1 - BOX.y0)) * 0.18 + rnd() * 0.16;
        P0.push(0.06 + g * 0.5, 0.55 + rnd() * 0.6, rnd() - 0.35, rnd() * 6.283);
      }
    }
    const flask = H0.length / 2;
    // loose grains: start anywhere upwind, colour of the storm
    for (let i = 0; i < GRAINS; i++) {
      H0.push(rnd() * W, rnd() * H);
      const t = 0.7 + rnd() * 0.3;
      C0.push(SAND[0] * 255 * t, SAND[1] * 255 * t, SAND[2] * 255 * t);
      P0.push(-1, 0.6 + rnd() * 0.8, rnd() - 0.5, rnd() * 6.283);
    }
    N = H0.length / 2;
    home = new Float32Array(H0); pos = new Float32Array(home); vel = new Float32Array(N * 2);
    par = new Float32Array(P0); gpu = new Float32Array(N * 3);
    build.flask = flask;
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(C0), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 3, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.uniform2f(U('res'), W, H);
    gl.uniform1f(U('size'), (step * k + 0.8) * dpr);
  }

  let mx = -1e4, my = -1e4, mpow = 0;
  stage.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; mpow = 1; });
  stage.addEventListener('pointerleave', () => { mpow = 0; });

  // where the film is: -1 off, 0 the flask whole, up to 1 all of it gone
  let q = -1, wantRun = false, running = false, last = 0;
  window.film.on((pos, s, t) => {
    q = s.id === 'sirocco-world' && t > 0.985 ? 0 : s.id === 'sirocco-gone' ? t : -1;
    wantRun = q >= 0 && !!src;
    cv.classList.toggle('on', wantRun);
    if (wantRun && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  });

  function frame(now) {
    if (!wantRun) { running = false; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    const t = reduce.matches ? 0 : now / 1000, F = build.flask;
    const R = Math.max(W, H) * 0.08;
    mpow *= reduce.matches ? 0 : 0.95;
    const gust = ss(0.04, 0.3, q) * (1 - ss(0.8, 1, q));
    for (let i = 0; i < N; i++) {
      const j = i * 2, a = i * 4, hx = home[j], hy = home[j + 1];
      let tx, ty, look;
      if (i < F) {
        const Ti = par[a], e = Math.pow(clamp((q - Ti) / 0.32, 0, 1.6), 1.35);
        const free = ss(Ti, Ti + 0.05, q);
        // downwind: right and a little up, the streamers curling as they go
        tx = hx + e * W * 0.95 * par[a + 1] + e * 40 * Math.sin(hy * 0.02 + t * 2 + par[a + 3]);
        ty = hy - e * H * 0.22 * (par[a + 2] + 0.3) + e * 26 * Math.cos(hx * 0.017 + t * 1.6 + par[a + 3]);
        look = free * Math.min(0.3 + e * 0.5, 1);
      } else {
        // a loose grain crossing the frame with the wind, wrapping round
        const sp = par[a + 1] * W * 0.9;
        tx = ((hx + t * sp + q * W * 2 * par[a + 1]) % (W + 60)) - 30;
        ty = hy + par[a + 2] * 30 + Math.sin(t * 1.3 + par[a + 3]) * 12 - (tx / W) * H * 0.08;
        look = 0.85;
        pos[j] = tx; pos[j + 1] = ty;
        gpu[i * 3] = tx; gpu[i * 3 + 1] = ty; gpu[i * 3 + 2] = look;
        continue;
      }
      let vx = vel[j] + (tx - pos[j]) * 0.08, vy = vel[j + 1] + (ty - pos[j + 1]) * 0.08;
      if (mpow > 0.02) {
        const dx = pos[j] - mx, dy = pos[j + 1] - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) { const d = Math.sqrt(d2) + 0.001, f = (1 - d / R) * 6 * mpow; vx += dx / d * f; vy += dy / d * f; }
      }
      vx *= 0.8; vy *= 0.8;
      vel[j] = vx; vel[j + 1] = vy; pos[j] += vx; pos[j + 1] += vy;
      const shove = Math.min(Math.hypot(pos[j] - tx, pos[j + 1] - ty) / 40, 1);
      gpu[i * 3] = pos[j]; gpu[i * 3 + 1] = pos[j + 1]; gpu[i * 3 + 2] = Math.max(look, shove * 0.6);
    }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, gpu, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
    // the flask first, then the loose grains faded with the gust
    gl.uniform1f(U('alpha'), 1);
    gl.drawArrays(gl.POINTS, 0, F);
    if (gust > 0.01) { gl.uniform1f(U('alpha'), gust * 0.55); gl.drawArrays(gl.POINTS, F, N - F); }
    requestAnimationFrame(frame);
  }

  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = FW; c.height = FH;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, FW, FH);
    src = x.getImageData(0, 0, FW, FH);
    build();
    let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(build, 120); }).observe(cv);
  };
  img.src = 'assets/seq/sirocco-world/061.webp';
})();
