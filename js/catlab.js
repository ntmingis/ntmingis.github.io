// Cat Lab v3: a black cat made of ~16k terminal glyphs, centred on screen. Scrolling unravels it into a bundle of
// optical fibers (back of the head first), then turns the same particles into each project's exhibit
// (container, document, agent graph), and finally back into the cat studying and sleeping.
// Three.js renders; GSAP ScrollTrigger + Lenis drive the scroll; everything is self-hosted.
import * as THREE from "./vendor/three.module.min.js";
import { EffectComposer } from "./vendor/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/jsm/postprocessing/OutputPass.js";
import { buildShapesAsync, BUILD_STEPS, PART, AGENT, SOURCES, CORE } from "./shapes.js";

const { gsap, ScrollTrigger, ScrambleTextPlugin, Lenis } = window;
gsap.registerPlugin(ScrollTrigger, ScrambleTextPlugin);

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 760px)").matches;
// below 1100px the text stacks under the object: the camera pulls back and aims low to lift it into the top half
let stacked = innerWidth < 1100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const canvas = document.querySelector("#lab");
let renderer;
// boot screen: one line per real build step, so the wait before the cat appears is shown, not hidden
const boot = document.querySelector("[data-boot]"), bootLog = document.querySelector("[data-boot-log]"), bootBar = document.querySelector("[data-boot-bar]");
function bootLine(txt, cls = "") { if (!bootLog) return; const li = document.createElement("li"); li.textContent = txt; if (cls) li.className = cls; bootLog.append(li); }
const bootStart = performance.now();
// stays at least ~0.8 s so a fast machine does not just flash it; every line on it is a real step
function bootDone() { if (!boot) return; setTimeout(() => { boot.classList.add("done"); setTimeout(() => boot.remove(), 700); }, Math.max(0, 800 - (performance.now() - bootStart))); }
bootLine("catlab · booting");
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" }); }
catch (e) { document.documentElement.classList.add("no-webgl"); bootDone(); throw e; }
bootLine("[ ok ] webgl renderer");
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040605);
scene.fog = new THREE.FogExp2(0x040605, 0.16);
const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 40);
const world = new THREE.Group(); scene.add(world);        // moved per section so the exhibit sits beside the text

// ---------- glyph atlas: 16 x 4 terminal characters ----------
const GLYPHS = "01ｱｲｳｴｵｶｷｸｹｺｻｼｽｾ<>{}[]#$%&=+*:;/\\|ABCDEFGHIJKLMNOPQRSTUVWXYZ~^?!@0101";
const atlasC = document.createElement("canvas"); atlasC.width = 1024; atlasC.height = 256;
const atlasTex = new THREE.CanvasTexture(atlasC); atlasTex.flipY = false;   // gl_PointCoord.y runs top-down, like the canvas rows
function drawAtlas() {
  const g = atlasC.getContext("2d");
  g.clearRect(0, 0, 1024, 256); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "600 50px 'JetBrains Mono', ui-monospace, monospace";
  for (let i = 0; i < 64; i++) g.fillText(GLYPHS[i] || "0", (i % 16) * 64 + 32, Math.floor(i / 16) * 64 + 34);
  atlasTex.needsUpdate = true;
}
drawAtlas();

