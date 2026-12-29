// Point-cloud shapes for the glyph cat and the project "exhibits".
// Every shape returns exactly N points so particles can morph between any two of them.
// Per point: position (x,y,z), colour (r,g,b, lighting baked in), part id, aux values.
//
// Parts: 0 body, 1 head, 2 tail, 3 left foreleg, 4 right foreleg, 5 eye, 6 ear,
//        7 dust (unused particles drifting in the room), 8 prop (exhibit / keyboard)

export const PART = { BODY: 0, HEAD: 1, TAIL: 2, LEGL: 3, LEGR: 4, EYE: 5, EAR: 6, DUST: 7, PROP: 8 };

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const len3 = (x, y, z) => Math.hypot(x, y, z);

// ---- SDF primitives -------------------------------------------------------
function ellipsoid(px, py, pz, c, r) {
  const x = (px - c[0]) / r[0], y = (py - c[1]) / r[1], z = (pz - c[2]) / r[2];
  return (len3(x, y, z) - 1) * Math.min(r[0], r[1], r[2]);
}
function capsule(px, py, pz, a, b, r) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return len3(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function rotZ(px, py, cx, cy, a) { const s = Math.sin(a), c = Math.cos(a), x = px - cx, y = py - cy; return [cx + x * c - y * s, cy + x * s + y * c]; }

// A cat is a list of [part, sdf(p)] primitives, unioned with a smooth min.
function bezier3(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]);
}
function tailPrims(p0, p1, p2, p3, r0, r1, n = 9) {
  const prims = [];
  for (let i = 0; i < n; i++) {
    const a = bezier3(p0, p1, p2, p3, i / n), b = bezier3(p0, p1, p2, p3, (i + 1) / n);
    const r = r0 + (r1 - r0) * (i / n), s = i / n;
    prims.push([PART.TAIL, (x, y, z) => capsule(x, y, z, a, b, r), s]);
  }
  return prims;
}
function earPrim(side, cx, cy, cz) {
  // a flattened, tilted ellipsoid reads as a pointy ear once its tip is pinched
  return [PART.EAR, (x, y, z) => {
    const [rx, ry] = rotZ(x, y, side * 0.16, cy, -side * 0.32);
    const taper = 1 - Math.max(0, (ry - cy) / 0.16) * 0.75;
    return ellipsoid(rx, ry, z, [side * 0.16, cy, cz], [0.085 * Math.max(0.25, taper), 0.15, 0.045 * Math.max(0.4, taper)]);
  }];
}

