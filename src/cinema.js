/*
 * Buklod Night — cinematic 3D title loop.
 *
 * Darkness → a golden pen-light arrives → it writes "Buklod Night" along the real
 * Great Vibes letter outlines → the strokes become extruded metallic gold → camera
 * slides, orbits and pulls back into the page layout → details appear → hold →
 * the title dissolves into gold dust and the camera drifts back to the start.
 * One GSAP master timeline (repeat: -1) drives every state; the render loop only reads it.
 */
import * as THREE from 'three';
import { gsap } from 'gsap';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
const GLYPHS = window.TITLE_GLYPHS;  // { title, invited }

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
const UNIT = 0.01; // svg units → world units (title ≈ 9 wide)

/* ------------------------------------------------------------------ stage */
function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0306);
  scene.fog = new THREE.FogExp2(0x12050a, 0.012);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 400);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.55, 0.62);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return { renderer, scene, camera, composer, bloom };
}

/* --------------------------------------------------------------- lighting */
function createLights(scene) {
  const key = new THREE.DirectionalLight(0xffd9a3, 3.2); key.position.set(4, 6, 8);
  const fill = new THREE.DirectionalLight(0x8a3a46, 0.8); fill.position.set(-7, -2, 5);
  const rim = new THREE.DirectionalLight(0xfff0cc, 2.4); rim.position.set(-2, 5, -8);
  const pen = new THREE.PointLight(0xffd08a, 0, 6, 1.6);
  scene.add(key, fill, rim, pen, new THREE.AmbientLight(0x2a1015, 0.6));
  return { key, fill, rim, pen };
}

/* ---------------------------------------------------------- shared assets */
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,250,230,1)'); r.addColorStop(0.18, 'rgba(255,224,150,.85)');
  r.addColorStop(0.5, 'rgba(216,160,70,.18)'); r.addColorStop(1, 'rgba(216,160,70,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function atmosphereTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), r = g.createRadialGradient(128, 110, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(110,28,44,.9)'); r.addColorStop(0.45, 'rgba(60,14,26,.55)'); r.addColorStop(1, 'rgba(20,4,9,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* -------------------------------------------------------- 3D typography */
function flipWinding(geo) {
  // y was mirrored (svg is y-down), so swap two corners of every triangle to keep faces outward
  for (const name of ['position', 'normal', 'uv']) {
    const a = geo.getAttribute(name); if (!a) continue;
    const n = a.itemSize, arr = a.array;
    for (let i = 0; i < arr.length; i += 3 * n) for (let k = 0; k < n; k++) {
      const t = arr[i + n + k]; arr[i + n + k] = arr[i + 2 * n + k]; arr[i + 2 * n + k] = t;
    }
  }
}

function createTitle(scene, glyphs = GLYPHS.title) {
  const loader = new SVGLoader();
  const paths = glyphs.map((d) => loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0]);

  const front = new THREE.MeshPhysicalMaterial({ color: 0xe2bd68, metalness: 1, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.18, emissive: 0x2a1804, transparent: true, opacity: 0 });
  const side = new THREE.MeshPhysicalMaterial({ color: 0x9a6f2a, metalness: 1, roughness: 0.38, emissive: 0x120a02, transparent: true, opacity: 0 });
  const DEPTH = 22;

  const solid = new THREE.Group();          // extruded letters (z scaled for the "growing depth" reveal)
  const geos = [];
  for (const p of paths) {
    const shapes = SVGLoader.createShapes(p);
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: DEPTH, curveSegments: small ? 6 : 10, bevelEnabled: true, bevelThickness: 3, bevelSize: 1.4, bevelSegments: small ? 2 : 4 });
    geo.scale(UNIT, -UNIT, UNIT); flipWinding(geo);
    geo.translate(0, 0, -(DEPTH + 3) * UNIT); // front face sits at z = 0
    geos.push(geo);
    solid.add(new THREE.Mesh(geo, [front, side]));
  }

  // centre everything on the origin
  const box = new THREE.Box3().setFromObject(solid), center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  solid.children.forEach((m) => m.geometry.translate(-center.x, -center.y, 0));

  /* outline samples for the writing reveal: one ordered polyline per contour, glyph by glyph */
  const spacing = small ? 2.6 : 1.4, pts = [];
  for (const p of paths) for (const sp of p.subPaths) {
    const n = Math.max(8, Math.ceil(sp.getLength() / spacing));
    for (const v of sp.getSpacedPoints(n)) pts.push(v.x * UNIT - center.x, -v.y * UNIT - center.y);
  }
  const N = pts.length / 2;
  const pos = new Float32Array(N * 3), u = new Float32Array(N), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = pts[i * 2]; pos[i * 3 + 1] = pts[i * 2 + 1]; pos[i * 3 + 2] = 0.012;
    u[i] = i / (N - 1); rnd[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.BufferAttribute(u, 1));
  g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
  const strokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPen: { value: 0 }, uProgress: { value: 0 }, uFade: { value: 1 }, uDissolve: { value: 0 }, uTime: { value: 0 }, uSize: { value: small ? 6.5 : 5.5 }, uPR: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aU; attribute float aRand;
      uniform float uPen, uProgress, uFade, uDissolve, uTime, uSize, uPR;
      varying float vA; varying float vHot;
      void main(){
        float on = step(aU, uProgress);
        float hot = on * uPen * smoothstep(0.018, 0.0, uProgress - aU);          // freshly written ink glows
        vec3 p = position;
        vec3 dir = normalize(vec3(sin(aRand*91.7), cos(aRand*37.3) + 0.6, sin(aRand*13.1)));
        float d = uDissolve * uDissolve;
        p += dir * d * (1.5 + aRand * 3.5);
        p.x += sin(uTime * 0.8 + aRand * 20.0) * d * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.8 + 0.2 * sin(uTime * 3.0 + aRand * 40.0);
        vA = on * uFade * (1.0 - uDissolve) * tw;
        vHot = hot;
        gl_PointSize = uSize * uPR * (1.0 + hot * 1.8 + d * aRand * 1.5) * (6.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying float vHot;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, r);
        vec3 gold = vec3(0.95, 0.74, 0.36);
        vec3 col = mix(gold, vec3(1.0, 0.96, 0.84), vHot);
        gl_FragColor = vec4(col * (0.55 + vHot * 1.6), a * vA);
      }`,
  });
  const stroke = new THREE.Points(g, strokeMat);
  stroke.frustumCulled = false;

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xc98f3c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(size.x * 1.5, size.y * 1.4, 1); halo.position.z = -0.6;

  const group = new THREE.Group();
  group.add(halo, solid, stroke);
  scene.add(group);

  return { group, solid, stroke, strokeMat, halo, front, side, geos, outline: pos, N, size, lastIdx: 0 };
}

/* -------------------------------------------------------- particle systems */
function createStars(scene) {
  const layers = [];
  const spec = small ? [[1400, 60, 1.4], [700, 30, 2.0], [240, 14, 2.6]] : [[3200, 60, 1.4], [1400, 30, 2.0], [440, 14, 2.8]];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBright: { value: 0 }, uPR: { value: 1 }, uWarp: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float aSize; attribute float aPhase;
      uniform float uTime, uBright, uPR, uWarp; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = uBright * (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.4 + aPhase) + aPhase * 12.0)));
        vA *= 1.0 + uWarp * 1.5;
        gl_PointSize = aSize * uPR * (40.0 / -mv.z) * (1.0 + uWarp * 2.5);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float r = length(c);
        float core = smoothstep(0.5, 0.0, r);
        float cross = max(0.0, 1.0 - abs(c.x) * 14.0) * max(0.0, 1.0 - abs(c.y) * 2.0)
                    + max(0.0, 1.0 - abs(c.y) * 14.0) * max(0.0, 1.0 - abs(c.x) * 2.0);
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.78), (core * core + cross * 0.35) * vA);
      }`,
  });
  for (const [n, spread, sz] of spec) {
    const pos = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spread * 3;
      pos[i * 3 + 1] = (Math.random() - 0.5) * spread * 1.8;
      pos[i * 3 + 2] = 20 - Math.random() * 340; // whole journey depth
      size[i] = sz * (0.4 + Math.random() * 0.9); ph[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const p = new THREE.Points(g, mat); p.frustumCulled = false;
    scene.add(p); layers.push(p);
  }
  return { layers, mat };
}