const glyphMat = new THREE.ShaderMaterial({
  uniforms: { uAtlas: { value: atlasTex }, uTime: { value: 0 }, uScale: { value: 1 }, uPulse: { value: new THREE.Vector4(0, 0, 0, -10) } },
  vertexShader: /* glsl */`
    attribute vec3 color; attribute float aGlyph; attribute float aSize; attribute float aRand; attribute float aDot;
    uniform float uTime; uniform float uScale; uniform vec4 uPulse;
    varying vec3 vColor; varying float vGlyph; varying float vAlpha; varying float vDot;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec4 mv = viewMatrix * wp;
      gl_Position = projectionMatrix * mv;
      // a click sends a ring of light through the cloud (the "purr")
      float r = distance(wp.xyz, uPulse.xyz), front = (uTime - uPulse.w) * 1.6;
      float ring = exp(-pow((r - front) * 9.0, 2.0)) * exp(-(uTime - uPulse.w) * 1.2);
      vColor = color * (1.0 + ring * 2.5);
      gl_PointSize = aSize * uScale / -mv.z * (1.0 + ring * 0.6) * mix(1.0, 0.55, aDot);
      vDot = aDot;
      float flick = step(0.82, aRand);
      vGlyph = floor(mod(aGlyph + floor(uTime * (1.0 + aRand * 5.0)) * flick, 64.0));
      vAlpha = 1.0;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uAtlas; varying vec3 vColor; varying float vGlyph; varying float vAlpha; varying float vDot;
    void main() {
      vec2 cell = vec2(mod(vGlyph, 16.0), floor(vGlyph / 16.0));
      vec2 uv = (cell + vec2(gl_PointCoord.x, gl_PointCoord.y)) / vec2(16.0, 4.0);
      // glyphs for the cat, soft round dots for fibers; particles blend between the two while morphing
      float dotA = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5));
      float a = mix(texture2D(uAtlas, uv).a, dotA, vDot);
      if (a < 0.05) discard;
      gl_FragColor = vec4(vColor * a, a * vAlpha);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
});

// ---------- the particle cloud ----------
const N = small ? 11000 : 16000;
bootLine("[ ok ] glyph atlas ............... 64/64");
const shapes = await buildShapesAsync(N, small ? 8000 : 12000, (txt, k) => {
  bootLine("[ ok ] " + txt);
  if (bootBar) bootBar.style.transform = `scaleX(${k / BUILD_STEPS})`;
});
const geo = new THREE.BufferGeometry();
const posAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
const colAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
const dotAttr = new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
const glyph = new Float32Array(N), size = new Float32Array(N), rnd = new Float32Array(N);
for (let i = 0; i < N; i++) { glyph[i] = Math.floor(Math.random() * 64); rnd[i] = Math.random(); size[i] = 26 + Math.random() * 16; }
geo.setAttribute("position", posAttr); geo.setAttribute("color", colAttr);
geo.setAttribute("aGlyph", new THREE.BufferAttribute(glyph, 1));
geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
geo.setAttribute("aDot", dotAttr);
const cloud = new THREE.Points(geo, glyphMat); cloud.frustumCulled = false; world.add(cloud);

// morph state: from (snapshot) -> to (target shape, animated every frame)
const fromP = new Float32Array(N * 3), fromC = new Float32Array(N * 3), tgtP = new Float32Array(N * 3), tgtC = new Float32Array(N * 3);
const delay = new Float32Array(N), fromD = new Float32Array(N);
const offs = new Float32Array(N * 3), vel = new Float32Array(N * 3);   // cursor repulsion springs
let target = shapes.sit, targetName = "sit", morphT = 1, morphDur = 1.8;
fromP.set(shapes.sit.pos); fromC.set(shapes.sit.col);
// start as a scattered cloud that assembles into the cat
for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 3; fromP[i * 3] = Math.cos(a) * r; fromP[i * 3 + 1] = Math.random() * 3.5 - 0.5; fromP[i * 3 + 2] = Math.sin(a) * r * 0.4 - 1.5; fromC[i * 3] = 0.03; fromC[i * 3 + 1] = 0.09; fromC[i * 3 + 2] = 0.05; }
morphT = 0;
function morphTo(name, dur = 1.8) {
  if (name === targetName) return;
  const p = posAttr.array, c = colAttr.array;
  fromP.set(p); fromC.set(c); fromD.set(dotAttr.array);
  const wasCat = targetName === "sit" || targetName === "study" || targetName === "sleep";
  target = shapes[name]; targetName = name; morphT = reduce ? 1 : 0; morphDur = dur;
  if (name === "core" && wasCat) {
    // the cat unravels from the back of its head forward (the fiber-optic dissolve)
    unravelDelays();
  } else {
    // particles leave in a wave from bottom to top, with some noise
    for (let i = 0; i < N; i++) delay[i] = clamp(target.pos[i * 3 + 1] / 2.2, 0, 1) * 0.35 + Math.random() * 0.15;
  }
}

// back of the head first, then top to bottom; uses the fixed per-particle random so scrubbing back and forth is repeatable.
// Delays stay <= 0.5 so every particle finishes by morphT = 1.
function unravelDelays() {
  for (let i = 0; i < N; i++) delay[i] = clamp((fromP[i * 3 + 2] + 0.5) / 1.05, 0, 1) * 0.36 + clamp((1.5 - fromP[i * 3 + 1]) / 1.5, 0, 1) * 0.07 + rnd[i] * 0.07;
}
// Scroll-scrubbed unravel between whoami and summary: the scroll position, not a timer, drives the morph.
let scrubbing = false, scrubP = 0, scrubST = null;
function startScrub() {
  if (scrubbing) return;
  const from = shapes[SECTIONS[0].shape()];
  fromP.set(from.pos); fromC.set(from.col); fromD.set(from.dot);
  target = shapes.core; targetName = "core"; scrubbing = true;
  unravelDelays();
}

// ---------- room: floor grid, glow, background code rain ----------
{
  const grid = new THREE.GridHelper(14, 56, 0x1f4d36, 0x0f2219); grid.position.y = -0.002; scene.add(grid);
  const glowC = document.createElement("canvas"); glowC.width = glowC.height = 128;
  const gg = glowC.getContext("2d"), rg = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, "rgba(127,215,166,0.22)"); rg.addColorStop(1, "rgba(127,215,166,0)"); gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowC), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.003; world.add(glow);
}
const RAIN = small ? 400 : 700;
const rainGeo = new THREE.BufferGeometry();
{
  const p = new Float32Array(RAIN * 3), gl = new Float32Array(RAIN), sz = new Float32Array(RAIN), rr = new Float32Array(RAIN), cc = new Float32Array(RAIN * 3);
  const cols = 90;
  for (let i = 0; i < RAIN; i++) {
    const col = i % cols, x = -7 + col * (14 / cols), z = -4.5 - (col % 3) * 0.6;
    p.set([x, Math.random() * 6, z], i * 3); gl[i] = Math.random() * 64; sz[i] = 30; rr[i] = Math.random();
    const b = 0.03 + Math.random() * 0.04; cc.set([0.4 * b, 1 * b, 0.6 * b], i * 3);
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(p, 3)); rainGeo.setAttribute("color", new THREE.BufferAttribute(cc, 3));
  rainGeo.setAttribute("aGlyph", new THREE.BufferAttribute(gl, 1)); rainGeo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1)); rainGeo.setAttribute("aRand", new THREE.BufferAttribute(rr, 1));
}
const rain = new THREE.Points(rainGeo, glyphMat); rain.frustumCulled = false; scene.add(rain);
const rainSpeed = new Float32Array(RAIN).map(() => 0.4 + Math.random() * 1.2);

// ---------- two butterflies, they wander around the cat ----------
function wingTex(hex) {
  // one wing (upper + lower lobe) drawn from the body outward; the mesh mirrors it for the other side
  const c = document.createElement("canvas"); c.width = 128; c.height = 128; const g = c.getContext("2d");
  const up = new Path2D(); up.moveTo(4, 60); up.bezierCurveTo(20, 4, 92, -6, 120, 22); up.bezierCurveTo(124, 46, 84, 62, 4, 64); up.closePath();
  const lo = new Path2D(); lo.moveTo(4, 64); lo.bezierCurveTo(54, 66, 92, 86, 82, 112); lo.bezierCurveTo(64, 126, 26, 110, 4, 70); lo.closePath();
  for (const [path, a] of [[up, 1], [lo, 0.85]]) {
    const grd = g.createLinearGradient(0, 64, 120, 30);
    grd.addColorStop(0, "rgba(10,14,12,0.9)"); grd.addColorStop(0.35, hex); grd.addColorStop(1, "#ffffff");
    g.globalAlpha = a; g.fillStyle = grd; g.fill(path);
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 2; g.stroke(path);
  }
  g.globalAlpha = 0.5; g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 1.5;          // veins
  for (const [x, y] of [[100, 18], [110, 40], [70, 100], [50, 108]]) { g.beginPath(); g.moveTo(6, 64); g.quadraticCurveTo((6 + x) / 2, (64 + y) / 2 + 6, x, y); g.stroke(); }
  g.globalAlpha = 1; g.fillStyle = "rgba(255,255,255,0.8)";
  for (const [x, y] of [[104, 26], [92, 18], [74, 98]]) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const flies = ["#7fd7a6", "#f2b366"].map((hex, i) => {
  const grp = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ map: wingTex(hex), transparent: true, side: THREE.DoubleSide, depthWrite: false });
  mat.color.setScalar(1.15);
  const L = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), mat), R = L.clone();
  L.geometry = L.geometry.clone().translate(0.065, 0, 0); R.geometry = L.geometry; R.scale.x = -1;
  const wl = new THREE.Group(), wr = new THREE.Group(); wl.add(L); wr.add(R); grp.add(wl, wr);
  grp.position.set(-0.8 + i * 1.6, 1.3 + (i % 2) * 0.4, 0.3); world.add(grp);
  return { grp, wl, wr, v: new THREE.Vector3(), t: new THREE.Vector3(), re: 0, flee: 0, ph: i };
});
function updateFlies(dt, t) {
  const perch = new THREE.Vector3(...shapes.def.sleep.pivots.perch);   // on the sleeping cat's back
  for (const f of flies) {
    if (f === flies[0] && targetName === "sleep" && morphT > 0.95) {
      // one butterfly settles on the sleeping cat and slowly opens and closes its wings
      const d = perch.clone().sub(f.grp.position);
      if (d.length() < 0.03) { f.grp.position.copy(perch); f.v.set(0, 0, 0); f.ph += dt * 1.3; const o = 0.25 + Math.max(0, Math.sin(f.ph)) * 1.0; f.wl.rotation.y = o; f.wr.rotation.y = -o; f.grp.rotation.set(0, 0.6, 0); continue; }
      f.v.lerp(d.setLength(Math.min(0.6, d.length() * 2)), 0.08); f.grp.position.addScaledVector(f.v, dt);
      f.ph += dt * 14; const flap = Math.sin(f.ph) * 1.1; f.wl.rotation.y = flap; f.wr.rotation.y = -flap; continue;
    }
    if ((f.re -= dt) <= 0) { f.t.set(-1.1 + Math.random() * 2.2, 0.5 + Math.random() * 1.5, -0.4 + Math.random() * 1.1); f.re = 2 + Math.random() * 3; }
    const max = f.flee > 0 ? 2.4 : cat.state === "sleep" ? 0.35 : 0.8;
    const acc = f.t.clone().sub(f.grp.position).multiplyScalar(1.6).add(new THREE.Vector3(Math.sin(t * 3 + f.ph) * 0.8, Math.cos(t * 2.4 + f.ph) * 0.8, Math.sin(t * 1.7 + f.ph * 2) * 0.5));
    f.v.addScaledVector(acc, dt); if (f.v.length() > max) f.v.setLength(max);
    f.grp.position.addScaledVector(f.v, dt); f.flee = Math.max(0, f.flee - dt);
    f.ph += dt * (cat.state === "sleep" ? 8 : 20);
    const flap = Math.sin(f.ph) * 1.1; f.wl.rotation.y = flap; f.wr.rotation.y = -flap;
    f.grp.lookAt(f.grp.position.clone().add(new THREE.Vector3(f.v.x, 0, f.v.z + 0.001)));
  }
}

// ---------- "Z" glyphs drifting up from the sleeping cat's nose ----------
const ZN = 5, zGeo = new THREE.BufferGeometry();
zGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ZN * 3), 3));
zGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ZN * 3), 3));
zGeo.setAttribute("aGlyph", new THREE.BufferAttribute(new Float32Array(ZN).fill(GLYPHS.indexOf("Z")), 1));
zGeo.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(ZN).map((_, i) => 95 + i * 22), 1));
zGeo.setAttribute("aRand", new THREE.BufferAttribute(new Float32Array(ZN), 1));
zGeo.setAttribute("aDot", new THREE.BufferAttribute(new Float32Array(ZN), 1));
const zzz = new THREE.Points(zGeo, glyphMat); zzz.frustumCulled = false; world.add(zzz);
let zFade = 0;
function updateZzz(dt, t) {
  zFade = clamp(zFade + dt * (targetName === "sleep" && morphT > 0.9 ? 0.5 : -2), 0, 1);
  const p = zGeo.attributes.position.array, c = zGeo.attributes.color.array, n = shapes.def.sleep.pivots.nose;
  for (let i = 0; i < ZN; i++) {
    const ph = (t * 0.16 + i / ZN) % 1, f = Math.sin(ph * Math.PI) * zFade * (0.7 + cat.sigh * 0.4);
    p[i * 3] = n[0] - 0.02 + ph * 0.12 + Math.sin(ph * 6 + i) * 0.03; p[i * 3 + 1] = n[1] + 0.28 + ph * 0.42;   // straight up, clear of the text columns p[i * 3 + 2] = n[2] - ph * 0.15;
    c[i * 3] = 0.75 * f; c[i * 3 + 1] = 1.1 * f; c[i * 3 + 2] = 0.85 * f;
  }
  zGeo.attributes.position.needsUpdate = true; zGeo.attributes.color.needsUpdate = true;
}

// ---------- the cat's mind ----------
const cat = {
  state: "awake", manual: null, look: new THREE.Vector2(), yaw: 0, pitch: 0, blink: 0, nextBlink: 2,
  swat: 0, swatSide: 1, swatCool: 2, prey: null, typing: 0, keyHit: new Float32Array(48), nextKey: 0, lift: [0, 0], liftGoal: [0, 0], ear: 0, purr: 0,
  // study: typing comes in bursts with pauses to think; the screen's light reacts to results
  pauseT: 4, pauseLen: 1.5, tilt: 0, earBack: 0, happy: 0, screen: { mode: "type", t: 0 }, keyGlow: 0,
  // sleep: slow breathing with the odd deep sigh, dream twitches of ear, tail tip and paw
  sigh: 0, nextSigh: 9, earTwitch: 0, earSide: 0, tailFlick: 0, pawTwitch: 0, nextTwitch: 4
};
const SCREEN = { type: [0.35, 0.95, 0.62], fail: [1, 0.3, 0.36], pass: [0.55, 1, 0.72] };
const screenLight = [0, 0, 0];
const VN_HOUR = () => (new Date().getUTCHours() + 7) % 24 + new Date().getUTCMinutes() / 60;
function schedule() { const h = VN_HOUR(); return h >= 22 || h < 5 ? "sleep" : h >= 12 ? "study" : "awake"; }

// ---------- pointer ----------
const ndc = new THREE.Vector2(9, 9), ray = new THREE.Raycaster();
let pointerSeen = 0;
addEventListener("pointermove", (e) => { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pointerSeen = performance.now(); });
addEventListener("pointerleave", () => ndc.set(9, 9));
const tmpV = new THREE.Vector3(), localRayO = new THREE.Vector3(), localRayD = new THREE.Vector3();

// ---------- per-frame animation of the target shape ----------
function rotateAround(p, piv, yaw, pitch, roll = 0) {
  let x = p[0] - piv[0], y = p[1] - piv[1], z = p[2] - piv[2];
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [x, y] = [x * c - y * s, x * s + y * c]; }
  if (pitch) { const c = Math.cos(pitch), s = Math.sin(pitch); [y, z] = [y * c - z * s, y * s + z * c]; }
  if (yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); [x, z] = [x * c + z * s, -x * s + z * c]; }
  p[0] = x + piv[0]; p[1] = y + piv[1]; p[2] = z + piv[2];
}
const P = [0, 0, 0];
function animateTarget(t, dt) {
  const s = target, isCat = targetName === "sit" || targetName === "study" || targetName === "sleep";
  const def = targetName === "sleep" ? shapes.def.sleep : shapes.def.sit;
  const sleeping = targetName === "sleep", studying = targetName === "study";
  const breathe = Math.sin(t * 1.7) * 0.012;
  // asleep: ~22 breaths a minute, a deeper sigh now and then
  const br = Math.sin(t * 2.3) * 0.016 + cat.sigh * 0.045;
  const scan = Math.sin(t * 0.9) * 0.45;                       // container: Falco ring sweeping
  const payload = [Math.sin(t * 0.7) * 0.3, Math.sin(t * 1.3) * 0.18, Math.cos(t * 0.9) * 0.2];
  const caught = Math.abs(0.75 + scan - (0.8 + payload[1])) < 0.08;
  const magY = 0.82 + 0.5 - ((t * 0.18) % 1) * 1.15, magX = Math.sin(t * 0.6) * 0.15;   // document: magnifier sliding down
  const blinkOpen = cat.blink > 0 ? Math.abs(Math.cos(cat.blink * Math.PI)) : 1;
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    P[0] = s.pos[i3]; P[1] = s.pos[i3 + 1]; P[2] = s.pos[i3 + 2];
    let r = s.col[i3], g = s.col[i3 + 1], b = s.col[i3 + 2];
    const part = s.part[i];
    if (part === PART.DUST) {
      P[1] += Math.sin(t * 0.3 + s.aux[i] * 40) * 0.08; P[0] += Math.cos(t * 0.2 + s.aux[i] * 30) * 0.08;
    } else if (isCat) {
      if (part === PART.BODY) {
        if (sleeping) { const c = def.pivots.center; P[0] = c[0] + (P[0] - c[0]) * (1 + br); P[1] = c[1] + (P[1] - c[1]) * (1 + br * 1.6); P[2] = c[2] + (P[2] - c[2]) * (1 + br); }
        else P[1] += (P[1] - 0.05) * breathe;
      } else if ((part === PART.LEGL || part === PART.LEGR) && !sleeping) P[1] += (P[1] - 0.05) * breathe;
      if (part === PART.HEAD || part === PART.EAR || part === PART.EYE) {
        if (part === PART.EYE && def.eyes) {
          // rebuild the eye from (u, v): blink squashes v, the slit pupil follows the look direction
          const e = def.eyes, side = s.aux[i], u = s.eu[i], v = s.ev[i];
          P[0] = side * e.x + u * e.w; P[1] = e.y + v * e.h * blinkOpen; P[2] = e.z;
          const pu = cat.look.x * 0.45, pv = -cat.look.y * 0.4, pw = targetName === "study" ? 0.16 : 0.12 + cat.purr * 0.25 + (cat.swat > 0 ? 0.25 : 0);
          if (Math.abs(u - pu) < pw * Math.sqrt(Math.max(0, 1 - (v - pv) * (v - pv))) ) { r = 0; g = 0; b = 0; }
          else if (blinkOpen < 0.3) { r *= 0.3; g *= 0.3; b *= 0.3; }
        }
        if (sleeping) {
          if (part === PART.EAR && cat.earTwitch > 0) {
            const right = P[0] > (def.pivots.earL[0] + def.pivots.earR[0]) / 2; if (right === (cat.earSide > 0)) rotateAround(P, right ? def.pivots.earR : def.pivots.earL, 0, 0, (right ? -1 : 1) * cat.earTwitch * 0.55 * Math.sin(t * 38));
          }
          rotateAround(P, def.pivots.neck, Math.sin(t * 0.21) * 0.035, br * 0.8, 0);   // the head rides the breath
        } else {
          if (part === PART.EAR && cat.ear > 0) rotateAround(P, [Math.sign(P[0]) * 0.14, 1.36, 0.12], 0, 0, Math.sign(P[0]) * cat.ear * 0.5);
          rotateAround(P, def.pivots.neck, cat.yaw, cat.pitch, cat.yaw * -0.25 + cat.tilt);
        }
      } else if (part === PART.TAIL) {
        // a wave that travels from base to tip (each point lags the one before), so the tail bends instead of swinging stiffly
        const u = s.aux[i];
        let a;
        if (sleeping) a = cat.tailFlick * Math.max(0, u - 0.55) * 0.5 * Math.sin(t * 15);
        else {
          const w = cat.happy > 0 ? 5.5 : cat.swat > 0 ? 6 : studying ? 0.9 : 1.4;
          a = Math.sin(t * w - u * 2.6) * (0.1 + u * 0.28) * (cat.happy > 0 ? 1.4 : 1);
        }
        if (a) rotateAround(P, def.pivots.tail, a, 0, 0);
      } else if (part === PART.LEGR && sleeping) {
        if (cat.pawTwitch > 0) P[2] += Math.sin(t * 26) * 0.012 * cat.pawTwitch;
      } else if ((part === PART.LEGR || part === PART.LEGL) && targetName !== "sleep") {
        const right = part === PART.LEGR, piv = right ? def.pivots.shoulderR : def.pivots.shoulderL;
        let pitch = 0, roll = 0;
        if (studying) pitch = -0.5 - cat.lift[right ? 1 : 0] * 0.3;   // reach forward onto the keys, lift to strike
        if (cat.swat > 0 && right === (cat.swatSide > 0)) { pitch = -1.9 * cat.swat; roll = cat.swatSide * 0.6 * cat.swat; }
        if (pitch || roll) rotateAround(P, piv, 0, pitch, roll);
      }
      if (part === PART.PROP) {
        const ax = s.aux[i];
        if (ax === 7) {                                             // keys light up and dip when struck
          const k = s.aux2[i] | 0, h = cat.keyHit[k];
          r += h * 0.6; g += h * 0.4; b += h * 0.5; P[1] -= h * 0.008;
        } else if (ax === 13) {                                     // steam: rise, curl, fade
          const ph = (s.aux2[i] + t * 0.11) % 1, f = Math.sin(ph * Math.PI) * 0.55;
          P[1] += ph * 0.42; P[0] += Math.sin(ph * 7 + s.aux2[i] * 30 + t * 0.8) * 0.035 * ph; P[2] += Math.cos(ph * 5 + s.aux2[i] * 17) * 0.02 * ph;
          r *= f; g *= f; b *= f;
        } else if (ax === 14) {                                     // lid edge catches a little of its own screen light
          r += screenLight[0] * 0.25; g += screenLight[1] * 0.25; b += screenLight[2] * 0.25;
        }
      } else if (studying && s.lit[i] > 0) {
        // the screen lights the face, chest and paws from the front-below; brighter near the screen
        const L = s.lit[i] * clamp(1.25 - Math.abs(P[1] - 0.8) * 1.2, 0, 1);
        r += L * screenLight[0]; g += L * screenLight[1]; b += L * screenLight[2];
      }
    } else {
      const ax = s.aux[i];
      if (ax >= 9 && ax <= 11) {
        // fiber bundle: slow turn, a breath, tips twinkle
        const sw = 1 + Math.sin(t * 1.2 + s.aux2[i] * 6.283) * (ax === 11 ? 0.12 : 0.03);
        P[0] = CORE[0] + (P[0] - CORE[0]) * sw; P[1] = CORE[1] + (P[1] - CORE[1]) * sw; P[2] = CORE[2] + (P[2] - CORE[2]) * sw;
        rotateAround(P, CORE, t * 0.22, Math.sin(t * 0.17) * 0.25, 0);
        if (ax === 10) { const f = 0.75 + 0.5 * Math.max(0, Math.sin(t * 2.2 + s.aux2[i] * 40)); r *= f; g *= f; b *= f; }
      } else if (ax === 1) { P[1] += scan; if (caught) { r = 1; g = 0.35; b = 0.4; } }
      else if (ax === 2) { P[0] += payload[0]; P[1] += payload[1]; P[2] += payload[2]; if (caught) { r = 1.6; g = 0.9; b = 0.4; } }
      else if (ax === 3 || ax === 4) {
        const near = Math.abs(P[1] - magY) < 0.12 && Math.abs(P[0] - magX) < 0.3;
        if (near) { const k = ax === 4 ? 2.2 : 1.6; r *= k; g *= k; b *= k; P[2] += 0.04; }
      } else if (ax === 5) { P[0] += magX; P[1] += magY; }
      else if (ax === 6) {
        // injected payload travels from a poisoned log source toward the agent; most stop at the shield
        const e = s.aux2[i] | 0, ph = (s.aux2[i] % 1 + t * 0.22) % 1, src = SOURCES[e];
        const stop = (s.aux2[i] * 97) % 1 < 0.78 ? 0.62 : 1;   // ~22% get through, echoing the data_relay result
        const q = Math.min(ph, stop);
        P[0] = lerp(src[0], AGENT[0], q); P[1] = lerp(src[1], AGENT[1], q); P[2] = lerp(src[2], AGENT[2], q);
        if (ph > stop) { r = 1; g = 0.7; b = 0.35; }
      }
    }
    tgtP[i3] = P[0]; tgtP[i3 + 1] = P[1]; tgtP[i3 + 2] = P[2];
    tgtC[i3] = r; tgtC[i3 + 1] = g; tgtC[i3 + 2] = b;
  }
}

function updateCat(dt, t) {
  cat.state = cat.manual || schedule();
  cat.nextBlink -= dt; if (cat.nextBlink < 0 && cat.blink === 0) { cat.blink = 0.001; cat.nextBlink = 2 + Math.random() * 4; }
  if (cat.blink > 0) { cat.blink += dt * 5; if (cat.blink >= 1) cat.blink = 0; }
  cat.purr = Math.max(0, cat.purr - dt * 0.5);
  cat.earBack = Math.max(0, cat.earBack - dt * 0.6); cat.happy = Math.max(0, cat.happy - dt);
  cat.ear = Math.max(Math.max(0, Math.sin(t * 0.8) - 0.9) * 10 * (targetName === "sit" ? 1 : 0), cat.earBack * 1.3);
  for (let k = 0; k < 48; k++) cat.keyHit[k] = Math.max(0, cat.keyHit[k] - dt * 3.5);

  // what to look at: the pointer if it moved recently, otherwise the nearest butterfly
  const head = new THREE.Vector3(0, 1.2, 0.2).applyMatrix4(world.matrixWorld);
  let goal = null;
  if (performance.now() - pointerSeen < 1800 && Math.abs(ndc.x) <= 1) {
    ray.setFromCamera(ndc, camera); goal = ray.ray.at(camera.position.distanceTo(head), new THREE.Vector3());
  } else {
    let best = 9; for (const f of flies) { const d = f.grp.getWorldPosition(tmpV).distanceTo(head); if (d < best) { best = d; goal = tmpV.clone(); cat.prey = f; } }
  }
  let yaw = 0, pitch = 0;
  if (targetName === "study") {
    // eyes read a line left to right, then jump back; the head follows a little
    const read = (t * 0.55) % 1, x = read < 0.85 ? -0.4 + read / 0.85 * 0.8 : 0.4 - (read - 0.85) / 0.15 * 0.8;
    pitch = 0.34 + Math.sin(t * 0.4) * 0.03; yaw = x * 0.12; cat.look.set(x, -0.75);
  }
  else if (goal) {
    const d = goal.sub(head);
    yaw = clamp(Math.atan2(d.x, d.z + 1.2), -0.7, 0.7); pitch = clamp(-Math.atan2(d.y, 1.2), -0.45, 0.4);
    cat.look.set(clamp(d.x * 0.9, -1, 1), clamp(d.y * 0.9, -1, 1));
  }
  cat.yaw = lerp(cat.yaw, yaw, 0.08); cat.pitch = lerp(cat.pitch, pitch, 0.08);

  // awake: swat at a butterfly that comes into reach
  cat.swatCool -= dt;
  if (targetName === "sit" && cat.state === "awake" && cat.prey && cat.swatCool <= 0) {
    const p = cat.prey.grp.position;
    if (p.distanceTo(new THREE.Vector3(0, 1.1, 0.45)) < 0.75) { cat.swat = 0.0001; cat.swatSide = p.x >= 0 ? 1 : -1; cat.swatCool = 2.5 + Math.random() * 2; }
  }
  if (cat.swat > 0) {
    cat.swatT = (cat.swatT || 0) + dt; cat.swat = Math.sin(Math.min(1, cat.swatT / 0.55) * Math.PI);
    if (cat.swatT > 0.25 && cat.prey && cat.prey.flee <= 0) { cat.prey.flee = 0.9; cat.prey.v.set(cat.swatSide * 2, 1.4, -0.4); cat.prey.re = 0; }
    if (cat.swatT >= 0.55) { cat.swat = 0; cat.swatT = 0; }
  }
  // study: bursts of typing with alternating paws, then a pause to think (head tilts, paws rest)
  let tiltGoal = 0;
  if (targetName === "study") {
    cat.pauseT -= dt;
    if (cat.pauseT < -cat.pauseLen) { cat.pauseT = 4 + Math.random() * 5; cat.pauseLen = 1 + Math.random() * 1.4; }
    const typing = cat.pauseT > 0 && cat.screen.mode !== "fail";
    cat.nextKey -= dt;
    const side = cat.typing % 2;
    cat.liftGoal[0] = cat.liftGoal[1] = 0;
    if (typing) {
      cat.liftGoal[side] = cat.nextKey > 0.04 ? 1 : 0;
      if (cat.nextKey <= 0) {
        const k = (Math.random() * 3 | 0) * 12 + (side ? 6 : 0) + (Math.random() * 6 | 0);
        cat.keyHit[k] = 1; cat.keyGlow = 1; cat.typing++; cat.nextKey = 0.08 + Math.random() * 0.14 + (Math.random() < 0.1 ? 0.25 : 0);
        typeLine();
      }
    } else tiltGoal = cat.screen.mode === "fail" ? 0.22 : 0.12 * Math.sin(t * 0.7);
    for (const k of [0, 1]) cat.lift[k] = lerp(cat.lift[k], cat.liftGoal[k], 1 - Math.exp(-dt * 22));
    // screen light: soft green while typing, flickers with keystrokes, red on a miss, bright on a pass
    cat.keyGlow = Math.max(0, cat.keyGlow - dt * 4); cat.screen.t = Math.max(0, cat.screen.t - dt);
    if (cat.screen.t === 0) cat.screen.mode = "type";
    const col = SCREEN[cat.screen.mode], I = cat.screen.mode === "type" ? 0.32 + cat.keyGlow * 0.12 + Math.sin(t * 9) * 0.02 : 0.35 + cat.screen.t * 0.45;
    screenLight[0] = col[0] * I; screenLight[1] = col[1] * I; screenLight[2] = col[2] * I;
  }
  cat.tilt = lerp(cat.tilt, tiltGoal, 1 - Math.exp(-dt * 4));
  // sleep: sighs and small dream twitches
  if (targetName === "sleep") {
    cat.nextSigh -= dt; if (cat.nextSigh <= 0) { cat.sighT = 0; cat.nextSigh = 10 + Math.random() * 8; }
    if (cat.sighT !== undefined) { cat.sighT += dt; cat.sigh = Math.max(0, Math.sin(Math.min(1, cat.sighT / 2.6) * Math.PI)); if (cat.sighT > 2.6) cat.sighT = undefined; }
    cat.nextTwitch -= dt;
    if (cat.nextTwitch <= 0) {
      const w = Math.random(); cat.nextTwitch = 3 + Math.random() * 5;
      if (w < 0.45) { cat.earTwitch = 0.35; cat.earSide = Math.random() < 0.5 ? -1 : 1; } else if (w < 0.8) cat.tailFlick = 0.6; else cat.pawTwitch = 0.4;
    }
    cat.earTwitch = Math.max(0, cat.earTwitch - dt); cat.tailFlick = Math.max(0, cat.tailFlick - dt); cat.pawTwitch = Math.max(0, cat.pawTwitch - dt);
  }
}

// ---------- pointer repulsion + morph + upload ----------
function step(dt, t) {
  morphT = scrubbing ? scrubP : Math.min(1, morphT + dt / (window.__fast ? 0.05 : morphDur));
  animateTarget(t, dt);
  const p = posAttr.array, c = colAttr.array;
  // cursor ray in world-group local space
  let rayOn = performance.now() - pointerSeen < 2500 && Math.abs(ndc.x) <= 1;
  if (rayOn) {
    ray.setFromCamera(ndc, camera);
    const inv = world.matrixWorld.clone().invert();
    localRayO.copy(ray.ray.origin).applyMatrix4(inv); localRayD.copy(ray.ray.direction).transformDirection(inv);
  }
  const R = 0.16, k = 60, damp = Math.exp(-dt * 9);
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    let m = clamp((morphT - delay[i]) / Math.max(0.05, 1 - 0.5), 0, 1); m = ease(m);
    const swirl = Math.sin(m * Math.PI) * 0.35;
    let x = lerp(fromP[i3], tgtP[i3], m), y = lerp(fromP[i3 + 1], tgtP[i3 + 1], m), z = lerp(fromP[i3 + 2], tgtP[i3 + 2], m);
    if (swirl > 0.001) { const a = rnd[i] * 6.283; x += Math.cos(a + t) * swirl; z += Math.sin(a + t) * swirl; y += swirl * 0.3; }
    // springs: pushed off the cursor ray, pulled back home
    let ox = offs[i3], oy = offs[i3 + 1], oz = offs[i3 + 2];
    let fx = -k * ox, fy = -k * oy, fz = -k * oz;
    if (rayOn) {
      const wx = x - localRayO.x, wy = y - localRayO.y, wz = z - localRayO.z;
      const along = wx * localRayD.x + wy * localRayD.y + wz * localRayD.z;
      const dx = wx - localRayD.x * along, dy = wy - localRayD.y * along, dz = wz - localRayD.z * along;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R * R) { const d = Math.sqrt(d2) + 1e-4, push = (1 - d / R) * 90; fx += dx / d * push; fy += dy / d * push; fz += dz / d * push; }
    }
    vel[i3] = (vel[i3] + fx * dt) * damp; vel[i3 + 1] = (vel[i3 + 1] + fy * dt) * damp; vel[i3 + 2] = (vel[i3 + 2] + fz * dt) * damp;
    ox += vel[i3] * dt; oy += vel[i3 + 1] * dt; oz += vel[i3 + 2] * dt;
    offs[i3] = ox; offs[i3 + 1] = oy; offs[i3 + 2] = oz;
    p[i3] = x + ox; p[i3 + 1] = y + oy; p[i3 + 2] = z + oz;
    const glow = 1 + Math.min(1, Math.hypot(ox, oy, oz) * 12) * 1.5;   // disturbed glyphs flare
    dotAttr.array[i] = lerp(fromD[i], target.dot[i], m);
    c[i3] = lerp(fromC[i3], tgtC[i3], m) * glow; c[i3 + 1] = lerp(fromC[i3 + 1], tgtC[i3 + 1], m) * glow; c[i3 + 2] = lerp(fromC[i3 + 2], tgtC[i3 + 2], m) * glow;
  }
  posAttr.needsUpdate = true; colAttr.needsUpdate = true; dotAttr.needsUpdate = true;
  // background rain
  const rp = rainGeo.attributes.position.array;
  for (let i = 0; i < RAIN; i++) { rp[i * 3 + 1] -= rainSpeed[i] * dt; if (rp[i * 3 + 1] < -0.2) rp[i * 3 + 1] += 6; }
  rainGeo.attributes.position.needsUpdate = true;
}

// ---------- is the pointer on the cat? (the canvas sits under the text layer, so test with a ray) ----------
const hitRay = new THREE.Raycaster(), hitNdc = new THREE.Vector2(), catC = new THREE.Vector3();
function catUnder(x, y) {
  const isCat = targetName === "sit" || targetName === "study" || targetName === "sleep";
  if (!isCat || scrubbing || morphT < 0.9) return null;
  hitNdc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); hitRay.setFromCamera(hitNdc, camera);
  const sleeping = targetName === "sleep";
  catC.set(0, sleeping ? 0.2 : 0.8, 0).applyMatrix4(world.matrixWorld);
  return hitRay.ray.distanceSqToPoint(catC) < (sleeping ? 0.5 : 0.48) ** 2 ? catC.clone() : null;
}
// ---------- clicking the cat: purr ring + terminal line ----------
addEventListener("click", (e) => {
  if (e.target.closest("a,button,input,.dock,.col")) return;
  const hit = catUnder(e.clientX, e.clientY); if (!hit) return;
  glyphMat.uniforms.uPulse.value.set(hit.x, hit.y, hit.z, glyphMat.uniforms.uTime.value);
  cat.purr = 1; termPrint(targetName === "sleep" ? "zzz… (the cat rolls over)" : "purr: 25 Hz · cat.trust++", "ok");
});

// ---------- post ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.45, 0.32);
composer.addPass(bloom); composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = camera.aspect < 0.8 ? 48 : 34; camera.updateProjectionMatrix();
  glyphMat.uniforms.uScale.value = h / 1000 * renderer.getPixelRatio() * (small ? 1.2 : 1);
  stacked = w < 1100;
}
addEventListener("resize", resize); resize();

// ---------- scroll choreography ----------
// Each section names the shape the particles become. The object always stays in the middle of the screen;
// text sits in narrow columns at the edges (or below it on narrow screens, see "stacked").
const camState = { x: 0, y: 1.05, z: 4.1, lx: 0, ly: 0.8 };
const SECTIONS = [
  { id: "top", shape: () => (cat.state === "sleep" ? "sleep" : cat.state === "study" ? "study" : "sit"), cam: { x: 0, y: 1.05, z: 4.1, ly: 0.8 } },
  { id: "about", shape: () => "core", cam: { x: 0, y: 1.0, z: 3.7, ly: 0.86 } },
  { id: "fileless", shape: () => "container", cam: { x: -0.25, y: 1.2, z: 4.4, ly: 0.8 } },
  { id: "threatlens", shape: () => "document", cam: { x: 0.2, y: 1.0, z: 3.9, ly: 0.82 } },
  { id: "sentinel", shape: () => "agent", cam: { x: -0.15, y: 1.1, z: 5.0, ly: 0.8 } },
  { id: "skills", shape: () => "study", cam: { x: 0.35, y: 1.3, z: 3.9, ly: 0.75 } },
  { id: "contact", shape: () => "sleep", cam: { x: 0.3, y: 0.8, z: 3.0, ly: 0.3 } }
];
Object.assign(camState, SECTIONS[0].cam);
let current = 0;
{ // first frame: assemble straight into the right pose for the time of day, from the scattered cloud
  const first = SECTIONS[0].shape(); target = shapes[first]; targetName = first;
  for (let i = 0; i < N; i++) delay[i] = Math.random() * 0.5;
  morphDur = reduce ? 0.01 : 2.6;
}
function goSection(i) {
  current = i; const s = SECTIONS[i];
  // until the scrub zone has been scrolled past, whoami <-> summary is driven by the scroll itself, not by a timed morph
  if (!(i <= 1 && scrubST && scrubST.progress < 1)) morphTo(s.shape());
  gsap.to(camState, { ...s.cam, duration: reduce ? 0 : 1.6, ease: "power3.inOut" });
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + s.id));
  const ctr = document.querySelector("[data-counter]");
  if (ctr) {   // built with textContent only (the site's CSP and checker forbid HTML sinks)
    const b = document.createElement("b"); b.textContent = String(i + 1).padStart(2, "0");
    ctr.replaceChildren(b, ` / ${String(SECTIONS.length).padStart(2, "0")} ${({ top: "whoami", about: "summary" })[s.id] || s.id}`);
  }
}
let lenis = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000)); gsap.ticker.lagSmoothing(0);
}
SECTIONS.forEach((s, i) => {
  ScrollTrigger.create({ trigger: "#" + s.id, start: "top 55%", end: "bottom 45%", onEnter: () => goSection(i), onEnterBack: () => goSection(i) });
});
// on narrow screens the hero panel covers the top half until it scrolls away, so the zone starts later there
if (!reduce) scrubST = ScrollTrigger.create({
  trigger: "#about", start: () => (stacked ? "top 35%" : "top 95%"), end: () => (stacked ? "top -30%" : "top 30%"),
  onUpdate: (self) => { scrubP = self.progress; if (scrubP > 0 && scrubP < 1) startScrub(); },
  onLeave: () => { if (scrubbing) { scrubbing = false; morphT = 1; } if (current === 1 && targetName !== "core") morphTo("core"); else if (current > 1) morphTo(SECTIONS[current].shape()); },
  onLeaveBack: () => { if (scrubbing) { scrubbing = false; morphTo(SECTIONS[0].shape(), 0.6); } }
});
// panels slide in from a visible resting state; nothing waits hidden for the observer
gsap.utils.toArray(".col").forEach((el, i) => {
  gsap.from(el, { y: 36, opacity: 0.3, delay: el.classList.contains("r") ? 0.12 : 0, duration: 1, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 85%" } });
});
// headings decode like a terminal resolving a hostname
gsap.utils.toArray("[data-scramble]").forEach((el) => {
  const text = el.textContent;
  ScrollTrigger.create({ trigger: el, start: "top 85%", once: true, onEnter: () => !reduce && gsap.to(el, { duration: 1.1, scrambleText: { text, chars: "01<>/#$%&ABCDEFX", speed: 0.6 } }) });
});
// numbers count up to the measured values (and only those)
gsap.utils.toArray("[data-count]").forEach((el) => {
  const to = parseFloat(el.dataset.count), dec = (el.dataset.count.split(".")[1] || "").length, o = { v: 0 };
  ScrollTrigger.create({ trigger: el, start: "top 90%", once: true, onEnter: () => gsap.to(o, { v: to, duration: reduce ? 0 : 1.2, ease: "power2.out", onUpdate: () => { el.textContent = o.v.toFixed(dec); } }) });
});
// scroll progress as an ascii bar
const bar = document.querySelector("[data-progress]");
ScrollTrigger.create({ start: 0, end: "max", onUpdate: (self) => { const n = Math.round(self.progress * 20); bar.textContent = `[${"#".repeat(n)}${"-".repeat(20 - n)}] ${String(Math.round(self.progress * 100)).padStart(3, " ")}%`; } });
document.querySelectorAll("a[href^='#']").forEach((a) => a.addEventListener("click", (e) => {
  const id = a.getAttribute("href"); if (id.length < 2) return; e.preventDefault();
  lenis ? lenis.scrollTo(id, { duration: 1.6 }) : document.querySelector(id).scrollIntoView();
}));

// ---------- custom cursor with live coordinates ----------
const cur = document.querySelector("[data-cursor]");
if (cur && matchMedia("(pointer: fine)").matches) {
  const qx = gsap.quickTo(cur, "x", { duration: 0.18, ease: "power3" }), qy = gsap.quickTo(cur, "y", { duration: 0.18, ease: "power3" });
  const label = cur.querySelector("span");
  let px = 0, py = 0, overEl = null;
  // the label says what a click will do; otherwise it shows the pointer's coordinates
  const labelFor = () => {
    const el = overEl && overEl.closest("[data-cursor-label],a,button,input");
    if (el) {
      if (el.dataset.cursorLabel) return el.dataset.cursorLabel;
      if (el.tagName === "INPUT") return "type a command";
      if (el.tagName === "BUTTON") return "click";
      const h = el.getAttribute("href") || "";
      return h.startsWith("#") ? "go ↓" : h.endsWith(".pdf") ? "open pdf ↗" : h.includes("github.com") ? "open repo ↗" : "open ↗";
    }
    if (!(overEl && overEl.closest(".col,.dock")) && catUnder(px, py)) return targetName === "sleep" ? "shh… pet gently" : "pet the cat";
    return null;
  };
  const paint = () => {
    const l = labelFor();
    label.textContent = l || `${String(px).padStart(4, "0")},${String(py).padStart(4, "0")}`;
    cur.classList.toggle("labelled", !!l);
    cur.classList.toggle("link", !!(overEl && overEl.closest("a,button,input,[data-cursor-label]")));
  };
  addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; overEl = e.target; qx(px); qy(py); paint(); cur.classList.add("on"); });
  document.documentElement.addEventListener("pointerleave", () => cur.classList.remove("on"));
  setInterval(paint, 250);   // the cat moves under a still pointer too
  document.documentElement.classList.add("has-cursor");
}

// ---------- the terminal ----------
const out = document.querySelector("#term-out"), input = document.querySelector("#term-in");
function termPrint(text, cls = "") { const li = document.createElement("li"); li.textContent = text; if (cls) li.className = cls; out.append(li); while (out.children.length > 7) out.firstChild.remove(); }
let codeIdx = 0;
// the lines the cat types; some end in a result the cat reacts to (ears back on a miss, tail up on a pass)
const CODE = [["$ sudo falco -r default_rules.yaml"], ["memfd exec in container: 0 alerts", "fail"], ["$ ausearch -k exec_watch | tail -1"], ["type=EXECVE a0=\"/proc/self/fd/3\""], ["$ sudo falco -r lab_rules.yaml"], ["custom 5/8 · default 1/8", "pass"]];
let codeChar = 0, codeLine = null;
function typeLine() {
  if (targetName !== "study") return;
  if (!codeLine) { codeLine = document.createElement("li"); codeLine.className = "typing"; out.append(codeLine); while (out.children.length > 7) out.firstChild.remove(); }
  const [line, react] = CODE[codeIdx % CODE.length]; codeChar += 1 + (Math.random() * 2 | 0); codeLine.textContent = line.slice(0, codeChar);
  if (codeChar >= line.length) {
    codeLine.className = react === "fail" ? "err" : react === "pass" ? "ok" : ""; codeLine = null; codeChar = 0; codeIdx++;
    if (react) { cat.screen.mode = react; cat.screen.t = 1.6; if (react === "fail") cat.earBack = 1; else cat.happy = 2.2; }
  }
}
const go = (id) => (lenis ? lenis.scrollTo(id, { duration: 1.6 }) : document.querySelector(id).scrollIntoView());
const COMMANDS = {
  help: () => "commands: whoami · ls · open <fileless|threatlens|sentinel> · git · cv · skills · contact · nmap catlab · sudo pet cat · wake · study · sleep · auto · clear",
  whoami: () => "Nguyễn Tuấn Minh · SOC / Blue Team Intern candidate · Information Assurance, FPT University (HCMC)",
  ls: () => "summary.txt  fileless/  threatlens/  sentinel/  skills.txt  contact.sh  cat.pid",
  cv: () => { open("assets/cv/Nguyen-Tuan-Minh-CV.pdf", "_blank", "noopener"); return "opening CV (PDF) in a new tab…"; },
  git: () => "github.com/ntmingis/iam302-falco-fileless\ngithub.com/ntmingis/threatlens\ngithub.com/ntmingis/sentinelai",
  open: (a) => { const map = { summary: "#about", fileless: "#fileless", threatlens: "#threatlens", sentinel: "#sentinel", sentinelai: "#sentinel" }; if (!map[a]) return "open: which one? fileless · threatlens · sentinel"; go(map[a]); return `opening ${a}/ …`; },
  skills: () => { go("#skills"); return "cat skills.txt"; },
  contact: () => { go("#contact"); return "./contact.sh"; },
  "nmap": (a) => a === "catlab" ? "PORT     STATE  SERVICE\n22/tcp   open   ssh (minh)\n8080/tcp open   purr-http\n31337/tcp filtered  nice try" : "nmap: try `nmap catlab` (only scan what you own)",
  sudo: (a) => a === "pet cat" ? (glyphMat.uniforms.uPulse.value.set(0, 0.9, 0.3, glyphMat.uniforms.uTime.value), cat.purr = 1, "[sudo] password for minh: ******** · the cat accepts the pets") : a.startsWith("rm") ? "nice try. this cat keeps an audit log." : "sudo: only `sudo pet cat` is allowed here",
  wake: () => setMode("awake"), study: () => setMode("study"), sleep: () => setMode("sleep"), auto: () => setMode("auto"),
  clear: () => { out.textContent = ""; return null; },
  cat: (a) => a === "cat.pid" ? `cat.pid: ${cat.state} since you arrived` : "cat: try `cat cat.pid`",
  ps: () => `PID  STATE   CMD\n  1  ${cat.state.padEnd(6)}  /usr/bin/cat --glyphs ${N}`
};
function setMode(m) {
  cat.manual = m === "auto" ? null : m;
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
  if (current === 0 && !scrubbing) morphTo(SECTIONS[0].shape());
  return m === "auto" ? `auto: following Minh's hours (GMT+7) → ${schedule()}` : `cat state → ${m}`;
}
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => termPrint(setMode(b.dataset.mode), "ok")));
document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); termPrint(`copied: ${b.dataset.copy}`, "ok"); b.dataset.cursorLabel = "copied ✓"; }
  catch { termPrint("copy blocked by the browser · select the address instead", "err"); }
}));
const dock = document.querySelector(".dock");
let dockTimer = 0;
function openDock(on) { clearTimeout(dockTimer); if (on) dock.classList.remove("collapsed"); else dockTimer = setTimeout(() => { if (!dock.contains(document.activeElement)) dock.classList.add("collapsed"); }, 1200); }
dock.addEventListener("focusin", () => openDock(true)); dock.addEventListener("focusout", () => openDock(false));
dock.addEventListener("pointerenter", () => openDock(true)); dock.addEventListener("pointerleave", () => openDock(false));
addEventListener("keydown", (e) => { if ((e.key === "/" || e.key === "`") && document.activeElement !== input) { e.preventDefault(); input.focus(); } });
document.querySelector("#term").addEventListener("submit", (e) => {
  e.preventDefault();
  const raw = input.value.trim(); input.value = ""; if (!raw) return;
  termPrint("$ " + raw, "cmd");
  const [cmd, ...rest] = raw.toLowerCase().split(/\s+/), arg = rest.join(" ");
  const fn = COMMANDS[cmd];
  const res = fn ? fn(arg) : `${cmd}: command not found · type help`;
  if (res) res.split("\n").forEach((l) => termPrint(l, fn ? "" : "err"));
});
const params = new URLSearchParams(location.search);
if (["awake", "study", "sleep"].includes(params.get("cat"))) setMode(params.get("cat"));