export function sittingCat() {
  return {
    prims: [
      [PART.BODY, (x, y, z) => ellipsoid(x, y, z, [0, 0.36, -0.06], [0.42, 0.36, 0.4])],
      [PART.BODY, (x, y, z) => ellipsoid(x, y, z, [0, 0.74, 0.07], [0.26, 0.42, 0.25])],
      [PART.HEAD, (x, y, z) => ellipsoid(x, y, z, [0, 1.2, 0.15], [0.29, 0.25, 0.26])],
      [PART.HEAD, (x, y, z) => ellipsoid(x, y, z, [0, 1.11, 0.36], [0.12, 0.08, 0.08])],
      [PART.HEAD, (x, y, z) => ellipsoid(x, y, z, [0, 1.12, 0.2], [0.33, 0.15, 0.2])],
      earPrim(-1, 0, 1.42, 0.12), earPrim(1, 0, 1.42, 0.12),
      [PART.LEGL, (x, y, z) => capsule(x, y, z, [-0.12, 0.7, 0.2], [-0.13, 0.08, 0.3], 0.068)],
      [PART.LEGR, (x, y, z) => capsule(x, y, z, [0.12, 0.7, 0.2], [0.13, 0.08, 0.3], 0.068)],
      [PART.LEGL, (x, y, z) => ellipsoid(x, y, z, [-0.135, 0.045, 0.35], [0.075, 0.045, 0.1])],
      [PART.LEGR, (x, y, z) => ellipsoid(x, y, z, [0.135, 0.045, 0.35], [0.075, 0.045, 0.1])],
      ...tailPrims([0.26, 0.1, -0.34], [0.62, 0.06, -0.2], [0.66, 0.05, 0.25], [0.32, 0.05, 0.46], 0.06, 0.045)
    ],
    bbox: [[-0.75, 0, -0.5], [0.75, 1.62, 0.55]],
    eyes: { y: 1.24, x: 0.1, z: 0.37, w: 0.068, h: 0.045 },
    pivots: { neck: [0, 1.0, 0.1], tail: [0.26, 0.1, -0.34], shoulderL: [-0.12, 0.7, 0.2], shoulderR: [0.12, 0.7, 0.2] }
  };
}
// Sleeping: curled on its side as seen from the front. An oval body mound, the head resting at the right end on
// tucked paws with both ears standing above the outline, and the tail wrapping along the front up to the chin.
function earAt(cx, cy, cz, tilt) {
  return [PART.EAR, (x, y, z) => {
    const [rx, ry] = rotZ(x, y, cx, cy, tilt);
    const taper = 1 - Math.max(0, (ry - cy) / 0.13) * 0.8;
    return ellipsoid(rx, ry, z, [cx, cy, cz], [0.085 * Math.max(0.2, taper), 0.13, 0.035 * Math.max(0.5, taper)]);
  }];
}
export function sleepingCat() {
  return {
    prims: [
      [PART.BODY, (x, y, z) => ellipsoid(x, y, z, [-0.08, 0.2, 0], [0.44, 0.21, 0.3])],
      [PART.BODY, (x, y, z) => ellipsoid(x, y, z, [-0.2, 0.24, -0.05], [0.3, 0.2, 0.27])],      // back
      [PART.BODY, (x, y, z) => ellipsoid(x, y, z, [-0.33, 0.2, 0.08], [0.2, 0.17, 0.2])],       // haunch
      [PART.HEAD, (x, y, z) => ellipsoid(x, y, z, [0.38, 0.2, 0.16], [0.17, 0.14, 0.15])],
      [PART.HEAD, (x, y, z) => ellipsoid(x, y, z, [0.4, 0.16, 0.28], [0.075, 0.055, 0.05])],    // muzzle
      earAt(0.3, 0.38, 0.14, 0.34), earAt(0.47, 0.36, 0.1, -0.4),
      [PART.LEGR, (x, y, z) => ellipsoid(x, y, z, [0.3, 0.05, 0.3], [0.12, 0.05, 0.07])],       // paws tucked under the chin
      ...tailPrims([-0.48, 0.1, -0.05], [-0.66, 0.06, 0.32], [-0.2, 0.05, 0.44], [0.2, 0.05, 0.4], 0.065, 0.045, 10)
    ],
    bbox: [[-0.72, 0, -0.38], [0.66, 0.56, 0.5]],
    eyes: null,
    pivots: { neck: [0.25, 0.16, 0.1], tail: [-0.48, 0.1, -0.05], center: [-0.1, 0.15, 0], earL: [0.31, 0.29, 0.14], earR: [0.47, 0.28, 0.1],
              shoulderL: [0.3, 0.1, 0.3], shoulderR: [0.3, 0.1, 0.3], nose: [0.41, 0.19, 0.33], perch: [-0.2, 0.45, -0.04] }
  };
}