function createDust(scene) {
  const n = small ? 280 : 650;
  const pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 9;
    pos[i * 3] = Math.cos(a) * r * 1.3; pos[i * 3 + 1] = (Math.random() - 0.5) * 6; pos[i * 3 + 2] = Math.sin(a) * r * 0.6 - 1;
    ph[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBright: { value: 0 }, uPen: { value: new THREE.Vector3(99, 99, 99) }, uPR: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aPhase; uniform float uTime, uBright, uPR; uniform vec3 uPen; varying float vA;
      void main(){
        vec3 p = position;
        float s = uTime * 0.05 * (0.5 + aPhase);
        p.xz = mat2(cos(s), -sin(s), sin(s), cos(s)) * p.xz;           // slow swirl
        p.y += sin(uTime * 0.3 + aPhase * 30.0) * 0.25;
        vec3 away = p - uPen; float d = length(away);
        p += normalize(away + 1e-4) * 0.9 * exp(-d * d * 0.8);          // dust parts around the pen
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = uBright * (0.25 + 0.5 * (0.5 + 0.5 * sin(uTime * 1.3 + aPhase * 50.0))) + exp(-d * d * 1.5) * 0.8;
        gl_PointSize = (1.2 + aPhase * 1.6) * uPR * (8.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(0.96, 0.82, 0.5, smoothstep(0.5, 0.0, r) * vA); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  scene.add(pts);
  return { pts, mat };
}

function createSparkles(scene) {
  const n = small ? 360 : 900;
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), birth = new Float32Array(n).fill(-99), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.BufferAttribute(vel, 3).setUsage(THREE.DynamicDrawUsage);
  const aBirth = new THREE.BufferAttribute(birth, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', aPos); g.setAttribute('aVel', aVel); g.setAttribute('aBirth', aBirth);
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec3 aVel; attribute float aBirth; attribute float aSeed;
      uniform float uTime, uPR; varying float vA;
      void main(){
        float life = 0.9 + aSeed * 1.1, age = uTime - aBirth, t = age / life;
        vec3 p = position + aVel * age + vec3(0.0, -0.18, 0.0) * age * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float alive = step(0.0, t) * step(t, 1.0);
        vA = alive * (1.0 - t) * (0.6 + 0.4 * sin(age * 25.0 + aSeed * 30.0));
        gl_PointSize = alive * (2.0 + aSeed * 4.0) * (1.0 - t * 0.5) * uPR * (6.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float r = length(c);
        float star = max(0.0, 1.0 - abs(c.x) * 10.0) * max(0.0, 1.0 - abs(c.y) * 2.0)
                   + max(0.0, 1.0 - abs(c.y) * 10.0) * max(0.0, 1.0 - abs(c.x) * 2.0);
        gl_FragColor = vec4(1.0, 0.9, 0.62, (smoothstep(0.25, 0.0, r) + star * 0.7) * vA);
      }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  function emit(x, y, z, now, count, spread = 0.5) {
    for (let k = 0; k < count; k++) {
      const i = next; next = (next + 1) % n;
      pos[i * 3] = x + (Math.random() - 0.5) * 0.06; pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.06; pos[i * 3 + 2] = z;
      vel[i * 3] = (Math.random() - 0.5) * spread; vel[i * 3 + 1] = (Math.random() - 0.2) * spread; vel[i * 3 + 2] = (Math.random() - 0.5) * spread * 0.6;
      birth[i] = now;
    }
    aPos.needsUpdate = aVel.needsUpdate = aBirth.needsUpdate = true;
  }
  return { pts, mat, emit };
}

function createPen(scene, tex) {
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xfff4d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xd99a3a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  core.scale.setScalar(0.38); aura.scale.setScalar(1.6);
  const pen = new THREE.Group(); pen.add(aura, core); scene.add(pen);
  return { pen, core, aura };
}

/* ----------------------------------------------------- final composition */
function measureFinal(camera, title) {
  // camera pose that lands the 3D title exactly where the page's title slot is
  const slot = document.getElementById('ttl').getBoundingClientRect();
  const W = innerWidth, H = innerHeight, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const sw = Math.max(slot.width, 1) * 0.98, sh = Math.max(slot.height, 1) * 0.98;
  const D = Math.max(title.size.x * W / (sw * 2 * tan * camera.aspect), title.size.y * H / (sh * 2 * tan));
  const visH = 2 * D * tan, visW = visH * camera.aspect;
  const nx = ((slot.left + slot.width / 2) / W) * 2 - 1, ny = 1 - ((slot.top + slot.height / 2) / H) * 2;
  return { x: -nx * visW / 2, y: -ny * visH / 2, D };
}

function overlayParts() {
  const hero = document.querySelector('.hero');
  return {
    lines: hero.querySelectorAll('.orn span'),
    rings: hero.querySelectorAll('.rings circle'),
    info: [hero.querySelector('.when'), document.getElementById('logo')].filter(Boolean),
  };
}

/* ---------------------------------------------------------- the timeline */
function buildTimeline(S, C, F, ov) {
  const D = F.D, fx = F.x, fy = F.y;
  const START = { px: fx + 1.5, py: fy + 1.8, pz: D * 2.6, tx: fx * 0.6, ty: fy * 0.6 - 0.4, tz: -6 };
  const tl = gsap.timeline({ repeat: calm ? 0 : -1, paused: true, defaults: { ease: 'sine.inOut' } });

  // 0 — reset every state so each repetition starts identically
  tl.set(S, { bright: 0.12, approach: 0, progress: 0, pen: 0, outline: 1, solid: 0, depth: 0.03, dissolve: 0, halo: 0, bloom: 0.6 }, 0)
    .set(C, START, 0)
    .set(ov.lines, { scaleX: 0, opacity: 1 }, 0).set(ov.rings, { strokeDashoffset: 260 }, 0).set(ov.info, { opacity: 0, y: 12 }, 0);

  // Scene 1 (0–3s) — darkness, the sky wakes, slow push forward
  tl.to(S, { bright: 1, duration: 3, ease: 'power1.inOut' }, 0)
    .to(C, { px: fx - 1.2, py: fy + 0.9, pz: D * 1.55, tx: fx * 0.2, ty: fy * 0.2, tz: -2, duration: 5 }, 0);

  // Scene 2 (3–5s) — the golden pen-light arrives
  tl.to(S, { pen: 1, duration: 0.6, ease: 'power2.out' }, 3)
    .to(S, { approach: 1, duration: 2, ease: 'power2.inOut' }, 3);

  // Scene 3 (5–12s) — writing; the camera eases in alongside the pen
  tl.to(S, { progress: 1, duration: 7, ease: 'sine.inOut' }, 5)
    .to(C, { px: fx + 0.8, py: fy + 0.4, pz: D * 1.05, tx: fx * 0.05, ty: fy * 0.05, tz: 0, duration: 7 }, 5)
    .to(S, { pen: 0, duration: 0.7, ease: 'power2.in' }, 11.6);

  // Scene 4 (12–16.2s) — ink turns to extruded gold; slide sideways, orbit, dolly out
  tl.to(S, { solid: 1, duration: 1.6, ease: 'power2.out' }, 11.9)
    .to(S, { depth: 1, duration: 2.4, ease: 'power3.out' }, 12.1)
    .to(S, { outline: 0, duration: 1.4 }, 12.5)
    .to(S, { halo: 1, duration: 2.5 }, 12.4)
    .to(S, { bloom: 0.9, duration: 0.8, yoyo: true, repeat: 1 }, 11.9)
    .to(C, { keyframes: [
      { px: fx - 4.2, py: fy + 0.5, pz: D * 0.55, tx: fx * 0.1 - 0.6, ty: fy * 0.1, tz: 0, duration: 1.3, ease: 'power2.inOut' },
      { px: fx + 3.6, py: fy + 1.1, pz: D * 0.62, tx: fx * 0.1 + 0.4, ty: fy * 0.1, tz: 0, duration: 1.4, ease: 'sine.inOut' },
      { px: fx, py: fy, pz: D, tx: fx, ty: fy, tz: 0, duration: 1.5, ease: 'power2.inOut' },
    ] }, 12);

  // Scene 5 (16–18s) — the page details join the title
  tl.to(ov.lines, { scaleX: 1, duration: 1.4, ease: 'power2.out' }, 16)
    .to(ov.rings, { strokeDashoffset: 0, duration: 1.6, stagger: 0.35, ease: 'power1.inOut' }, 16.2)
    .to(ov.info, { opacity: 1, y: 0, duration: 1.2, stagger: 0.45, ease: 'power2.out' }, 16.9);

  tl.addLabel('hold', 18.3);

  // 21–24.5s — dissolve into gold dust, return to darkness and to the opening camera
  if (!calm) {
    tl.to(ov.info, { opacity: 0, y: -8, duration: 0.9, stagger: 0.1, ease: 'power1.in' }, 21.3)
      .to(ov.rings, { strokeDashoffset: 260, duration: 1, ease: 'power1.in' }, 21.3)
      .to(ov.lines, { scaleX: 0, duration: 1, ease: 'power1.in' }, 21.4)
      .to(S, { outline: 1, duration: 0.6 }, 21.6)
      .to(S, { solid: 0, halo: 0, duration: 1.2, ease: 'power1.in' }, 21.8)
      .to(S, { dissolve: 1, duration: 2.8, ease: 'power1.in' }, 21.8)
      .to(S, { bright: 0.12, duration: 2.6, ease: 'power1.inOut' }, 21.9)
      .to(C, { ...START, duration: 2.7, ease: 'power2.inOut' }, 21.8);
  }
  return tl;
}

/* ------------------------------------------- slides 2–4: places in the same world */
const STATION = { invited: -70, program: -110, dress: -275, rsvp: -330 };
const SD = 12; // camera distance in front of a slide's plane

// DOM rect -> world rect on a plane D in front of a camera at (camX, camY) looking straight down -z
function planeRect(rect, camX, camY, D, fov) {
  const visH = 2 * D * Math.tan(THREE.MathUtils.degToRad(fov / 2)), visW = visH * innerWidth / innerHeight;
  const nx = (rect.left + rect.width / 2) / innerWidth * 2 - 1, ny = 1 - (rect.top + rect.height / 2) / innerHeight * 2;
  return { x: camX + nx * visW / 2, y: camY + ny * visH / 2, w: rect.width / innerWidth * visW, h: rect.height / innerHeight * visH };
}
// measure elements as they will sit once their (currently hidden, offset) panel is shown
function measureIn(panel, els) {
  const tr = panel.style.transition, tf = panel.style.transform;
  panel.style.transition = 'none'; panel.style.transform = 'none';
  const r = els.map((e) => (e.nodeType === 1 && e.matches('h2') ? textRect(e) : e.getBoundingClientRect()));
  panel.style.transform = tf; void panel.offsetWidth; panel.style.transition = tr;
  return r;
}
function textRect(el) { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); }

/* thin gold 3D frame (+ a faint dark glass card) built from shared unit geometry, resized without reallocating */
function createFrames(scene, n, mat, glassMat) {
  const unit = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1);
  const list = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group(), inner = new THREE.Group();
    const bars = [0, 1, 2, 3].map(() => new THREE.Mesh(unit, mat));
    const glass = new THREE.Mesh(plane, glassMat);
    inner.add(glass, ...bars); g.add(inner); g.visible = false; scene.add(g);
    list.push({ g, inner, bars, glass });
  }
  function place(f, x, y, z, w, h, t = 0.03) {
    f.g.position.set(x, y, z);
    const [top, bot, l, r] = f.bars;
    top.scale.set(w + t, t, t); top.position.set(0, h / 2, 0);
    bot.scale.set(w + t, t, t); bot.position.set(0, -h / 2, 0);
    l.scale.set(t, h, t); l.position.set(-w / 2, 0, 0);
    r.scale.set(t, h, t); r.position.set(w / 2, 0, 0);
    f.glass.scale.set(w, h, 1); f.glass.position.z = -0.02;
  }
  return { list, place };
}

/* the Program as a glowing 3D timeline the camera flies along */
function createTimeline(scene, items, glow, goldMat) {
  const z0 = STATION.program, len = 125, pts = [];
  for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(Math.sin(i * 0.85) * 3.2, -1.6 + Math.sin(i * 0.5) * 0.6, z0 - (i / 8) * len));
  const path = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(path, 600, 0.03, 6, false);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2cf7c, toneMapped: false, transparent: true, opacity: 0.95 });
  const line = new THREE.Mesh(tubeGeo, lineMat); line.frustumCulled = false; scene.add(line);
  const total = tubeGeo.index.count;

  const gem = new THREE.OctahedronGeometry(1, 0), ring = new THREE.TorusGeometry(1, 0.08, 12, 64);
  const markers = items.map((it, i) => {
    const u = 0.04 + (i / Math.max(1, items.length - 1)) * 0.92;
    const p = path.getPointAt(u), side = it.milestone ? 0 : (i % 2 ? 1 : -1);
    const g = new THREE.Group();
    g.position.set(p.x + side * 1.5, p.y + (it.milestone ? 1.1 : 0.55), p.z);
    const m = new THREE.Mesh(gem, goldMat); m.scale.setScalar(it.milestone ? 0.3 : 0.16); g.add(m);
    if (it.milestone) { const r = new THREE.Mesh(ring, goldMat); r.scale.setScalar(0.55); g.add(r); }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xd9a24a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(it.milestone ? 2.6 : 1.4); g.add(halo);
    // a fine stem from the line up to the marker
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4), lineMat);
    const from = p.clone(), to = g.position.clone(), mid = from.clone().add(to).multiplyScalar(0.5);
    stem.position.copy(mid); stem.scale.y = from.distanceTo(to); stem.lookAt(to); stem.rotateX(Math.PI / 2);
    g.scale.setScalar(0.001); scene.add(g, stem); stem.visible = false;
    return { g, gem: m, halo, stem, u, it };
  });
  return { path, line, total, markers };
}