// ---------- clock + status ----------
const clock = document.querySelector("[data-clock]"), stat = document.querySelector("[data-state]");
setInterval(() => {
  const d = new Date(Date.now() + 7 * 3600e3);
  clock.textContent = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")} GMT+7`;
  stat.textContent = `cat: ${{ sit: "awake", study: "studying", sleep: "asleep", core: "unravelled" }[targetName] || "busy being an exhibit"}`;
  if (current === 0 && !scrubbing && SECTIONS[0].shape() !== targetName) morphTo(SECTIONS[0].shape());
}, 1000);

// ---------- loop ----------
let last = performance.now(), visible = true;
document.addEventListener("visibilitychange", () => { visible = !document.hidden; last = performance.now(); });
const look = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  glyphMat.uniforms.uTime.value = t;
  const sz = stacked ? (camera.aspect < 0.8 ? 1.5 : 0.9) : 0, sy = stacked ? 1.15 : 0;
  camera.position.set(camState.x * 0.5 + (reduce ? 0 : clamp(ndc.x, -1, 1) * 0.12), camState.y + sy * 0.2 + (reduce ? 0 : clamp(ndc.y, -1, 1) * 0.06), camState.z + sz);
  look.set(0, camState.ly - sy * 0.75, 0); camera.lookAt(look);
  world.updateMatrixWorld();
  updateCat(dt, t); updateFlies(dt, t); step(dt, t); updateZzz(dt, t);
  composer.render();
  if (!booted) { booted = true; bootLine("[ ok ] first frame · ready", "ok"); setTimeout(bootDone, 250); }
}
let booted = false;
document.fonts?.ready?.then(drawAtlas);
document.documentElement.classList.add("lab-ready");
requestAnimationFrame(frame);
termPrint("catlab v6 · type `help` · try `sudo pet cat`", "ok");