// Sample the surface of a cat SDF. Lighting is baked in: dim front, bright rim and a warm key light from the upper left.
function sampleCat(def, count, rand, tint) {
  const out = [];
  const [lo, hi] = def.bbox, prims = def.prims;
  const sdf = (x, y, z) => {
    let d = 1e9, part = 0, best = 1e9, aux = 0;
    for (const [pt, f, a] of prims) { const v = f(x, y, z); d = smin(d, v, 0.07); if (v < best) { best = v; part = pt; aux = a || 0; } }
    return [d, part, aux];
  };
  let guard = 0;
  while (out.length < count && guard++ < count * 400) {
    const x = lo[0] + (hi[0] - lo[0]) * rand(), y = lo[1] + (hi[1] - lo[1]) * rand(), z = lo[2] + (hi[2] - lo[2]) * rand();
    const [d, part, aux] = sdf(x, y, z);
    const shell = d < 0 && d > -0.03, inner = d <= -0.03 && rand() < 0.025;
    if (!shell && !inner) continue;
    const e = 0.004;
    let nx = sdf(x + e, y, z)[0] - sdf(x - e, y, z)[0], ny = sdf(x, y + e, z)[0] - sdf(x, y - e, z)[0], nz = sdf(x, y, z + e)[0] - sdf(x, y, z - e)[0];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const rim = Math.pow(1 - Math.abs(nz * 0.85 + ny * 0.15), 2.2);          // edges facing away from the viewer
    const key = Math.max(0, -nx * 0.6 + ny * 0.55 + nz * 0.3);               // lamp at the upper left
    let b = inner ? 0.08 : 0.07 + rim * 0.9 + key * 0.3;
    b = Math.min(1, b) * (0.85 + rand() * 0.3);
    const lit = inner ? 0 : Math.max(0, nz * 0.9 - ny * 0.25);
    out.push({ p: [x, y, z], c: [tint[0] * b, tint[1] * b, tint[2] * b], part, aux, b, lit });
  }
  return out;
}

// Almond eyes, stored with (u, v) so the animation can blink them and cut a slit pupil.
function eyePoints(def, perEye, rand) {
  const out = [];
  if (!def.eyes) return out;
  const { x, y, z, w, h } = def.eyes;
  for (const side of [-1, 1]) for (let i = 0; i < perEye; i++) {
    let u, v; do { u = rand() * 2 - 1; v = rand() * 2 - 1; } while (Math.abs(v) > Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.25 * Math.abs(u)));
    out.push({ p: [side * x + u * w, y + v * h, z - u * u * 0.03 * side * side], c: [0.85, 1.0, 0.45], part: PART.EYE, aux: side, u, v, b: 1, lit: 0.6 });
  }
  return out;
}

// Room dust: whatever particles a shape does not need drift as faint specks around the scene.
function dust(count, rand) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = 2.2 + rand() * 3.2, a = rand() * Math.PI * 2;
    const p = [Math.cos(a) * r, -0.3 + rand() * 3.4, -1.6 + Math.sin(a) * r * 0.5];
    const b = 0.05 + rand() * 0.12;
    out.push({ p, c: [0.45 * b, 0.95 * b, 0.65 * b], part: PART.DUST, aux: rand(), b });
  }
  return out;
}

const MINT = [0.5, 1, 0.72], RED = [1, 0.32, 0.38], AMBER = [1, 0.7, 0.36], ICE = [0.6, 0.85, 1];

function linePts(a, b, n, color, aux = 0, jitter = 0.004, rand) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = rand(), b0 = 0.55 + rand() * 0.45;
    out.push({ p: [a[0] + (b[0] - a[0]) * t + (rand() - 0.5) * jitter, a[1] + (b[1] - a[1]) * t + (rand() - 0.5) * jitter, a[2] + (b[2] - a[2]) * t + (rand() - 0.5) * jitter], c: color.map((v) => v * b0), part: PART.PROP, aux, b: b0, dot: 1 });
  }
  return out;
}
function ballPts(c, r, n, color, aux, rand, shell = true, dot = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let x, y, z; do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const l = shell ? Math.hypot(x, y, z) || 1 : 1;
    const b0 = 0.5 + rand() * 0.5;
    out.push({ p: [c[0] + x / l * r, c[1] + y / l * r, c[2] + z / l * r], c: color.map((v) => v * b0), part: PART.PROP, aux, b: b0, dot });
  }
  return out;
}