function splitWords(el) {
  if (!el || el.dataset.split) return el ? [...el.querySelectorAll('.w')] : [];
  el.dataset.split = '1';
  const words = el.textContent.trim().split(/\s+/);
  el.textContent = '';
  words.forEach((w, i) => { const s = document.createElement('span'); s.className = 'w'; s.textContent = w; el.append(s, i < words.length - 1 ? ' ' : ''); });
  return [...el.querySelectorAll('.w')];
}

/* ------------------------------------------------------------- main */
function main() {
  const canvas = document.getElementById('cine');
  let stage;
  try { stage = createStage(canvas); } catch (e) { window.revealHero(); return; }
  window.__cine = true;
  document.body.classList.add('cine-on');
  const { renderer, scene, camera, composer, bloom } = stage;
  const lights = createLights(scene);
  const glow = glowTexture();

  const atmo = new THREE.Sprite(new THREE.SpriteMaterial({ map: atmosphereTexture(), transparent: true, opacity: 0, depthWrite: false, fog: false }));
  atmo.scale.set(140, 80, 1); scene.add(atmo);

  const stars = createStars(scene);
  const dust = createDust(scene);
  const dust2 = createDust(scene); dust2.pts.position.z = STATION.dress; // gold dust around the dress-code cards
  const sparks = createSparkles(scene);
  const title = createTitle(scene);
  const invited = createTitle(scene, GLYPHS.invited);
  const { pen, core, aura } = createPen(scene, glow);

  const frameGold = new THREE.MeshPhysicalMaterial({ color: 0xe0bb66, metalness: 1, roughness: 0.3, emissive: 0x3a2508 });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x0d0407, transparent: true, opacity: 0.38, depthWrite: false });
  const panels = [...document.querySelectorAll('.panel')];
  const [, pInv, pProg, pDress, pRsvp] = panels;
  const invCells = [...pInv.querySelectorAll('.details > div')];
  const dressCards = [...pDress.querySelectorAll('.dc > div')];
  const invFrames = createFrames(scene, invCells.length, frameGold, glassMat);
  const dressFrames = createFrames(scene, dressCards.length, frameGold, glassMat);
  const rsvpBox = null; // the RSVP form can scroll on phones, so it keeps a page border instead of a 3D frame
  const rsvpFrames = createFrames(scene, rsvpBox ? 1 : 0, frameGold, glassMat);

  // program items come straight from the page, so the text stays in one place
  const items = [];
  pProg.querySelectorAll('.blk').forEach((b) => {
    items.push({ text: b.querySelector('time').textContent, milestone: true });
    const st = b.querySelector('strong'); if (st) items.push({ text: st.textContent });
    b.querySelectorAll('li').forEach((li) => items.push({ text: li.textContent }));
  });
  const timeline = createTimeline(scene, items, glow, frameGold);
  const labelBox = document.createElement('div'); labelBox.className = 'tl3d-box'; labelBox.setAttribute('aria-hidden', 'true');
  const labels = items.map((it) => { const d = document.createElement('div'); d.className = 'tl3d' + (it.milestone ? ' ms' : ''); d.textContent = it.text; labelBox.append(d); return d; });
  pProg.append(labelBox);

  // the pen-light's approach curve ends exactly on the first written point
  const o = title.outline;
  const approach = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-14, 7, -18), new THREE.Vector3(-7, 4.5, -6), new THREE.Vector3(-3, 1.5, 1.2), new THREE.Vector3(o[0], o[1], 0.05),
  ]);

  // every animated property must exist before GSAP tweens it
  const S = { bright: 0.12, approach: 0, progress: 0, pen: 0, outline: 1, solid: 0, depth: 0.03, dissolve: 0, halo: 0, bloom: 0.6, warp: 0 };
  const I = { progress: 0, pen: 0, outline: 1, solid: 0, depth: 0.03, dissolve: 0, halo: 0, f0: 0, f1: 0, f2: 0, f3: 0 };
  const P = { line: 0, s: 0 };
  const D = { f0: 0, f1: 0 };
  const R = { f0: 0 };
  const C = { px: 0, py: 0, pz: 30, tx: 0, ty: 0, tz: 0 };
  let F, tl, cur = 0, flight = null, entry = null;
  const parts = overlayParts();

  /* text that waits for the camera to arrive */
  const invText = { words: splitWords(pInv.querySelector('.lead')), cells: invCells, note: pInv.querySelector('.note') };
  const dressText = { lead: pDress.querySelector('.lead'), cards: dressCards, note: pDress.querySelector('.note') };
  gsap.set([...invText.words, ...invCells, invText.note, dressText.lead, ...dressCards, dressText.note], { opacity: 0 });

  function placeStations() {
    const fov = camera.fov;
    // slide 2: 3D heading on top of the page heading, gold frames behind the four details
    const h2 = pInv.querySelector('h2');
    const [hr, ...cells] = measureIn(pInv, [h2, ...invCells]);
    const hw = planeRect(hr, 0, 0, SD, fov);
    const sc = (hw.w * 1.02) / invited.size.x;
    invited.group.scale.setScalar(sc);
    invited.group.position.set(hw.x, hw.y - hw.h * 0.08, STATION.invited);
    cells.forEach((r, i) => { const w = planeRect(r, 0, 0, SD, fov); invFrames.place(invFrames.list[i], w.x, w.y, STATION.invited - 0.05, w.w * 0.94, w.h * 0.9); });
    // slide 4: frames behind the two dress-code cards
    measureIn(pDress, dressCards).forEach((r, i) => { const w = planeRect(r, 0, 0, SD, fov); dressFrames.place(dressFrames.list[i], w.x, w.y, STATION.dress - 0.05, w.w, w.h); });
    // slide 5: a gold frame behind the RSVP form
    if (rsvpBox) { const w = planeRect(measureIn(pRsvp, [rsvpBox])[0], 0, 0, SD, fov); rsvpFrames.place(rsvpFrames.list[0], w.x, w.y, STATION.rsvp - 0.05, w.w, w.h); }
  }

  function layout() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    composer.setSize(innerWidth, innerHeight);
    bloom.resolution.set(innerWidth, innerHeight);
    const pr = renderer.getPixelRatio();
    for (const m of [title.strokeMat, invited.strokeMat, stars.mat, dust.mat, dust2.mat, sparks.mat]) m.uniforms.uPR.value = pr;
    F = measureFinal(camera, title);
    placeStations();
    const keep = { ...C }, t = tl ? tl.time() : 0;
    if (tl) tl.kill();
    tl = buildTimeline(S, C, F, parts);
    if (cur === 0 && !flight) { if (calm) tl.seek('hold'); else { tl.seek(t); tl.play(); } }
    else { tl.pause(); Object.assign(C, keep); }
  }

  /* camera poses for each slide */
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  function progPose(s, out) {
    // trail behind the drawing head and look at it, so the newest markers are always in view
    timeline.path.getPointAt(THREE.MathUtils.clamp(s - 0.1, 0, 1), tmpA);
    timeline.path.getPointAt(THREE.MathUtils.clamp(s, 0, 1), tmpB);
    out.px = tmpA.x + 3.5; out.py = tmpA.y + 3; out.pz = tmpA.z + 6;
    out.tx = tmpB.x; out.ty = tmpB.y + 0.6; out.tz = tmpB.z;
    return out;
  }
  function pose(i) {
    if (i === 0) return { px: F.x, py: F.y, pz: F.D, tx: F.x, ty: F.y, tz: 0 };
    if (i === 1) return { px: 0, py: 0, pz: STATION.invited + SD, tx: 0, ty: 0, tz: STATION.invited };
    if (i === 2) return progPose(0, {});
    if (i === 3) return { px: 0, py: 0, pz: STATION.dress + SD, tx: 0, ty: 0, tz: STATION.dress };
    return { px: 0, py: 0, pz: STATION.rsvp + SD, tx: 0, ty: 0, tz: STATION.rsvp };
  }

  /* entrances (play once each time a slide is reached) and resets (once it is out of view) */
  function resetSlide(i) {
    if (i === 1) { gsap.set(I, { progress: 0, pen: 0, outline: 1, solid: 0, depth: 0.03, halo: 0, f0: 0, f1: 0, f2: 0, f3: 0 }); gsap.set([...invText.words, ...invCells, invText.note], { opacity: 0 }); }
    if (i === 2) { gsap.set(P, { line: 0, s: 0 }); }
    if (i === 3) { gsap.set(D, { f0: 0, f1: 0 }); gsap.set([dressText.lead, ...dressCards, dressText.note], { opacity: 0 }); }
    if (i === 4) gsap.set(R, { f0: 0 });
  }
  function entrance(i) {
    const e = gsap.timeline({ defaults: { ease: 'power2.out' } });
    if (i === 1) {
      e.to(I, { pen: 1, duration: 0.3 }, 0)
        .to(I, { progress: 1, duration: 2.6, ease: 'sine.inOut' }, 0.1)
        .to(I, { pen: 0, duration: 0.4 }, 2.6)
        .to(I, { solid: 1, depth: 1, duration: 1, ease: 'power3.out' }, 2.6)
        .to(I, { outline: 0, halo: 1, duration: 1 }, 2.9)
        .to(invText.words, { opacity: 1, duration: 0.5, stagger: 0.025 }, 0.4)
        ;
      ['f0', 'f1', 'f2', 'f3'].forEach((k, j) => e.to(I, { [k]: 1, duration: 1.1, ease: 'back.out(1.4)' }, 1.2 + j * 0.18));
      e.to(invCells, { opacity: 1, duration: 0.7, stagger: 0.18 }, 1.6).to(invText.note, { opacity: 1, duration: 0.8 }, 2.8);
    }
    if (i === 2) {
      e.to(P, { s: 1, duration: 11, ease: 'sine.inOut', onUpdate: () => { P.line = Math.min(1, P.s + 0.04); progPose(P.s, C); } }, 0)
        // then ease back and up a little so the last part of the evening stays in view
        .to(C, { px: '+=3', py: '+=2.5', pz: '+=7', ty: '+=0.4', duration: 3, ease: 'power2.inOut' }, 11.2);
    }
    if (i === 3) {
      e.to(dressText.lead, { opacity: 1, duration: 0.8 }, 0)
        .to(D, { f0: 1, duration: 1.2, ease: 'back.out(1.3)' }, 0.3)
        .to(D, { f1: 1, duration: 1.2, ease: 'back.out(1.3)' }, 0.5)
        .to(dressCards, { opacity: 1, duration: 0.8, stagger: 0.2 }, 0.8)
        .to(dressText.note, { opacity: 1, duration: 0.8 }, 1.8);
    }
    if (i === 4) e.to(R, { f0: 1, duration: 1.2, ease: 'back.out(1.3)' }, 0);
    if (calm) e.progress(1);
    return e;
  }

  /* the camera flight between slides */
  function goTo(next) {
    if (next === cur) return;
    const prev = cur; cur = next;
    if (flight) flight.kill();
    if (entry) { entry.kill(); entry = null; }
    if (prev === 0) tl.pause();
    const to = pose(next);
    const f = gsap.timeline({ onComplete: () => {
      flight = null;
      if (next === 0) { tl.seek('hold'); if (!calm) tl.play(); }
      else entry = entrance(next);
    } });
    if (calm) { f.set(C, to); }
    else {
      const lift = { px: (C.px + to.px) / 2, py: Math.max(C.py, to.py) + 2.2, pz: (C.pz + to.pz) / 2, tx: (C.tx + to.tx) / 2, ty: (C.ty + to.ty) / 2, tz: (C.tz + to.tz) / 2 };
      if (prev === 0 && next > 0) {
        // push straight through the gold title, then on into the night
        f.to(S, { bright: 1, duration: 0.3 }, 0)
          .to(C, { keyframes: [
            { px: F.x, py: F.y, pz: -1.5, tx: F.x, ty: F.y, tz: -20, duration: 1.0, ease: 'power2.in' },
            { ...to, duration: 1.5, ease: 'power3.out' },
          ] }, 0);
      } else {
        f.to(C, { keyframes: [{ ...lift, duration: 1.1, ease: 'power2.in' }, { ...to, duration: 1.3, ease: 'power3.out' }] }, 0);
      }
      f.to(S, { warp: 1, duration: 1.0, ease: 'power2.in' }, 0).to(S, { warp: 0, duration: 1.3, ease: 'power2.out' }, 1.1);
    }
    flight = f;
    // reset the slide we left once the camera is away from it
    if (prev > 0) gsap.delayedCall(calm ? 0 : 2.6, () => { if (cur !== prev) resetSlide(prev); });
  }
  document.addEventListener('panel', (e) => goTo(e.detail));

  /* render loop: reads state only, allocates nothing */
  const clock = new THREE.Clock();
  const penPos = new THREE.Vector3(), look = new THREE.Vector3(), proj = new THREE.Vector3();
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  let raf = 0, running = true;

  function applyWriter(w, st, now) {
    const u = w.strokeMat.uniforms;
    u.uPen.value = st.pen; u.uProgress.value = st.progress; u.uFade.value = st.outline; u.uDissolve.value = st.dissolve;
    w.front.opacity = w.side.opacity = st.solid;
    w.solid.visible = st.solid > 0.001;
    w.stroke.visible = st.progress > 0 && st.outline > 0.001;
    w.solid.scale.z = st.depth;
    w.halo.material.opacity = st.halo * 0.35 * (0.9 + 0.1 * Math.sin(now * 0.7));
  }
  function penOn(w, st, now) { // pen sits on the exact outline point being revealed
    const idx = Math.min(w.N - 1, Math.floor(st.progress * (w.N - 1)));
    penPos.set(w.outline[idx * 3], w.outline[idx * 3 + 1], 0.05);
    w.group.localToWorld(penPos);
    if (st.pen > 0.05) sparks.emit(penPos.x, penPos.y, penPos.z, now, 3, 0.45 * w.group.scale.x);
  }

  function frame() {
    raf = 0;
    if (!running) return;
    const now = clock.getElapsedTime();
    for (const m of [title.strokeMat, invited.strokeMat, stars.mat, dust.mat, dust2.mat, sparks.mat]) m.uniforms.uTime.value = now;

    const bright = cur === 0 ? S.bright : 1;
    stars.mat.uniforms.uBright.value = bright;
    stars.mat.uniforms.uWarp.value = S.warp;
    dust.mat.uniforms.uBright.value = bright * 0.8;
    dust2.mat.uniforms.uBright.value = D.f0 * 0.9;
    atmo.material.opacity = bright * 0.9;
    atmo.position.set(C.tx, C.ty + 4, C.tz - 40);
    for (let i = 0; i < stars.layers.length; i++) stars.layers[i].position.x = Math.sin(now * 0.02 + i) * (i + 1) * 0.6;

    applyWriter(title, S, now);
    applyWriter(invited, I, now);

    // whichever heading is being written owns the pen
    let penAlpha = 0;
    if (cur === 1 && I.pen > 0.001) { penOn(invited, I, now); penAlpha = I.pen; pen.scale.setScalar(invited.group.scale.x * 0.8); }
    else {
      pen.scale.setScalar(1);
      if (S.progress > 0) penOn(title, S, now);
      else { approach.getPoint(S.approach, penPos); if (S.pen > 0.05 && S.approach > 0) sparks.emit(penPos.x, penPos.y, penPos.z, now, 2, 0.25); }
      penAlpha = S.pen;
    }
    pen.position.copy(penPos);
    pen.visible = penAlpha > 0.001;
    core.material.opacity = penAlpha;
    aura.material.opacity = penAlpha * (0.45 + 0.1 * Math.sin(now * 9));
    lights.pen.position.copy(penPos); lights.pen.position.z += 0.6;
    lights.pen.intensity = penAlpha * 6;
    if (penAlpha > 0.05) dust.mat.uniforms.uPen.value.copy(penPos); else dust.mat.uniforms.uPen.value.set(99, 99, 99);

    // slide 2 & 4 frames flip in (edge-on -> facing), slide 4 cards sway gently
    invFrames.list.forEach((f, i) => { const v = I['f' + i]; f.g.visible = v > 0.001; f.inner.rotation.y = (1 - v) * Math.PI / 2; f.glass.material.opacity = 0.38 * v; });
    rsvpFrames.list.forEach((f) => { const v = R.f0; f.g.visible = v > 0.001; f.inner.rotation.y = (1 - v) * Math.PI / 2; });
    dressFrames.list.forEach((f, i) => { const v = D['f' + i]; f.g.visible = v > 0.001; f.inner.rotation.y = (1 - v) * Math.PI / 2 + (i ? -1 : 1) * Math.sin(now * 0.4 + i) * 0.04 * v; });

    // slide 3 timeline: line draws on, markers light up as the camera passes, labels follow their markers
    const drawn = Math.floor(P.line * timeline.total / 3) * 3;
    timeline.line.geometry.setDrawRange(0, drawn);
    timeline.line.visible = drawn > 0;
    const onProg = cur === 2 && !flight;
    for (let i = 0; i < timeline.markers.length; i++) {
      const m = timeline.markers[i];
      const lit = THREE.MathUtils.clamp((P.line - m.u) * 25, 0, 1);
      m.g.scale.setScalar(Math.max(0.001, lit));
      m.stem.visible = lit > 0.01;
      m.gem.rotation.y = now * 0.6 + i;
      m.halo.material.opacity = lit * (0.55 + 0.25 * Math.sin(now * 2 + i));
      const el = labels[i];
      if (onProg && lit > 0.01) {
        proj.copy(m.g.position); proj.project(camera);
        const vis = proj.z < 1 && Math.abs(proj.x) < 1.2 && Math.abs(proj.y) < 1.2;
        el.style.opacity = vis ? lit : 0;
        el.style.transform = `translate(${(proj.x * 0.5 + 0.5) * innerWidth}px, ${(-proj.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, ${m.it.milestone ? -160 : i % 2 ? 70 : -150}%)`;
      } else if (el.style.opacity !== '0') el.style.opacity = 0;
    }

    lights.key.intensity = 3.0 + Math.sin(now * 0.35) * 0.25;
    lights.rim.position.x = -2 + Math.sin(now * 0.2) * 2;
    bloom.strength = S.bloom + S.warp * 0.35;

    // camera with subtle parallax + breathing
    par.x += (par.tx - par.x) * 0.04; par.y += (par.ty - par.y) * 0.04;
    const breathe = calm ? 0 : Math.sin(now * 0.25) * 0.06;
    camera.position.set(C.px + par.x, C.py + par.y + breathe, C.pz);
    look.set(C.tx, C.ty, C.tz);
    camera.lookAt(look);

    composer.render();
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && running) raf = requestAnimationFrame(frame); }

  addEventListener('pointermove', (e) => {
    if (calm) return;
    par.tx = (e.clientX / innerWidth - 0.5) * 0.35;
    par.ty = -(e.clientY / innerHeight - 0.5) * 0.2;
  }, { passive: true });

  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { layout(); kick(); }, 120); });
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { if (cur === 0 && !flight && !calm) tl.play(); kick(); } else tl.pause();
  });

  // F toggles full screen
  const fs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  addEventListener('keydown', (e) => { if ((e.key === 'f' || e.key === 'F') && !e.target.matches('input,select,textarea')) fs(); });

  addEventListener('pagehide', () => {
    running = false; tl.kill(); flight?.kill(); entry?.kill(); cancelAnimationFrame(raf);
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    });
    scene.environment?.dispose();
    composer.dispose(); renderer.dispose();
  });

  layout();
  if (!calm) tl.play();
  kick();
}

const ready = document.fonts ? document.fonts.ready : Promise.resolve();
ready.then(() => requestAnimationFrame(main));
