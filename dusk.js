/* OCHRE, Mesa after sunset: the last frame of the Mesa film, live. As you
   scroll, the sun goes behind the horizon, the shadow climbs the mesa, the sky
   turns from copper to a clear night, and the one thing still warm is the
   perfume: it starts to glow from inside, lights the ledge, shakes the air
   above the stone and sends up sparks. Two photographs of the same view (day
   and night) and a mask (red: how near, green: the glass, blue: the sky) are
   mixed here; the film under it already waits on the night one. Scrolling back
   brings the sun up again. */
(() => {
  const stage = document.querySelector('.film-stage');
  if (!stage || !window.film) return;
  const cv = document.createElement('canvas');
  cv.className = 'sand-canvas'; cv.setAttribute('aria-hidden', 'true');
  stage.querySelector('.film-canvas').after(cv);
  const o2 = { antialias: false, alpha: true, premultipliedAlpha: true }, gl2 = cv.getContext('webgl2', o2), gl = gl2 || cv.getContext('webgl', o2);
  if (!gl) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const FS = `precision highp float;
    uniform sampler2D day, night, mask; uniform vec4 box; uniform vec2 res, tilt; uniform float q, t, alpha;
    const vec2 B = vec2(.196, .735); // the heart of the bottle
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    float ss(float a, float b, float x){ x = clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
    float L(vec3 c){ return dot(c, vec3(.3,.55,.15)); }
    void main(){
      vec2 s = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
      vec2 u = (s - box.xy) / box.zw, a = vec2(1.7778, 1.);
      float live = ss(.0, .12, q) * (1. - ss(.9, 1., q)); // at both ends it is exactly the film
      // looking around: near things move more than the mesa
      u += tilt * (texture2D(mask, u).r - .12) * .010 * live;
      vec3 m = texture2D(mask, u).rgb;
      float glow = ss(.30, .78, q), beat = 1. + .07 * sin(t*1.9) + .05 * sin(t*3.1 + 1.);
      // hot air: rises from the ledge round the bottle and bends what is behind it
      vec2 d = (u - B) * a; float near = exp(-d.x*d.x*38.) * ss(.10, -.02, d.y) * ss(-.62, -.06, d.y);
      vec2 w = vec2(n(vec2(u.x*46., u.y*24. + t*1.7)), n(vec2(u.x*40. + 7., u.y*22. + t*1.9))) - .5;
      vec2 v = u + w * vec2(.0075, .0045) * near * (1. - m.g) * (1. - ss(.25,.5,m.r)) * live * (.35 + glow);
      // the sun goes down behind the land: the sky slides, the land stays
      float drop = ss(0., .42, q) * .062;
      vec3 dc = texture2D(day, v).rgb, sky = texture2D(day, v - vec2(0., drop)).rgb;
      dc = mix(dc, sky, m.b * texture2D(mask, v - vec2(0., drop)).b * ss(0., .07, v.y - drop));
      vec2 sun = vec2(.204, .306 + drop);
      float low = ss(.05, .5, q);
      // last light: redder, darker, and the shadow climbs from the valley to the rim
      float climb = ss(-.12, .12, (u.y - mix(1.05, .10, ss(.10, .55, q))) + (n(u*vec2(9.,5.)) - .5) * .10);
      vec3 dusk = dc * mix(vec3(1.), vec3(.86, .56, .56), low);
      dusk = mix(dusk, dusk * vec3(.42, .36, .60), climb * (1. - m.b));
      dusk += m.b * vec3(.15, .04, .05) * exp(-dot((u - sun)*a, (u - sun)*a) * 9.) * low * (1. - ss(.5, .9, q));
      // the night comes over the sky from the far side, over the land after the shadow
      float far = length((u - vec2(.12, .36)) * a);
      float order = mix(.52 - u.y*.22 + .10*(1. - m.r), 1.05 - far*.62, m.b);
      float N = ss(-.17, .17, q*1.34 - .06 - order + (n(u*6.) - .5)*.10);
      vec3 nc = texture2D(night, v).rgb;
      // its lamplight is in the picture: hold it back until the perfume wakes
      float warm = clamp((nc.r - nc.b) * 2.6, 0., 1.) * ss(.80, .10, length(d*vec2(.9,1.1))) * (1. - m.b);
      vec3 cold = mix(nc, mix(vec3(L(nc)) * vec3(.32, .33, .44), nc * vec3(.42, .36, .34), .35 + .65 * m.g), warm);
      nc = mix(cold, nc, mix(clamp(glow*beat, 0., 1.08), 1., ss(.9, 1., q)));
      // stars breathe
      float st = L(nc) - L(texture2D(night, v, 2.5).rgb), id = h(floor(u*vec2(240.,135.)));
      nc *= 1. + m.b * ss(.03,.16,st) * (.8*sin(t*(1.+id*3.)+id*40.)) * live;
      vec3 c = mix(dusk, nc, N);
      // the glass
      float core = m.g * exp(-dot(d*vec2(1.,.8), d*vec2(1.,.8)) * 60.);
      c += (vec3(1., .46, .10) * core * .30 + vec3(1., .42, .12) * exp(-length(d)*5.2) * .22 * (1. - m.b*.55)) * glow * beat * live;
      c += vec3(1.,.5,.16) * m.g * L(c) * .22 * glow * live;
      // sparks
      for (int i = 0; i < 26; i++) {
        float k = float(i), r1 = h(vec2(k, 1.7)), r2 = h(vec2(k, 9.1)), r3 = h(vec2(k, 4.4));
        float life = fract(t * (.085 + r1*.09) + r2), y = pow(life, .85);
        vec2 p = B + vec2(.0, .085) + vec2((r3 - .5)*.17 + sin(life*7. + r1*30.)*.018 + life*life*(.10 + r1*.16), -y*(.42 + r2*.34));
        vec2 e = (u - p) * a; float sz = mix(.0021, .0008, life) * (.6 + r1);
        float g = exp(-dot(e,e)/(sz*sz)) + .20*exp(-dot(e,e)/(sz*sz*26.));
        c += mix(vec3(1.,.72,.30), vec3(1.,.28,.07), life) * g * ss(0.,.06,life) * (1.-ss(.55,1.,life)) * (.65+.35*sin(t*9.+k*3.)) * glow * live * 1.5;
      }
      gl_FragColor = vec4(clamp(c, 0., 1.) * alpha, alpha);
    }`;
  const sh = (k, s) => { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; for (const k of ['box', 'res', 'tilt', 'q', 't', 'alpha', 'day', 'night', 'mask']) U[k] = gl.getUniformLocation(pr, k);

  /* ---------- pictures: fetched when the Mesa chapter begins ---------- */
  let ready = false, asked = false;
  async function load() {
    if (asked) return; asked = true;
    const names = ['assets/seq/mesa-world/061.webp', 'assets/seq/mesa-dusk/001.webp', 'assets/mesa-mask.webp'];
    try {
      const pics = await Promise.all(names.map((u) => fetch(u).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))));
      const pot = (v) => 2 ** Math.round(Math.log2(v));
      pics.forEach((im, i) => {
        // WebGL 1 only builds the small sizes (the stars need them) for power-of-two pictures
        const c = document.createElement('canvas'); c.width = gl2 ? im.width : Math.min(pot(im.width), 2048); c.height = gl2 ? im.height : Math.min(pot(im.height), 1024); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close();
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
        gl.uniform1i(U[['day', 'night', 'mask'][i]], i);
      });
      ready = true;
    } catch (e) { console.warn('dusk', e); }
  }

  let q = -1, on = false, running = false, mx = 0, my = 0, sx = 0, sy = 0;
  stage.addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  window.film.on((pos, s, t) => {
    if (s.id === 'mesa' || s.id === 'mesa-world') load();
    q = s.id === 'mesa-dusk' ? t : -1;
    on = q >= 0 && ready;
    cv.classList.toggle('on', on);
    if (on && !running) { running = true; requestAnimationFrame(frame); }
  });

  // a slower machine gets a slightly softer picture instead of a slower one
  let scale = Math.min(devicePixelRatio || 1, 1.5), last = 0, slow = 0;
  function frame(now) {
    if (!on) { running = false; return; }
    const ms = now - last; last = now;
    if (ms < 250) { slow = ms > 21 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 14 && scale > 0.6) { scale *= 0.82; slow = 0; } }
    const W = stage.clientWidth, H = stage.clientHeight, w = Math.round(W * scale), h = Math.round(H * scale);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    const f = window.film.fit('mesa-dusk', { naturalWidth: 1920, naturalHeight: 1080 });
    sx += (mx - sx) * 0.05; sy += (my - sy) * 0.05;
    gl.uniform4f(U.box, f.x * scale, f.y * scale, f.w * scale, f.h * scale); gl.uniform2f(U.res, w, h);
    gl.uniform2f(U.tilt, still.matches ? 0 : sx, still.matches ? 0 : sy);
    const p = clamp(q / 0.8, 0, 1); // the last fifth belongs to the fade into the next chapter
    gl.uniform1f(U.q, p); gl.uniform1f(U.t, still.matches ? 2 : now / 1000); gl.uniform1f(U.alpha, clamp((0.86 - q) / 0.05, 0, 1));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
})();