// ---- exhibits ---------------------------------------------------------------
// Fileless lab: a Docker-ish container (wireframe box + image layers), an in-memory payload cluster
// moving inside, and a Falco scan ring sweeping up and down. aux: 0 static, 1 scan ring, 2 payload.
function containerShape(rand, budget) {
  const pts = [], W = 0.62, H = 0.5, D = 0.45, cy = 0.75;
  const v = (sx, sy, sz) => [sx * W, cy + sy * H, sz * D];
  const edges = [[-1,-1,-1, 1,-1,-1],[ -1,1,-1, 1,1,-1],[-1,-1,1, 1,-1,1],[-1,1,1, 1,1,1],[-1,-1,-1,-1,1,-1],[1,-1,-1,1,1,-1],[-1,-1,1,-1,1,1],[1,-1,1,1,1,1],[-1,-1,-1,-1,-1,1],[1,-1,-1,1,-1,1],[-1,1,-1,-1,1,1],[1,1,-1,1,1,1]];
  for (const e of edges) pts.push(...linePts(v(e[0], e[1], e[2]), v(e[3], e[4], e[5]), Math.floor(budget * 0.045), ICE, 0, 0.01, rand));
  for (const ly of [-0.6, -0.2, 0.2]) for (let i = 0; i < budget * 0.07; i++) {
    const b0 = 0.25 + rand() * 0.3;
    pts.push({ p: [(rand() * 2 - 1) * W * 0.9, cy + ly * H + (rand() - 0.5) * 0.02, (rand() * 2 - 1) * D * 0.9], c: MINT.map((x) => x * b0), part: PART.PROP, aux: 0, b: b0 });
  }
  for (let i = 0; i < budget * 0.12; i++) { // scan ring
    const a = rand() * Math.PI * 2, r = 1 + (rand() - 0.5) * 0.04;
    pts.push({ p: [Math.cos(a) * W * 1.25 * r, cy, Math.sin(a) * D * 1.4 * r], c: AMBER, part: PART.PROP, aux: 1, b: 1 });
  }
  pts.push(...ballPts([0.2, cy + 0.05, 0.05], 0.11, Math.floor(budget * 0.08), RED, 2, rand));
  return pts;
}
// ThreatLens: a document with lines of text, one hidden link line, and a magnifier that slides over it.
// aux: 0 page, 3 text line (aux2 = line index), 4 hidden link, 5 magnifier
function documentShape(rand, budget) {
  const pts = [], W = 0.5, H = 0.68, cy = 0.82;
  const corners = [[-W, cy - H, 0], [W, cy - H, 0], [W, cy + H - 0.12, 0], [W - 0.12, cy + H, 0], [-W, cy + H, 0]];
  for (let i = 0; i < corners.length; i++) pts.push(...linePts(corners[i], corners[(i + 1) % corners.length], Math.floor(budget * 0.05), ICE, 0, 0.008, rand));
  pts.push(...linePts([W - 0.12, cy + H, 0], [W - 0.12, cy + H - 0.12, 0], Math.floor(budget * 0.015), ICE, 0, 0.006, rand));
  pts.push(...linePts([W - 0.12, cy + H - 0.12, 0], [W, cy + H - 0.12, 0], Math.floor(budget * 0.015), ICE, 0, 0.006, rand));
  for (let li = 0; li < 11; li++) {
    const y = cy + H - 0.24 - li * 0.105, len = (li === 6 ? 0.78 : 0.55 + rand() * 0.3) * W * 2 - 0.2;
    const hidden = li === 6;
    const col = hidden ? RED : MINT;
    for (let i = 0; i < budget * (hidden ? 0.05 : 0.03); i++) {
      const b0 = hidden ? 0.9 : 0.35 + rand() * 0.35;
      pts.push({ p: [-W + 0.1 + rand() * len, y + (rand() - 0.5) * 0.035, (rand() - 0.5) * 0.01], c: col.map((x) => x * b0), part: PART.PROP, aux: hidden ? 4 : 3, aux2: li, b: b0 });
    }
  }
  for (let i = 0; i < budget * 0.09; i++) { // magnifier: ring + handle, centred at origin, moved at runtime
    const ring = rand() < 0.78;
    const a = rand() * Math.PI * 2, t = rand();
    const p = ring ? [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.08] : [0.12 + t * 0.2, -0.12 - t * 0.2, 0.08];
    pts.push({ p, c: AMBER, part: PART.PROP, aux: 5, b: 1 });
  }
  return pts;
}
// SentinelAI: a local agent node in the middle, log sources around it, edges between them, a shield arc,
// and injected payloads travelling toward the agent. aux: 0 static, 6 injected packet (aux2 = edge id + phase)
const AGENT = [0, 0.85, 0];
const SOURCES = [[-0.85, 1.35, -0.2], [-0.95, 0.6, 0.15], [-0.6, 0.05, -0.1], [0.75, 1.4, -0.15], [0.95, 0.55, 0.1], [0.6, 0.05, 0.05]];
export { AGENT, SOURCES };
function agentShape(rand, budget) {
  const pts = [];
  pts.push(...ballPts(AGENT, 0.2, Math.floor(budget * 0.16), MINT, 0, rand));
  pts.push(...ballPts(AGENT, 0.08, Math.floor(budget * 0.04), [0.9, 1, 0.8], 0, rand, false));
  SOURCES.forEach((s, i) => {
    pts.push(...ballPts(s, 0.075, Math.floor(budget * 0.035), i === 1 || i === 4 ? RED : ICE, 0, rand));
    pts.push(...linePts(s, AGENT, Math.floor(budget * 0.04), [0.35, 0.6, 0.5], 0, 0.006, rand));
  });
  for (let i = 0; i < budget * 0.1; i++) { // shield arc in front of the agent
    const a = -Math.PI * 0.85 + rand() * Math.PI * 0.7, r = 0.38 + (rand() - 0.5) * 0.015;
    const side = rand() < 0.5 ? -1 : 1;
    pts.push({ p: [Math.cos(a) * r * side, AGENT[1] + Math.sin(a + Math.PI) * r * 0.9, 0.05 + (rand() - 0.5) * 0.06], c: AMBER.map((x) => x * 0.8), part: PART.PROP, aux: 0, b: 0.8 });
  }
  for (const e of [1, 4]) for (let i = 0; i < budget * 0.03; i++) pts.push({ p: SOURCES[e].slice(), c: RED, part: PART.PROP, aux: 6, aux2: e + rand(), b: 1 });
  return pts;
}
// Fiber bundle (the "summary" scene): the cat unravels into ~300 optical-fiber strands that leave a glowing core,
// each ending in an amber tip. aux: 9 strand body, 10 tip, 11 core (aux2 = strand phase)
export const CORE = [0, 0.86, 0];
function coreShape(rand, budget) {
  const pts = [], S = 300, per = Math.max(8, Math.floor(budget * 0.86 / S));
  for (let s = 0; s < S; s++) {
    let dx, dy, dz; do { dx = rand() * 2 - 1; dy = rand() * 2 - 1; dz = rand() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1 || dx * dx + dy * dy + dz * dz < 0.01);
    const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
    // a bend direction perpendicular to the strand so fibers curl a little, like the video's cable bundle
    let bx = -dz, by = rand() - 0.5, bz = dx; const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
    const len = 0.36 + rand() * 0.3, r0 = 0.09, curl = (rand() - 0.5) * 0.35, ph = rand();
    for (let j = 0; j < per; j++) {
      const t = j / (per - 1), r = r0 + t * len, k = t * t * curl;
      const p = [CORE[0] + dx * r + bx * k, CORE[1] + dy * r + by * k, CORE[2] + dz * r + bz * k];
      const tip = t > 0.93;
      const b0 = tip ? 1.5 : 0.1 + 0.3 * t;
      out_push(pts, p, tip ? [1.0 * b0, 0.62 * b0, 0.3 * b0] : [0.82 * b0, 0.95 * b0, 0.9 * b0], tip ? 10 : 9, ph, 1);
    }
  }
  pts.push(...ballPts(CORE, 0.075, Math.floor(budget * 0.035), [0.75, 0.42, 0.2], 11, rand, false, 1));
  return pts;
}
function out_push(arr, p, c, aux, aux2, dot) { arr.push({ p, c, part: PART.PROP, aux, aux2, b: 1, dot }); }

