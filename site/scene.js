// 3D view of the amplifier. Every shape is generated in code (units: cm)
import * as T from './lib/three.module.js';
import { RoundedBoxGeometry } from './lib/RoundedBoxGeometry.js';

const std = (color, rough = 0.5, metal = 0, o = {}) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o });
const GLASS = { // thin glass, more reflective towards the edges; the silver top is the getter flash
  vertexShader: `varying vec3 vN,vP;varying float vY;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vY=position.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `varying vec3 vN,vP;varying float vY;uniform float gTop,gLen,gSide,warm;uniform float yb;
  float box(vec3 r,vec3 d,vec3 u,vec2 s){float z=dot(r,d);if(z<=0.)return 0.;vec3 x=normalize(cross(u,d)),y=cross(d,x);vec2 p=abs(vec2(dot(r,x),dot(r,y))/z);vec2 e=smoothstep(s,s*.82,p);return e.x*e.y;}
  void main(){vec3 V=normalize(cameraPosition-vP),N=normalize(vN);if(!gl_FrontFacing)N=-N;float c=clamp(dot(N,V),0.,1.);float F=.035+.965*pow(1.-c,4.);vec3 r=reflect(-V,N);
  float L=box(r,normalize(vec3(-.75,.42,.5)),vec3(0,1,0),vec2(.2,.75))*2.6+box(r,normalize(vec3(.8,.5,-.25)),vec3(0,1,0),vec2(.13,.7))*1.7+box(r,normalize(vec3(.1,1.,-.1)),vec3(0,0,1),vec2(.6,.25))*1.2;
  float sky=.12+.16*smoothstep(-.3,.9,r.y);vec3 col=vec3(.93,.96,1.)*(sky*F+L*(F*.8+.03));float a=F*.34+.025;
  float g=smoothstep(gTop-gLen,gTop,vY+.18*sin(atan(vN.z,vN.x)*2.)*gLen);vec3 m=mix(vec3(.10,.10,.11),vec3(.78,.78,.8),clamp(L*.5+sky*1.6*(.3+.7*(1.-c)),0.,1.));col=mix(col,m,g*.94);a=mix(a,.985,g);
  col+=vec3(1.,.42,.12)*warm*pow(1.-c,2.5)*.10;
  gl_FragColor=vec4(col,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`,
};
const glass = (gTop, gLen) => new T.ShaderMaterial({ ...GLASS, uniforms: { gTop: { value: gTop }, gLen: { value: gLen }, gSide: { value: 0 }, warm: { value: 1 }, yb: { value: 0 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.FrontSide });
const mica = std(0xb9b2a4, 0.6, 0, { transparent: true, opacity: 0.75 }), wire = std(0x9a9a9c, 0.3, 0.9);
let halo;
function haloTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,150,60,.55)'); r.addColorStop(.25, 'rgba(255,110,35,.17)'); r.addColorStop(1, 'rgba(255,80,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); }

// Outlines: [radius, height] control points. R = widest radius, H = height of the glass
const PROFILE = {
  st: (R, H) => [[.60, 0], [.61, .10], [.70, .19], [.90, .30], [1, .40], [1, .48], [.93, .57], [.76, .655], [.665, .72], [.655, .80], [.62, .89], [.47, .96], [.24, .992], [0, 1]],
  pear: () => [[.50, 0], [.51, .10], [.58, .2], [.74, .33], [.90, .47], [.99, .61], [1, .71], [.94, .82], [.78, .91], [.52, .97], [.25, .995], [0, 1]],
  tube: () => [[.93, 0], [1, .04], [1, .3], [1, .6], [1, .82], [.96, .90], [.80, .96], [.5, .99], [.2, 1], [0, 1]],
  small: () => [[.98, 0], [1, .05], [1, .4], [1, .78], [.95, .86], [.75, .925], [.4, .955], [.17, .965], [.12, .985], [.03, 1], [0, 1]],
};
const SHAPES = {
  '300b': { p: 'st', R: 3.1, H: 12.4, base: [2.15, 3.2, 0x17171a], dht: [3.9, 4.6, 1.0, 0x5c5d61], g: [.99, .2] },
  '252a': { p: 'pear', R: 3.1, H: 13.0, base: [1.75, 3.0, 0x2a211b], dht: [3.5, 4.4, .9, 0x55565a], g: [1.0, .1], at: .50 },
  '2a3': { p: 'st', R: 2.55, H: 10.2, base: [1.75, 2.6, 0x141416], twin: [1.55, 3.7, .9, 0x4a4b4f], g: [.99, .2] },
  el34: { p: 'tube', R: 1.62, H: 8.2, base: [1.7, 1.6, 0x4a3526], round: [1.05, 4.4, 0x505157], g: [.99, .13] },
  kt88: { p: 'tube', R: 2.45, H: 8.7, base: [2.5, 1.7, 0x8e9094, 1], box: [2.7, 4.5, 1.7, 0x47484d], g: [.99, .14] },
  gz34: { p: 'tube', R: 1.62, H: 6.0, base: [1.75, 1.5, 0x4a3526], round: [.95, 2.7, 0x55565c], g: [.99, .15] },
  '274b': { p: 'st', R: 2.5, H: 9.8, base: [1.7, 2.4, 0x17171a], twin: [1.45, 3.4, .8, 0x4a4b50], g: [.99, .12] },
  '5u4g': { p: 'st', R: 2.55, H: 10.0, base: [1.7, 2.4, 0x141416], twin: [1.6, 3.8, .85, 0x404145], g: [.99, .15] },
  noval: { p: 'small', R: 1.08, H: 5.1, base: null, nine: 1, g: [.94, .17] },
};
const V = (x, y, z = 0) => new T.Vector3(x, y, z);
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o; };
const rod = (a, b, r, m) => { const d = b.clone().sub(a), o = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 6), m); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(V(0, 1), d.normalize()); return o; };

export function buildTube(shape) {
  const HOT = new T.MeshBasicMaterial(); // the glowing parts, one material per tube so that it can cool down
  const s = SHAPES[shape], G = new T.Group(), plates = [], halos = [], b = s.base ? s.base[1] : 0.15, solid = (o) => { o.castShadow = true; o.receiveShadow = true; G.add(o); return o; };
  const { R, H } = s, pts = new T.SplineCurve(PROFILE[s.p](R, H).map(([r, y]) => new T.Vector2(r * R, y * H))).getPoints(72).map((v) => new T.Vector2(Math.max(0, v.x), v.y));
  const bulb = mesh(new T.LatheGeometry(pts, 72), glass(H * s.g[0], H * s.g[1]), 0, b, 0); bulb.renderOrder = 5; G.add(bulb);
  const shade = mesh(new T.LatheGeometry(pts.filter((_, i) => i % 6 === 0), 24), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 0, b, 0); shade.userData.proxy = true; G.add(shade);
  if (s.base) {
    const [r, h, c, metal] = s.base; const m = metal ? std(c, 0.28, 0.95) : std(c, 0.38);
    solid(mesh(new T.LatheGeometry([[0, 0], [r * .94, 0], [r, .12], [r, h - .25], [r * .97, h - .06], [r * .9, h], [0, h]].map((q) => new T.Vector2(...q)), 56), m));
    if (metal) solid(mesh(new T.CylinderGeometry(r * .9, r * .92, .5, 48), std(0x141416, .5), 0, .1));
  }
  const plateMat = (c) => { const m = std(c, 0.55, 0.45, { emissive: 0xe02a06, emissiveIntensity: 0 }); plates.push(m); return m; };
  const cy = b + H * (s.at || (s.p === 'st' ? .43 : s.p === 'small' ? .43 : .44)), top = (h) => cy + h / 2, glow = [];
  const disc = (r, y) => { const d = mesh(new T.CylinderGeometry(r, r, .07, 40), mica, 0, y); G.add(d); };
  const stem = (y1) => { solid(mesh(new T.CylinderGeometry(R * .22, R * .4, 1.1, 24), std(0x59606a, .15, 0, { transparent: true, opacity: .4 }), 0, b + .5)); for (const x of [-.42, -.14, .14, .42]) G.add(rod(V(x * R * .8, b + .5), V(x * R * 1.1, y1), .035, wire)); };
  const plate = (w, h, d, c, x = 0) => { const m = plateMat(c); solid(mesh(new RoundedBoxGeometry(w * .62, h, d, 3, .12), m, x, cy)); for (const k of [-1, 1]) solid(mesh(new RoundedBoxGeometry(w * .2, h, .14, 2, .05), m, x + k * w * .4, cy)); for (let i = 1; i < 5; i++) solid(mesh(new T.BoxGeometry(w * .6, .07, d + .1), m, x, cy - h / 2 + h * i / 5)); };
  const fil = (w, h, x, n) => { // directly heated filament: an M shape showing above and below the plate
    const p = []; for (let i = 0; i <= n; i++) p.push(V(x + w * (i / n - .5), cy + (i % 2 ? h / 2 + .62 : -h / 2 - .5), 0)); for (let i = 0; i < n; i++) G.add(rod(p[i], p[i + 1], .034, HOT)); p.forEach((q, i) => { if (i % 2) G.add(rod(q, q.clone().add(V(0, .45)), .02, wire)); }); glow.push([x, top(h) + .35, w * 1.5], [x, cy - h / 2 - .3, w * 1.3]); };
  if (s.dht) { const [w, h, d, c] = s.dht; stem(cy - h / 2 - .6); plate(w, h, d, c); fil(w * .5, h, 0, 4); disc(R * (s.p === 'st' ? .62 : .8), top(h) + 1.1); disc(R * .55, cy - h / 2 - .75); }
  if (s.twin) { const [w, h, d, c] = s.twin; stem(cy - h / 2 - .5); for (const k of [-1, 1]) { plate(w, h, d, c, k * w * .56); fil(w * .4, h, k * w * .56, 2); } disc(R * .62, top(h) + .85); disc(R * .6, cy - h / 2 - .65); }
  const heater = (x, y, r) => { G.add(mesh(new T.CylinderGeometry(r, r, .22, 12), HOT, x, y)); glow.push([x, y + .05, r * 13]); };
  if (s.round) { const [r, h, c] = s.round, m = plateMat(c); solid(mesh(new T.CylinderGeometry(r, r, h, 40), m, 0, cy)); for (const k of [0, 1, 2, 3]) { const f = solid(mesh(new T.BoxGeometry(.5, h * .96, .08), m, 0, cy)); f.position.x = Math.cos(k * Math.PI / 2 + .8) * (r + .15); f.position.z = Math.sin(k * Math.PI / 2 + .8) * (r + .15); f.rotation.y = -(k * Math.PI / 2 + .8); } disc(R * .93, top(h) + .25); disc(R * .93, cy - h / 2 - .25); heater(0, top(h) + .5, .1); heater(0, cy - h / 2 - .45, .1); }
  if (s.box) { const [w, h, d, c] = s.box, m = plateMat(c); solid(mesh(new RoundedBoxGeometry(w, h, d, 3, .3), m, 0, cy)); for (const k of [-1, 1]) solid(mesh(new T.BoxGeometry(.9, h * .95, .09), m, k * (w / 2 + .3), cy)); disc(R * .92, top(h) + .25); disc(R * .92, cy - h / 2 - .25); heater(-.35, top(h) + .5, .11); heater(.35, top(h) + .5, .11); heater(0, cy - h / 2 - .5, .12); }
  if (s.nine) { const m = plateMat(0x4b4c51), h = 2.1; for (const k of [-1, 1]) { solid(mesh(new RoundedBoxGeometry(.66, h, .95, 2, .1), m, k * .42, cy)); heater(k * .42, top(h) + .24, .06); heater(k * .42, cy - h / 2 - .22, .06); } disc(R * .93, top(h) + .13); disc(R * .93, cy - h / 2 - .1); solid(mesh(new T.CylinderGeometry(R * 1.02, R * 1.08, .3, 32), std(0x101012, .5), 0, .1)); }
  const ring = mesh(new T.TorusGeometry(R * .3, .035, 6, 32), wire, 0, b + H * (s.p === 'tube' || s.p === 'small' ? .8 : .8)); ring.rotation.x = Math.PI / 2; G.add(ring);
  halo ||= haloTex(); for (const [x, y, z] of glow) { const q = new T.Sprite(new T.SpriteMaterial({ map: halo, blending: T.AdditiveBlending, depthWrite: false })); q.position.set(x, y, .3); q.scale.setScalar(z); q.renderOrder = 6; G.add(q); halos.push(q.material); }
  G.userData = { plates, height: b + H, glow(h) { // h: relative heater temperature. Cooling metal fades to deep red before it goes dark
    HOT.color.setRGB(.045 + 3.155 * h ** 4, .043 + 1.107 * h ** 7, .042 + .238 * h ** 9); const x = h ** 6; halos.forEach((m) => { m.opacity = x; m.visible = x > .002; }); bulb.material.uniforms.warm.value = x; } };
  G.userData.glow(0);
  return G;
}

export function createScene(canvas, on) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
  const S = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 5, 2400); S.background = new T.Color(0x2e2e2e); S.fog = new T.Fog(0x282828, 100, 230);
  // studio for reflections (softboxes)
  { const E = new T.Scene(), bx = (w, h, x, y, z, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(i, i * .98, i * .95), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    E.background = new T.Color(0x0b0b0c); bx(16, 10, -14, 12, 8, 5); bx(8, 16, 18, 9, -6, 4); bx(26, 5, 0, 18, -10, 5); bx(30, 3, 0, 2, 22, .5);
    const p = new T.PMREMGenerator(r); S.environment = p.fromScene(E, .03).texture; S.environmentIntensity = .95; p.dispose(); }
  const key = new T.DirectionalLight(0xfff8f0, 3.0); key.position.set(-26, 46, -20); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 5, far: 120 }); key.shadow.radius = 5; key.shadow.bias = -.0006; key.shadow.normalBias = .05; S.add(key);
  const fill = new T.DirectionalLight(0xe4e9f2, 1.05); fill.position.set(30, 26, 34); S.add(fill);
  const floor = mesh(new T.PlaneGeometry(4000, 4000), std(0x4d4c4b, .94), 0, 0, 0); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);

  const amp = new T.Group(); S.add(amp); const add = (o, sh = true) => { o.castShadow = sh; o.receiveShadow = true; amp.add(o); return o; };
  const W = 42, D = 27, Y = 6.6; // height of the top plate
  const body = add(mesh(new RoundedBoxGeometry(W - .8, 4.4, D - .8, 5, .7), std(0x2a2a2d, .5, .25), 0, 3.4, 0));
  const deck = add(mesh(new RoundedBoxGeometry(W, 1.5, D, 6, .55), std(0x56575a, .5, .45), 0, Y - .75, 0));
  for (const x of [-17, 17]) for (const z of [-10, 10]) add(mesh(new T.CylinderGeometry(1.7, 1.9, 1.3, 32), std(0x0a0a0a, .8), x, .65, z));
  const cans = [], can = (w, h, d, x, z) => { cans.push(add(mesh(new RoundedBoxGeometry(w, h, d, 6, .7), std(0x2c2c2f, .45, .35), x, Y + h / 2, z))); add(mesh(new RoundedBoxGeometry(w - 1.4, .12, d - 1.4, 3, .05), std(0x3a3a3d, .5, .4), x, Y + h + .02, z)); };
  can(11, 9.4, 9.2, 0, -7.6); can(9.6, 8.2, 8.6, -14, -7.8); can(9.6, 8.2, 8.6, 14, -7.8);
  const seat = (x, z, R) => { add(mesh(new T.CylinderGeometry(R, R, .16, 48), std(0x9b9c9e, .25, .95), x, Y + .06, z)); add(mesh(new T.CylinderGeometry(R * .86, R * .86, .3, 48), std(0x0c0c0d, .6), x, Y + .1, z)); };
  const SLOT = { pow: [[-13, 3.2], [13, 3.2]], rect: [[0, 2.4]], drv: [[-5.2, 8.6], [5.2, 8.6]] }; const scl = { pow: 1.0, rect: 1.0, drv: 1.12 };
  SLOT.pow.forEach(([x, z]) => seat(x, z, 2.9)); SLOT.rect.forEach(([x, z]) => seat(x, z, 2.5)); SLOT.drv.forEach(([x, z]) => seat(x, z, 1.75));
  // front: two knobs, power switch, pilot lamp
  const pick = [body, deck, ...cans]; pick.forEach((o) => { o.userData.hit = 'chassis'; }); const knob = (name, x) => { const g = new T.Group(); g.position.set(x, 3.35, D / 2 - .35); g.rotation.x = Math.PI / 2; const a = mesh(new T.CylinderGeometry(1.55, 1.68, 1.9, 64), std(0x222224, .42, .3), 0, .95), c = mesh(new T.CylinderGeometry(1.42, 1.42, .1, 64), std(0x7d7c79, .35, .7), 0, 1.92), i = mesh(new T.BoxGeometry(.13, .06, .7), new T.MeshBasicMaterial({ color: 0xf2efe8 }), 0, 1.99, -.95); a.castShadow = true; g.add(a, c, i); amp.add(g); a.userData.hit = c.userData.hit = name; pick.push(a, c); return g; };
  const knobs = { watts: knob('watts', 11.6), volume: knob('volume', 16.4) };
  const sw = new T.Group(); sw.position.set(-11.4, 3.35, D / 2 - .4); { const a = mesh(new T.CylinderGeometry(.62, .62, .25, 32), std(0x8d8d8f, .3, .9), 0, 0, .1); a.rotation.x = Math.PI / 2; const h = new T.Group(), l = mesh(new T.CylinderGeometry(.17, .3, 1.7, 20), std(0xb9b9bb, .22, .95), 0, 0, .85); l.rotation.x = Math.PI / 2; h.add(l); sw.add(a, h); sw.userData.h = h; const hit = mesh(new T.BoxGeometry(2.6, 2.6, 2.2), new T.MeshBasicMaterial({ visible: false }), 0, 0, .8); hit.userData.hit = 'power'; h.rotation.x = .42; sw.add(hit); pick.push(hit); amp.add(sw); }
  const led = mesh(new T.SphereGeometry(.2, 20, 14), new T.MeshBasicMaterial({ color: 0x3a3633 }), -15.6, 3.35, D / 2 - .38); amp.add(led);
  const lamps = [[-13, 18.8, 4.8, 58], [13, 18.8, 4.8, 58], [0, 16.6, 4, 30], [-5.2, 12.6, 9.6, 9], [5.2, 12.6, 9.6, 9]].map(([x, y, z, i]) => { const l = new T.PointLight(0xff7a2a, i, 26, 2); l.position.set(x, y, z); l.userData.full = i; l.intensity = 0; amp.add(l); return l; });
  const LAMPS = { pow: [0, 1], rect: [2], drv: [3, 4] }, heater = { pow: 0, rect: 0, drv: 0 }, tau = {}; let mains = false, last = performance.now();
  function glow(slot) { const h = heater[slot]; tubes[slot].forEach((g) => g.userData.glow(h)); for (const i of LAMPS[slot]) lamps[i].intensity = lamps[i].userData.full * h ** 6; }

  const tubes = { pow: [], rect: [], drv: [] }, cur = {};
  function setTube(slot, shape, key, time) { if (cur[slot] === key) return; tau[slot] = time; cur[slot] = key; tubes[slot].forEach((g) => { amp.remove(g); g.traverse((o) => { o.geometry?.dispose(); }); for (let i = pick.length; i--;) if (pick[i].userData.root === g) pick.splice(i, 1); });
    tubes[slot] = SLOT[slot].map(([x, z], side) => { const g = buildTube(shape); g.position.set(x, Y + .2, z); g.scale.setScalar(scl[slot]); g.traverse((o) => { if (o.userData.proxy) { o.userData.hit = slot; o.userData.side = side; o.userData.root = g; pick.push(o); } }); amp.add(g); return g; }); glow(slot); r.shadowMap.needsUpdate = true; hop = { slot, t: performance.now() }; dirty = 2; }
  // camera
  const home = { az: -.2, el: .5, dist: 104 }, v = { ...home }, tgt = { ...home }, look = V(0, 8.3, 0); let hop = null, dirty = 2, shift = 0, side = 0, sideT = 0, heat = 0, vis = true;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, ray = new T.Raycaster(), m2 = new T.Vector2(); let drag = null, hover = null;
  const hit = (e) => { const b = canvas.getBoundingClientRect(); m2.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(m2, cam); at = ray.intersectObjects(pick, false)[0]; return at?.object.userData.hit || null; };
  // Taps: the tube rocks on its socket (slowed down and enlarged so it can be seen), or the whole chassis nudges
  let at = null; const rocks = new Map(); const REST = new T.Quaternion(), ax = V(0, 0, 0);
  function rock(o, dir, size) { if (reduce) return; rocks.set(o, { t: performance.now(), dir, size: Math.min(1.6, size + (rocks.get(o)?.size || 0) * .3) }); dirty = 2; }
  function tapped(slot, side, strength) { const d = V(-Math.sin(v.az), 0, -Math.cos(v.az)); if (slot === 'chassis') rock(amp, d, .12); else if (tubes[slot][side]) rock(tubes[slot][side], d, strength); }
  // Knobs: the mark points at the pointer. The pointer is projected onto the face of the knob, so this holds from any viewing angle
  const TURN = 4.7, face = new T.Plane(), kp = V(0, 0), q3 = V(0, 0);
  function turn(d, e) { const b = canvas.getBoundingClientRect(); m2.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(m2, cam); knobs[d.h].getWorldPosition(kp); kp.z += 1.99; face.setFromNormalAndCoplanarPoint(V(0, 0, 1), kp);
    if (!ray.ray.intersectPlane(face, q3)) return; const x = q3.x - kp.x, y = q3.y - kp.y; if (Math.hypot(x, y) < .4) return; const a = Math.atan2(x, y); // clockwise from the top
    d.a = d.a == null ? a : d.a + Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a)); on.knob(d.h, Math.max(0, Math.min(1, .5 + d.a / TURN))); } // counting turns stops it jumping from full to zero across the gap
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); const h = hit(e); drag = { x: e.clientX, y: e.clientY, h, at, az: tgt.az, el: tgt.el, moved: 0 }; if (h in knobs) canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => { if (!drag) { const h = hit(e); if (h !== hover) { hover = h; canvas.style.cursor = h && h !== 'chassis' ? (h in knobs ? 'grab' : 'pointer') : 'grab'; on.hover?.(h); } return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.h in knobs) { if (drag.moved > 3) turn(drag, e); } else if (drag.moved > 4) { tgt.az = Math.max(-1.35, Math.min(1.35, drag.az - dx * .005)); tgt.el = Math.max(.06, Math.min(1.35, drag.el + dy * .005)); } });
  const up = () => { if (drag && drag.moved < 5 && drag.h && !(drag.h in knobs)) { const { h, at } = drag, u = at.object.userData;
    if (h === 'chassis') { tapped(h); on.tap(h, 0, 1); } else if (u.root) { const y = (at.point.y - u.root.position.y) / (u.root.userData.height * u.root.scale.y), s = Math.max(.35, Math.min(1, .15 + .95 * y)); tapped(h, u.side, s); on.tap(h, u.side, s); } else on.click(h); } if (drag?.h in knobs) canvas.style.cursor = 'grab'; drag = null; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); tgt.dist = Math.max(48, Math.min(home.dist * 1.6, tgt.dist * Math.exp(e.deltaY * .0011))); }, { passive: false });
  function size() { const w = innerWidth, h = innerHeight; r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(w, h, false); cam.aspect = w / h; const n = w < 760; shift = n ? -.17 : w < 1180 ? -.075 : -.035; home.dist = Math.max(104, 104 * (n ? 1.16 : 1.36) / cam.aspect); if (!size.done) { tgt.dist = v.dist = home.dist; size.done = 1; } dirty = 2; }
  addEventListener('resize', () => { size(); tgt.dist = home.dist; }); size();
  function frame() { requestAnimationFrame(frame); const k = reduce ? 1 : .12; let mv = 0; for (const q of ['az', 'el', 'dist']) { const d = tgt[q] - v[q]; mv += Math.abs(d) / (q === 'dist' ? 80 : 1); v[q] += d * k; }
    if (hop) { const t = Math.min(1, (performance.now() - hop.t) / 420), y = reduce ? 0 : 3.2 * (1 - t) ** 3; tubes[hop.slot].forEach((g) => { g.position.y = Y + .2 + y; }); r.shadowMap.needsUpdate = true; dirty = 2; if (t >= 1) hop = null; }
    const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now;
    for (const s in heater) { const to = mains ? 1 : 0, d = to - heater[s]; if (!d) continue; heater[s] = Math.abs(d) < .002 ? to : heater[s] + d * (1 - Math.exp(-dt / tau[s][mains ? 0 : 1])); glow(s); dirty = 2; }
    for (const [o, k] of rocks) { const t = (performance.now() - k.t) / 1000, e = Math.exp(-t * 6); if (e < .02) { o.quaternion.copy(REST); rocks.delete(o); } else { ax.set(k.dir.z, 0, -k.dir.x); o.quaternion.setFromAxisAngle(ax, .085 * k.size * e * Math.sin(t * 52)); } if (o !== amp) r.shadowMap.needsUpdate = true; dirty = 2; }
    { const d = sideT - side; if (Math.abs(d) > .3) { side += d * (reduce ? 1 : .14); dirty = 2; } } if (mv > 1e-4) dirty = 2; if (dirty <= 0) return; dirty--;
    cam.position.set(look.x + v.dist * Math.sin(v.az) * Math.cos(v.el), look.y + v.dist * Math.sin(v.el), look.z + v.dist * Math.cos(v.az) * Math.cos(v.el)); cam.lookAt(look); S.fog.near = v.dist - 4; S.fog.far = v.dist + 130; cam.setViewOffset(innerWidth, innerHeight, side, -shift * innerHeight, innerWidth, innerHeight); r.render(S, cam); }
  frame();
  return { setTube, tapped, reset() { Object.assign(tgt, home); }, setSide(px) { sideT = px; dirty = 2; },
    setKnob(n, x) { const g = knobs[n], a = (.5 - x) * TURN; if (g.userData.a !== a) { g.userData.a = a; g.rotation.set(Math.PI / 2, 0, 0); g.rotateY(a); dirty = 2; } },
    setPower(p) { if (p === mains) return; mains = p; sw.userData.h.rotation.x = p ? -.42 : .42; led.material.color.set(p ? 0xffa040 : 0x3a3633); dirty = 2; },
    /** glow the plates red with the degree of overload, 0..1 */
    setHeat(x) { heat += (x - heat) * .18; const q = Math.round(heat * 40) / 40; if (setHeatLast !== q) { setHeatLast = q; tubes.pow.forEach((g) => g.userData.plates.forEach((m) => { m.emissiveIntensity = q * .42; })); dirty = 2; } } };
}
let setHeatLast = 0;
