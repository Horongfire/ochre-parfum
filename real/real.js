/* real.js: what a camera does to light, for the scroll films that are drawn live.
   The film draws in linear light with no ceiling; this turns it into a photograph:
   contact shadow, depth of field, bloom, a film curve, grain. */
import * as THREE from 'three';
const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const target = (w, h, o = {}) => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o }); t.texture.colorSpace = THREE.NoColorSpace; return t; };
const pass = (fs, un, defines) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false });
const DEPTH = `uniform sampler2D dep; uniform vec2 nf; float zed(vec2 p){ float z = texture2D(dep, p).x * 2. - 1.; return 2. * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }`;
export class Real {
  constructor(renderer, { samples = 4, ao = 1, dof = 1, levels = 6 } = {}) {
    this.r = renderer; this.o = { samples, ao, dof, levels }; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    const t = (v = null) => ({ value: v }), px = { value: new THREE.Vector2() }, nf = { value: new THREE.Vector2(.1, 1000) }, dep = t(), foc = { value: 10 }, ap = { value: 0 }, tan = { value: new THREE.Vector2() }, maxC = { value: 12 };
    Object.assign(this, { px, nf, dep, foc, ap, tan, maxC });
    this.mAO = pass(`${DEPTH} varying vec2 u; uniform vec2 px, tan2; uniform float rad;
      vec3 P(vec2 p){ float z = zed(p); return vec3((p * 2. - 1.) * tan2 * z, -z); }
      void main(){ vec3 c = P(u), a = P(u + vec2(px.x, 0.)) - c, b = c - P(u - vec2(px.x, 0.)), d = P(u + vec2(0., px.y)) - c, e = c - P(u - vec2(0., px.y)); vec3 dx = abs(a.z) < abs(b.z) ? a : b, dy = abs(d.z) < abs(e.z) ? d : e; vec3 n = normalize(cross(dx, dy)); float R = rad * -c.z, h = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, o = 0.;
        for (int i = 0; i < 12; i++) { float k = (float(i) + .5) / 12., g = float(i) * 2.399963 + h; vec2 q = u + vec2(cos(g), sin(g)) * k * rad * .5 / tan2; vec3 v = P(q) - c; float l = dot(v, v), t = max(dot(v, n) / sqrt(l + 1e-6) - .06, 0.); o += t * R * R / (R * R + l * 2.5); }
        gl_FragColor = vec4(clamp(1. - o / 12. * 2.1, 0., 1.), -c.z, 0., 1.); }`, { dep, nf, px, tan2: tan, rad: { value: .055 } });
    this.mAOb = pass(`uniform sampler2D a; uniform vec2 px; varying vec2 u; void main(){ vec2 c = texture2D(a, u).xy; float s = 0., w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 t = texture2D(a, u + (vec2(x, y) + .5) * px).xy; float k = exp(-abs(t.y - c.y) / (c.y * .02 + .001)); s += t.x * k; w += k; } gl_FragColor = vec4(w > 0. ? s / w : c.x, c.y, 0., 1.); }`, { a: t(), px });
    this.mC = pass(`${DEPTH} uniform sampler2D tex; uniform float foc, ap, maxC; varying vec2 u; void main(){ float z = zed(u); float k = clamp(ap * (1. - foc / z), -maxC, maxC); gl_FragColor = vec4(min(texture2D(tex, u).rgb, vec3(14.)), k); }`, { dep, nf, tex: t(), foc, ap, maxC });
    this.mD = pass(`uniform sampler2D tex; uniform vec2 px; uniform float maxC; varying vec2 u; void main(){ vec4 c = texture2D(tex, u); vec3 s = c.rgb; float w = 1., near = 0., h = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
      for (int i = 1; i < 44; i++) { float r = sqrt(float(i) / 44.) * maxC, g = float(i) * 2.399963 + h; vec4 t = texture2D(tex, u + vec2(cos(g), sin(g)) * r * px); float z = abs(t.a); if (t.a > c.a) z = min(z, abs(c.a) * 1.6); float m = smoothstep(r - 1.2, r + 1.2, z); s += mix(s / w, t.rgb, m); w += 1.; near = max(near, t.a < 0. ? m * smoothstep(.6, 2., -t.a) : 0.); }
      gl_FragColor = vec4(s / w, max(smoothstep(.4, 1.5, abs(c.a)), near * .9)); }`, { tex: t(), px, maxC });
    this.mDn = pass(`uniform sampler2D tex; uniform vec2 px; uniform float first; varying vec2 u; void main(){ vec3 s = vec3(0.); float w = 0.; for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) { vec3 t = texture2D(tex, u + (vec2(x, y) - .5) * px * 1.0).rgb; float k = (x == 0 || x == 1 ? 3. : 1.) * (y == 0 || y == 1 ? 3. : 1.); if (first > .5) k /= 1. + max(t.r, max(t.g, t.b)); s += t * k; w += k; } gl_FragColor = vec4(max(s / w, 0.), 1.); }`, { tex: t(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = pass(`uniform sampler2D tex, low; uniform vec2 px; uniform float k; varying vec2 u; void main(){ vec3 s = texture2D(low, u).rgb * 4.; s += (texture2D(low, u + vec2(px.x, 0.)).rgb + texture2D(low, u - vec2(px.x, 0.)).rgb + texture2D(low, u + vec2(0., px.y)).rgb + texture2D(low, u - vec2(0., px.y)).rgb) * 2.; s += texture2D(low, u + px).rgb + texture2D(low, u - px).rgb + texture2D(low, u + vec2(px.x, -px.y)).rgb + texture2D(low, u + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(mix(texture2D(tex, u).rgb, s / 16., k), 1.); }`, { tex: t(), low: t(), px: { value: new THREE.Vector2() }, k: { value: .62 } });
    this.end = { exposure: { value: 1 }, bloom: { value: .09 }, aoK: { value: .8 }, vig: { value: .32 }, grain: { value: .024 }, seed: { value: 0 }, sat: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, lift: { value: new THREE.Vector3(0, 0, 0) } };
    this.mE = pass(`uniform sampler2D tex, blo, ao, soft; uniform float exposure, bloom, aoK, vig, grain, seed, sat, hasD, hasA; uniform vec3 tint, lift; uniform vec2 full; varying vec2 u;
      vec3 film(vec3 c){ c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081); return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ vec3 c = texture2D(tex, u).rgb; if (hasD > .5) { vec4 d = texture2D(soft, u); c = mix(c, d.rgb, d.a); } if (hasA > .5) { float a = texture2D(ao, u).x; float l = dot(c, vec3(.3, .5, .2)); c *= mix(1., a, aoK / (1. + l * 1.6)); }
        c = mix(c, texture2D(blo, u).rgb, bloom); vec2 q = (u - .5) * vec2(1., .82); c *= exposure * tint * (1. - vig * smoothstep(.12, .62, dot(q, q) * 2.)); c = film(c * 1.35); c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); float g = dot(c, vec3(.3, .59, .11)); c = mix(vec3(g), c, sat) + lift * (1. - g);
        float n = h(gl_FragCoord.xy + seed * 61.7) + h(gl_FragCoord.xy + seed * 17.3 + 91.) - 1.; c += n * grain * (.35 + .9 * g * (1. - g) * 2.); gl_FragColor = vec4(c, 1.); }`, { ...this.end, tex: t(), blo: t(), ao: t(), soft: t(), hasD: { value: 0 }, hasA: { value: 0 }, full: px });
  }
  size(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (this.w === w && this.h === h) return; this.free(); this.w = w; this.h = h; const o = this.o, hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.main = target(w, h, { depthBuffer: true, samples: o.samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.hA = target(hw, hh); this.hB = target(hw, hh); this.cA = target(hw, hh); this.cB = target(hw, hh); this.dn = []; this.upT = []; let a = hw, b = hh; for (let i = 0; i < o.levels && a > 6 && b > 6; i++) { this.dn.push(target(a, b)); this.upT.push(target(a, b)); a = Math.max(1, a >> 1); b = Math.max(1, b >> 1); }
    this.px.value.set(1 / hw, 1 / hh); this.maxC.value = Math.max(5, hh / 46); this.dep.value = this.main.depthTexture;
  }
  /* before anybody looks: build every shader without holding up the page, then draw a few pictures from the way ahead so that nothing has to be fetched while scrolling */
  async warm(scene, camera, draw, end = 24, step = 1.3) {
    const r = this.r; r.setRenderTarget(this.main); let p; try { p = r.compileAsync(scene, camera); } finally { r.setRenderTarget(null); } await Promise.race([p.catch(() => {}), new Promise((ok) => setTimeout(ok, 9000))]);
    for (let t = 0; t <= end; t += step) { draw(t, 1); await new Promise((ok) => setTimeout(ok, 0)); }
  }
  free() { for (const k of ['main', 'hA', 'hB', 'cA', 'cB']) this[k]?.dispose(); [...(this.dn || []), ...(this.upT || [])].forEach((t) => t.dispose()); }
  go(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  /* o: focus (distance), blur (circle of confusion at infinity, as a share of the picture's height), ao, dof */
  render(scene, camera, o = {}) {
    const r = this.r, was = r.autoClear; r.setRenderTarget(this.main); r.render(scene, camera); r.autoClear = true;
    this.nf.value.set(camera.near, camera.far); const ty = Math.tan(camera.fov * Math.PI / 360) / camera.zoom; this.tan.value.set(ty * camera.aspect, ty); const A = this.o.ao && o.ao !== 0, D = this.o.dof && (o.blur || 0) > .0004;
    if (A) { this.mAO.uniforms.rad.value = o.reach || .055; this.go(this.mAO, this.hA); this.mAOb.uniforms.a.value = this.hA.texture; this.go(this.mAOb, this.hB); }
    if (D) { this.foc.value = o.focus || 10; this.ap.value = o.blur * (this.h >> 1); this.mC.uniforms.tex.value = this.main.texture; this.go(this.mC, this.cA); this.mD.uniforms.tex.value = this.cA.texture; this.go(this.mD, this.cB); }
    let src = this.main.texture, sw = this.w, sh = this.h; for (let i = 0; i < this.dn.length; i++) { const u = this.mDn.uniforms; u.tex.value = src; u.px.value.set(1 / sw, 1 / sh); u.first.value = i ? 0 : 1; this.go(this.mDn, this.dn[i]); src = this.dn[i].texture; sw = this.dn[i].width; sh = this.dn[i].height; }
    let low = this.dn[this.dn.length - 1]; for (let i = this.dn.length - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.tex.value = this.dn[i].texture; u.low.value = low.texture; u.px.value.set(1 / low.width, 1 / low.height); this.go(this.mUp, this.upT[i]); low = this.upT[i]; }
    const e = this.mE.uniforms; e.tex.value = this.main.texture; e.blo.value = low.texture; e.ao.value = this.hB.texture; e.soft.value = this.cB.texture; e.hasA.value = A ? 1 : 0; e.hasD.value = D ? 1 : 0; e.seed.value = ((o.time || 0) * 24 | 0) % 97; this.go(this.mE, null); r.autoClear = was;
  }
}
/* the picture that lies in a wet floor: the scene seen from under it */
export class Mirror {
  constructor(share = .5) { this.share = share; this.cam = new THREE.PerspectiveCamera(); this.rt = null; this.M = new THREE.Matrix4(); this.map = { value: null }; this.y = 0; }
  size(w, h) { w = Math.max(2, Math.round(w * this.share)); h = Math.max(2, Math.round(h * this.share)); if (this.rt && this.rt.width === w && this.rt.height === h) return; this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); this.rt.texture.colorSpace = THREE.NoColorSpace; this.map.value = this.rt.texture; }
  render(renderer, scene, camera, y, hide = []) {
    const c = this.cam, V = THREE.Vector3; this.y = y; if (camera.position.y <= y) return; const f = new V(0, 0, -1).applyQuaternion(camera.quaternion), u = new V(0, 1, 0).applyQuaternion(camera.quaternion); c.position.copy(camera.position); c.position.y = 2 * y - c.position.y; f.y = -f.y; u.y = -u.y; c.up.copy(u); c.lookAt(f.add(c.position)); c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.M.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // cut away what is under the floor (oblique near plane)
    const pl = new THREE.Plane(new V(0, 1, 0), -y - .01).applyMatrix4(c.matrixWorldInverse), k = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const was = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); renderer.setRenderTarget(this.rt); renderer.render(scene, c); hide.forEach((o, i) => { o.visible = was[i]; });
  }
}
export const HASH = `float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(.8, .6, -.6, .8) * p * 2.03 + 7.1; a *= .5; } return s; }`;