// Study desk: a laptop on two textbooks in front of the cat (we see the back of the lid, the cat sees the screen),
// a mug with steam beside it. aux: 7 key (aux2 = key index), 13 steam (aux2 = phase), 14 lid, 0 static.
function boxEdges(x0, x1, y0, y1, z0, z1, n, color, rand, aux = 0) {
  const v = (a, b, c) => [a ? x1 : x0, b ? y1 : y0, c ? z1 : z0], out = [];
  const E = [[0,0,0,1,0,0],[0,1,0,1,1,0],[0,0,1,1,0,1],[0,1,1,1,1,1],[0,0,0,0,1,0],[1,0,0,1,1,0],[0,0,1,0,1,1],[1,0,1,1,1,1],[0,0,0,0,0,1],[1,0,0,1,0,1],[0,1,0,0,1,1],[1,1,0,1,1,1]];
  for (const e of E) out.push(...linePts(v(e[0], e[1], e[2]), v(e[3], e[4], e[5]), n, color, aux, 0.004, rand));
  return out;
}
function deskShape(rand, budget) {
  const k = budget / 3000, pts = [], BOOK = [0.75, 0.55, 0.38], ICE2 = [0.55, 0.75, 0.85], LID = [0.6, 0.8, 0.75];
  const n = (x) => Math.max(2, Math.floor(x * k));
  // two textbooks, page edges facing the camera
  pts.push(...boxEdges(-0.5, 0.5, 0, 0.085, 0.38, 0.96, n(22), BOOK.map((x) => x * 0.55), rand));
  pts.push(...boxEdges(-0.46, 0.44, 0.09, 0.165, 0.4, 0.93, n(20), ICE2.map((x) => x * 0.5), rand));
  for (const [y, z0, z1] of [[0.03, -0.48, 0.48], [0.055, -0.48, 0.48], [0.12, -0.44, 0.42], [0.14, -0.44, 0.42]])
    pts.push(...linePts([z0, y, z1 > 0.45 ? 0.962 : 0.932], [z1, y, z1 > 0.45 ? 0.962 : 0.932], n(30), [0.5, 0.52, 0.5].map((x) => x * 0.45), 0, 0.003, rand));
  // laptop base + keys (glyphs, so they read as keycaps) + trackpad
  const BY = 0.175;
  for (const [a, b] of [[[-0.42, BY, 0.44], [0.42, BY, 0.44]], [[-0.42, BY, 0.88], [0.42, BY, 0.88]], [[-0.42, BY, 0.44], [-0.42, BY, 0.88]], [[0.42, BY, 0.44], [0.42, BY, 0.88]]])
    pts.push(...linePts(a, b, n(45), LID.map((x) => x * 0.6), 0, 0.004, rand));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) {
    const key = r * 12 + c, cx = -0.38 + c * 0.069, cz = 0.49 + r * 0.063;
    for (let i = 0; i < n(24); i++) { const b0 = 0.3 + rand() * 0.2; pts.push({ p: [cx + (rand() - 0.5) * 0.048, BY + 0.006, cz + (rand() - 0.5) * 0.042], c: MINT.map((x) => x * b0), part: PART.PROP, aux: 7, aux2: key, b: b0 }); }
  }
  for (const [a, b] of [[[-0.12, BY, 0.75], [0.12, BY, 0.75]], [[-0.12, BY, 0.85], [0.12, BY, 0.85]], [[-0.12, BY, 0.75], [-0.12, BY, 0.85]], [[0.12, BY, 0.75], [0.12, BY, 0.85]]])
    pts.push(...linePts(a, b, n(14), LID.map((x) => x * 0.35), 0, 0.003, rand));
  // the lid, tilted back 18°, seen from behind: outline + a ">_" logo
  const th = 18 * Math.PI / 180, H = 0.46, L = (x, u, off = 0) => [x, BY + u * H * Math.cos(th) - off * Math.sin(th), 0.88 + u * H * Math.sin(th) + off * Math.cos(th)];
  for (const [a, b] of [[L(-0.42, 0), L(0.42, 0)], [L(-0.42, 1), L(0.42, 1)], [L(-0.42, 0), L(-0.42, 1)], [L(0.42, 0), L(0.42, 1)]])
    pts.push(...linePts(a, b, n(60), LID.map((x) => x * 0.7), 14, 0.004, rand));
  for (const [a, b] of [[[-0.07, 0.62], [0, 0.52]], [[0, 0.52], [-0.07, 0.42]], [[0.025, 0.42], [0.1, 0.42]]])
    pts.push(...linePts(L(a[0], a[1], 0.006), L(b[0], b[1], 0.006), n(26), MINT.map((x) => x * 0.9), 14, 0.003, rand));
  // mug with a handle, and steam that the animation lifts and fades
  const MX = -0.7, MZ = 0.5, MR = 0.068, MH = 0.13;
  for (let i = 0; i < n(230); i++) {
    const a = rand() * Math.PI * 2, y = rand() < 0.35 ? (rand() < 0.5 ? 0 : MH) : rand() * MH, b0 = 0.35 + rand() * 0.35;
    pts.push({ p: [MX + Math.cos(a) * MR, y, MZ + Math.sin(a) * MR], c: ICE2.map((x) => x * b0), part: PART.PROP, aux: 0, b: b0, dot: 1 });
  }
  for (let i = 0; i < n(50); i++) { const a = -Math.PI / 2 + rand() * Math.PI; pts.push({ p: [MX - MR - Math.cos(a) * 0.04 + 0.005, 0.065 + Math.sin(a) * 0.04, MZ], c: ICE2.map((x) => x * 0.45), part: PART.PROP, aux: 0, b: 0.45, dot: 1 }); }
  for (let i = 0; i < n(130); i++) pts.push({ p: [MX + (rand() - 0.5) * 0.06, MH + 0.01, MZ + (rand() - 0.5) * 0.06], c: [0.75, 0.85, 0.82], part: PART.PROP, aux: 13, aux2: rand(), b: 1, dot: 1 });
  return pts;
}
// Sleep: a round cushion (rim + base) under the curled cat.
function cushionShape(rand, count) {
  const pts = [], C = [-0.03, 0, 0.04], RM = 0.74, RT = 0.085, WARM = [0.8, 0.6, 0.45];
  for (let i = 0; i < count * 0.72; i++) {
    const a = rand() * Math.PI * 2, b = rand() * Math.PI * 2, b0 = (0.16 + 0.22 * Math.max(0, Math.sin(b))) * (0.8 + rand() * 0.4);
    const r = RM + Math.cos(b) * RT;
    pts.push({ p: [C[0] + Math.cos(a) * r, 0.07 + Math.sin(b) * RT, C[2] + Math.sin(a) * r * 0.92], c: WARM.map((x) => x * b0), part: PART.PROP, aux: 0, b: b0, dot: 1 });
  }
  for (let i = 0; i < count * 0.28; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * RM, b0 = 0.08 + rand() * 0.06;
    pts.push({ p: [C[0] + Math.cos(a) * r, 0.012, C[2] + Math.sin(a) * r * 0.92], c: WARM.map((x) => x * b0), part: PART.PROP, aux: 0, b: b0, dot: 1 });
  }
  return pts;
}

// ---- assemble ---------------------------------------------------------------
const pack = (list, N, rand) => {
  const extra = dust(Math.max(0, N - list.length), rand);
  const all = list.slice(0, N).concat(extra);
  // shuffle so a morph does not pair one shape's ear with the next shape's ear row by row
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), part = new Uint8Array(N), aux = new Float32Array(N), aux2 = new Float32Array(N), eu = new Float32Array(N), ev = new Float32Array(N), dot = new Float32Array(N), lit = new Float32Array(N);
  all.forEach((q, i) => {
    pos.set(q.p, i * 3); col.set(q.c, i * 3); part[i] = q.part; aux[i] = q.aux || 0; aux2[i] = q.aux2 || 0; eu[i] = q.u || 0; ev[i] = q.v || 0; dot[i] = q.dot || 0; lit[i] = q.lit || 0;
  });
  return { pos, col, part, aux, aux2, eu, ev, dot, lit };
};

// Built as a generator so the page can show real progress: each yield is one finished step.
function* buildSteps(N, catPoints) {
  const rand = rng(1234);
  const BLACKCAT = [0.62, 1, 0.78];
  const sit = sittingCat(), sleep = sleepingCat();
  const sitPts = sampleCat(sit, catPoints, rand, BLACKCAT).concat(eyePoints(sit, 170, rand));
  yield `sampling cat (sitting) ........ ${sitPts.length} pts`;
  const sleepPts = sampleCat(sleep, Math.floor(catPoints * 0.82), rand, BLACKCAT);
  // closed eyes: two short downward arcs on the sleeping face
  for (const ex of [0.325, 0.44]) for (let i = 0; i < 60; i++) { const a = Math.PI * (0.12 + 0.76 * rand()); sleepPts.push({ p: [ex + Math.cos(a) * 0.034, 0.225 - Math.sin(a) * 0.016, 0.305], c: [0.7, 0.95, 0.45], part: PART.EYE, aux: 0, b: 1 }); }
  // warm inner ears (a triangle of points just in front of each ear) and whiskers from the muzzle
  for (const [ex, ey, ez, tl] of [[0.3, 0.38, 0.14, 0.34], [0.47, 0.36, 0.1, -0.4]]) for (let i = 0; i < 70; i++) {
    const v = rand(), w = (rand() - 0.5) * (1 - v) * 0.09, [x, y] = rotZ(ex + w, ey - 0.06 + v * 0.13, ex, ey, -tl);
    sleepPts.push({ p: [x, y, ez + 0.03], c: [0.9 * 0.55, 0.55 * 0.55, 0.45 * 0.55], part: PART.EAR, aux: 0, b: 0.55, dot: 1 });
  }
  for (const side of [-1, 1]) for (const dy of [-0.018, 0, 0.02]) {
    const a0 = [0.4 + side * 0.06, 0.165, 0.33], a1 = [0.4 + side * 0.22, 0.165 + dy * 3 + 0.01, 0.31];
    sleepPts.push(...linePts(a0, a1, 22, [0.75, 0.85, 0.8], 0, 0.002, rand).map((q) => ({ ...q, part: PART.HEAD })));
  }
  sleepPts.push(...cushionShape(rand, Math.min(1800, N - sleepPts.length - 200)));
  yield `sampling cat (curled up) + cushion ${sleepPts.length} pts`;
  const studyPts = sitPts.concat(deskShape(rand, Math.min(3000, N - sitPts.length - 150)));
  yield `desk: laptop, two books, mug .. ${studyPts.length - sitPts.length} pts`;
  const prop = Math.floor(catPoints * 0.8);
  const out = { def: { sit, sleep } };
  out.sit = pack(sitPts, N, rand); out.study = pack(studyPts, N, rand); out.sleep = pack(sleepPts, N, rand);
  yield `packing ${N} particles x 3 poses`;
  out.container = pack(containerShape(rand, prop), N, rand);
  yield "exhibit: container + scan ring";
  out.document = pack(documentShape(rand, prop), N, rand);
  yield "exhibit: document + lens";
  out.agent = pack(agentShape(rand, prop), N, rand);
  yield "exhibit: local agent graph";
  out.core = pack(coreShape(rand, prop), N, rand);
  yield "fiber bundle: 300 strands";
  return out;
}
export const BUILD_STEPS = 8;
export function buildShapes(N, catPoints) {
  const g = buildSteps(N, catPoints); let r;
  while (!(r = g.next()).done);
  return r.value;
}
export async function buildShapesAsync(N, catPoints, onStep) {
  const g = buildSteps(N, catPoints); let r, k = 0;
  while (!(r = g.next()).done) { onStep(r.value, ++k); await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0))); }
  return r.value;
}
