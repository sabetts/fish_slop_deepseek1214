// ---------------------------------------------------------------------------
// Luminous Grotto: a rough rock tunnel and chamber filled with living light.
// The same centreline is used for geometry, collision and the shark's route.
// ---------------------------------------------------------------------------
const CAVE_CTRL = [
  { p: [19.0, 5.0, -9.2], r: 6.5 },
  { p: [20.9, 4.85, -11.9], r: 6.0 },
  { p: [23.6, 5.0, -15.6], r: 5.4 },
  { p: [26.6, 5.1, -19.8], r: 5.1 },
  { p: [29.5, 5.2, -24.6], r: 4.9 },
  { p: [32.0, 5.4, -29.6], r: 5.3 },
  { p: [34.2, 5.6, -34.0], r: 8.4 },
  { p: [35.6, 5.6, -38.6], r: 8.8 },
  { p: [35.8, 5.5, -41.4], r: 7.2 },
];

const CAVE = {
  samples: [],
  frames: [],
  glows: [],
  lights: [],
  boulders: [],
  mesh: null,
  mouthDepth: 0,
  chamberCenter: [35.0, 5.6, -36.5],
};

function evalClosedArr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildCaveCenterline(gl) {
  const ctrl = CAVE_CTRL, n = ctrl.length, subdiv = 8;
  CAVE.samples = [];
  let arc = 0, prev = null;
  for (let i = 0; i < n - 1; i++) {
    const c0 = ctrl[Math.max(0, i - 1)], c1 = ctrl[i], c2 = ctrl[i + 1], c3 = ctrl[Math.min(n - 1, i + 2)];
    for (let k = 0; k < subdiv; k++) {
      const t = k / subdiv;
      const ts = t * t * (3 - 2 * t);
      const p = [0, 0, 0];
      for (let c = 0; c < 3; c++) p[c] = evalClosedArr(c0.p[c], c1.p[c], c2.p[c], c3.p[c], t);
      const r = lerp(c1.r, c2.r, ts);
      if (prev) arc += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
      prev = p;
      CAVE.samples.push({ pos: p, r, s: arc, fi: (i + t) / (n - 1) });
    }
  }
  CAVE.samples.push({ pos: ctrl[n - 1].p.slice(), r: ctrl[n - 1].r, s: arc + 1.5, fi: 1 });
  const N = CAVE.samples.length;
  CAVE.mouthDepth = CAVE.samples[subdiv].s;

  // Tangents and parallel-transported frames
  let prevU = null;
  for (let i = 0; i < N; i++) {
    const sm = CAVE.samples[i];
    const a = CAVE.samples[Math.max(0, i - 1)].pos, b = CAVE.samples[Math.min(N - 1, i + 1)].pos;
    const T = vnorm(vsub(b, a));
    let U;
    if (!prevU) U = vnorm(vcross(T, [0, 1, 0]));
    else U = vnorm(vsub(prevU, vscale(T, vdot(prevU, T))));
    prevU = U;
    const V = vnorm(vcross(U, T));
    sm.U = U; sm.V = V; sm.T = T;
    sm.depth = sm.s - CAVE.mouthDepth;
    CAVE.frames.push(sm);
  }
}

function caveRadius(sm, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const n1 = valueNoise3(c * 1.35 + 5.2, s * 1.35 - 2.1, sm.s * 0.17 + 0.7);
  const n2 = valueNoise3(c * 2.9 - 1.3, s * 2.9 + 4.4, sm.s * 0.33 + 3.1);
  return sm.r * (1 + 0.16 * (n1 - 0.5) * 2 + 0.07 * (n2 - 0.5) * 2);
}

function caveWallOffset(sm, ang, dist) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [
    sm.pos[0] + (sm.U[0] * c * 1.08 + sm.V[0] * s * 0.94) * dist,
    sm.pos[1] + (sm.U[1] * c * 1.08 + sm.V[1] * s * 0.94) * dist,
    sm.pos[2] + (sm.U[2] * c * 1.08 + sm.V[2] * s * 0.94) * dist,
  ];
}

function caveFrameAt(f) {
  const N = CAVE.samples.length;
  const x = clamp(f, 0, 1) * (N - 1);
  const i = Math.min(N - 2, Math.floor(x)), t = x - i;
  const a = CAVE.samples[i], b = CAVE.samples[i + 1];
  return {
    pos: vlerp(a.pos, b.pos, t), r: lerp(a.r, b.r, t),
    U: vnorm(vlerp(a.U, b.U, t)), V: vnorm(vlerp(a.V, b.V, t)), T: vnorm(vlerp(a.T, b.T, t)),
    s: lerp(a.s, b.s, t), depth: lerp(a.depth, b.depth, t), fi: lerp(a.fi, b.fi, t),
  };
}

function nearestCaveSample(p) {
  if (!CAVE.samples.length) return null;
  let best = null, bd = 1e9, bx = 0, by = 0, bz = 0;
  for (let i = 0; i < CAVE.samples.length; i++) {
    const sm = CAVE.samples[i];
    const dx = p[0] - sm.pos[0], dy = p[1] - sm.pos[1], dz = p[2] - sm.pos[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bd) { bd = d2; best = sm; bx = dx; by = dy; bz = dz; }
  }
  return { sample: best, radialDist: Math.sqrt(bd), rx: bx, ry: by, rz: bz };
}

function caveDarkness(pos) {
  const ns = nearestCaveSample(pos);
  if (!ns || ns.sample.depth < 0.2) return 0;
  const inside = 1 - smoothstep(ns.sample.r * 0.95, ns.sample.r * 1.4, ns.radialDist);
  const deep = smoothstep(0.8, 11.0, ns.sample.depth);
  return clamp(inside * deep, 0, 1);
}

const FLUO = {
  cyan: [0.05, 0.82, 0.96],
  aqua: [0.06, 0.9, 0.62],
  magenta: [0.96, 0.16, 0.62],
  lime: [0.42, 0.94, 0.2],
  amber: [1.0, 0.55, 0.14],
  violet: [0.5, 0.3, 1.0],
};

function addGlow(pos, size, color, alpha, phase) {
  CAVE.glows.push({ pos: pos.slice(), size, color: color.slice(), alpha, phase: phase || 0 });
}

function addMushroomCluster(mb, fr, ang, color, rng, count, big) {
  const base = caveWallOffset(fr, ang, fr.r * 0.9);
  const center = fr.pos;
  const toCenter = vnorm(vsub(center, base));
  const upDir = vnorm([toCenter[0] * 0.55 + (rng() - 0.5) * 0.3, 0.9, toCenter[2] * 0.55 + (rng() - 0.5) * 0.3]);
  addBlob(mb, [base[0], base[1] - 0.05, base[2]], 0.38 + rng() * 0.2, [0.2, 0.25, 0.28], P(0, 0.25, 0.12), rng() * 40, {
    segsU: 8, segsV: 6, rough: 0.3, freq: 2.0,
  });
  for (let k = 0; k < count; k++) {
    const off = [(rng() - 0.5) * 0.7, 0, (rng() - 0.5) * 0.7];
    const p0 = [base[0] + off[0], base[1] + 0.04, base[2] + off[2]];
    const h = (big ? 0.55 : 0.32) + rng() * (big ? 0.85 : 0.5);
    const dir = vnorm([upDir[0] + off[0] * 0.6, 1.0, upDir[2] + off[2] * 0.6]);
    const p1 = [p0[0] + dir[0] * h * 0.55 + off[0] * 0.2, p0[1] + dir[1] * h * 0.55, p0[2] + dir[2] * h * 0.55 + off[2] * 0.2];
    const p2 = [p0[0] + dir[0] * h + off[0] * 0.35, p0[1] + dir[1] * h, p0[2] + dir[2] * h + off[2] * 0.35];
    const sr = 0.045 + rng() * 0.035;
    addTube(mb, [p0, p1, p2], [sr * 1.5, sr, sr * 0.85], 6, cmix(color, [0.65, 0.72, 0.72], 0.55), P(0.12, 0.15, 0.1, 0), {
      colorB: cmix(color, [0.9, 0.95, 0.92], 0.45), pB: P(0.45, 0.15, 0.1, 0),
    });
    const cr = (big ? 0.22 : 0.14) + rng() * (big ? 0.22 : 0.12);
    const capCol = cmix(color, [1, 1, 1], 0.03);
    addSphere(mb, [p2[0], p2[1] + 0.02, p2[2]], cr, capCol, P(1.05, 0.0, 0.25, 0), {
      segsU: 10, segsV: 6, scale: [1, 0.5, 1],
      colorFn: (d) => cmix(cmix(color, [1, 1, 0.95], 0.2), capCol, clamp(0.5 - d[1] * 0.5, 0, 1)),
      emisTop: 1.2, emisBottom: 0.52,
    });
    addGlow([p2[0], p2[1] + 0.06, p2[2]], cr * (2.4 + rng() * 1.2), color, 0.25, rng() * TAU);
  }
}

function addAnemoneCluster(mb, base, dir, color, rng, count, height) {
  addBlob(mb, [base[0], base[1] + 0.08, base[2]], 0.34 + rng() * 0.16, [0.17, 0.22, 0.25], P(0, 0.2, 0.1), rng() * 50, {
    segsU: 8, segsV: 6, rough: 0.28, freq: 2.1,
  });
  for (let k = 0; k < count; k++) {
    const a = rng() * TAU, spread = 0.2 + rng() * 0.65;
    const h = height * (0.55 + rng() * 0.6);
    const dx = Math.cos(a), dz = Math.sin(a);
    const p0 = [base[0] + dx * 0.12, base[1] + 0.05, base[2] + dz * 0.12];
    const p1 = [p0[0] + dx * spread * 0.35 + dir[0] * h * 0.3, p0[1] + h * 0.5, p0[2] + dz * spread * 0.35 + dir[2] * h * 0.3];
    const p2 = [p0[0] + dx * spread * 0.7 + dir[0] * h * 0.62 + (rng() - 0.5) * 0.15, p0[1] + h, p0[2] + dz * spread * 0.7 + dir[2] * h * 0.62 + (rng() - 0.5) * 0.15];
    const r = 0.05 + rng() * 0.035;
    addTube(mb, [p0, p1, p2], [r * 1.3, r, r * 0.72], 5, cscale(color, 0.32), P(0.15, 0.15, 0.1, 0), {
      colors: [cscale(color, 0.25), cmix(color, [0.25, 0.3, 0.32], 0.25), cmix(color, [1, 1, 1], 0.25)],
      pA: P(0.08, 0.15, 0.1, 0), pB: P(1.15, 0.1, 0.12, 0),
    });
    addSphere(mb, p2, r * 2.2, cmix(color, [1, 1, 0.95], 0.08), P(1.1, 0, 0.15, 0), { segsU: 8, segsV: 5, scale: [1, 0.85, 1] });
    addGlow(p2, 0.5 + rng() * 0.38, color, 0.3, rng() * TAU);
  }
}

function addGlowWorms(mb, fr, rng, count, color, ceilingOnly) {
  for (let k = 0; k < count; k++) {
    const ang = (ceilingOnly ? PI / 2 : (rng() - 0.5) * 2.6) + (rng() - 0.5) * 1.0;
    const top = caveWallOffset(fr, ang, caveRadius(fr, ang) * 0.93);
    const len = 0.35 + rng() * 1.25;
    const tip = [top[0] + (rng() - 0.5) * 0.25, top[1] - len, top[2] + (rng() - 0.5) * 0.25];
    addTube(mb, [top, [lerp(top[0], tip[0], 0.5) + 0.04, lerp(top[1], tip[1], 0.5), lerp(top[2], tip[2], 0.5)], tip],
      [0.028, 0.022, 0.018], 4, [0.16, 0.22, 0.25], P(0.05, 0.1, 0.2, 0.06));
    addSphere(mb, tip, 0.065 + rng() * 0.03, cmix(color, [1, 1, 1], 0.1), P(1.4, 0, 0.1, 0), { segsU: 7, segsV: 5 });
    addGlow(tip, 0.5 + rng() * 0.4, color, 0.34, rng() * TAU);
  }
}

function addCrystalCluster(mb, base, color, rng, count, scale) {
  for (let k = 0; k < count; k++) {
    const a = rng() * TAU, tilt = 0.15 + rng() * 0.5, h = (0.5 + rng() * 1.3) * scale, r = (0.1 + rng() * 0.14) * scale;
    const dx = Math.cos(a), dz = Math.sin(a);
    const p0 = [base[0] + dx * rng() * 0.45, base[1], base[2] + dz * rng() * 0.45];
    const p1 = [p0[0] + dx * Math.sin(tilt) * h, p0[1] + Math.cos(tilt) * h, p0[2] + dz * Math.sin(tilt) * h];
    const cA = cmix(color, [0.1, 0.2, 0.35], 0.4), cB = cmix(color, [1, 1, 1], 0.35);
    addCylinder(mb, p0, p1, r, 0.015, 6, cA, P(0.18, 0.1, 0.85), { colorB: cB, pB: P(0.8, 0.1, 0.85), caps: false });
    addGlow(vlerp(p0, p1, 0.62), 1.0 * scale + rng() * 0.45, color, 0.16, rng() * TAU);
  }
}

function addWallMushrooms(mb, base, outDir, color, rng, count, size) {
  addBlob(mb, [base[0], base[1], base[2] - 0.15], 0.5 + rng() * 0.25, [0.13, 0.17, 0.21], P(0, 0.1, 0.2), rng() * 40, {
    segsU: 9, segsV: 6, rough: 0.32, freq: 2.0, scale: [1.1, 1.0, 0.6],
  });
  for (let k = 0; k < count; k++) {
    const ox = (rng() - 0.5) * 1.5 * size, oy = (rng() - 0.5) * 1.3 * size;
    const p0 = [base[0] + ox, base[1] + oy, base[2] - 0.05];
    const h = (0.45 + rng() * 0.6) * size;
    const dir = vnorm([outDir[0] + ox * 0.3 + (rng() - 0.5) * 0.5, outDir[1] + oy * 0.3 + 0.15 + (rng() - 0.5) * 0.4, outDir[2]]);
    const p1 = [p0[0] + dir[0] * h, p0[1] + dir[1] * h, p0[2] + dir[2] * h];
    const r = (0.05 + rng() * 0.035) * size;
    addTube(mb, [p0, p1], [r * 1.5, r * 0.9], 6, cmix(color, [0.6, 0.7, 0.72], 0.5), P(0.12, 0.1, 0.1, 0), {
      colorB: cmix(color, [0.9, 0.95, 0.92], 0.4), pB: P(0.45, 0.1, 0.1, 0),
    });
    const cr = (0.2 + rng() * 0.2) * size;
    addSphere(mb, [p1[0], p1[1] + 0.02, p1[2]], cr, cmix(color, [1, 1, 1], 0.03), P(1.05, 0, 0.25, 0), {
      segsU: 10, segsV: 6, scale: [1, 0.5, 1],
      colorFn: (d) => cmix(cmix(color, [1, 1, 0.95], 0.18), cmix(color, [1, 1, 1], 0.03), clamp(0.5 - d[1] * 0.5, 0, 1)),
      emisTop: 1.2, emisBottom: 0.52,
    });
    addGlow([p1[0], p1[1] + 0.05, p1[2]], cr * (2.2 + rng() * 1.1), color, 0.2, rng() * TAU);
  }
}

function addWallCrystals(mb, base, color, rng, count, scale) {
  addBlob(mb, [base[0], base[1], base[2] + 0.25], 0.7 * scale, [0.11, 0.14, 0.18], P(0, 0.05, 0.2), rng() * 30, {
    segsU: 9, segsV: 6, rough: 0.34, freq: 1.9, scale: [1.25, 1.0, 0.7], normalJitter: 0.5,
  });
  for (let k = 0; k < count; k++) {
    const a = rng() * TAU, spread = 0.8 * scale;
    const dx = Math.cos(a) * spread, dy = Math.sin(a) * spread * 0.8 + 0.15;
    const p0 = [base[0] + dx * 0.35, base[1] + dy * 0.35, base[2] - 0.2];
    const len = (0.6 + rng() * 1.1) * scale;
    const dir = vnorm([dx * 0.7, dy * 0.7 + 0.15, 0.85 + rng() * 0.3]);
    const p1 = [p0[0] + dir[0] * len, p0[1] + dir[1] * len, p0[2] + dir[2] * len];
    const r = (0.1 + rng() * 0.11) * scale;
    const cA = cmix(color, [0.08, 0.16, 0.3], 0.35), cB = cmix(color, [1, 1, 1], 0.25);
    addCylinder(mb, p0, p1, r, 0.018, 6, cA, P(0.16, 0.05, 0.85), { colorB: cB, pB: P(0.78, 0.05, 0.85), caps: false });
    addGlow(vlerp(p0, p1, 0.6), 0.9 * scale + rng() * 0.5, color, 0.15, rng() * TAU);
  }
}

function addBackWallGarden(mb, rng) {
  const bx = 35.8, by = 5.5, bz = -40.35;
  const spots = [
    { x: bx - 5.0, y: by + 2.4, col: FLUO.violet, n: 5, size: 1.25 }, { x: bx - 2.6, y: by + 5.0, col: FLUO.cyan, n: 5, size: 1.2 },
    { x: bx + 0.2, y: by + 5.6, col: FLUO.aqua, n: 4, size: 1.1 }, { x: bx + 3.0, y: by + 4.6, col: FLUO.violet, n: 5, size: 1.15 },
    { x: bx + 5.2, y: by + 2.2, col: FLUO.magenta, n: 5, size: 1.2 }, { x: bx + 5.4, y: by - 0.9, col: FLUO.cyan, n: 4, size: 1.15 },
    { x: bx - 5.4, y: by - 0.9, col: FLUO.lime, n: 4, size: 1.1 }, { x: bx - 3.6, y: by + 0.4, col: FLUO.cyan, n: 4, size: 1.0 },
    { x: bx + 3.8, y: by + 0.2, col: FLUO.violet, n: 4, size: 1.0 },
  ];
  for (const sp of spots) {
    const base = [sp.x, sp.y, bz + (rng() - 0.5) * 0.25];
    const out = vnorm([(sp.x - bx) * 0.12, (sp.y - by) * 0.12, 1.0]);
    addWallMushrooms(mb, base, out, sp.col, rng, sp.n, sp.size * 0.82);
  }
  const crystals = [
    [bx - 4.3, 2.7, FLUO.cyan, 6, 1.5], [bx + 4.2, 2.9, FLUO.magenta, 5, 1.35], [bx + 0.6, 9.9, FLUO.aqua, 5, 1.2],
  ];
  for (const [x, y, col, n, sc] of crystals) addWallCrystals(mb, [x, y, bz - 0.1], col, rng, n, sc * 0.82);
  // hanging luminous tendrils over the pool
  for (let k = 0; k < 14; k++) {
    const x = bx + (rng() - 0.5) * 9.5, yTop = by + 5.6 + rng() * 1.2;
    const len = 1.0 + rng() * 2.4;
    const tip = [x + (rng() - 0.5) * 0.4, yTop - len, bz + 0.4 + rng() * 0.5];
    addTube(mb, [[x, yTop, bz], [(x + tip[0]) * 0.5, (yTop + tip[1]) * 0.5, bz + 0.15], tip], [0.032, 0.024, 0.018], 4, [0.13, 0.19, 0.23], P(0.06, 0.05, 0.2, 0.05));
    const col = [FLUO.cyan, FLUO.aqua, FLUO.violet][k % 3];
    addSphere(mb, tip, 0.06 + rng() * 0.035, cmix(col, [1, 1, 1], 0.15), P(2.0, 0, 0.1, 0), { segsU: 7, segsV: 5 });
    addGlow(tip, 0.6 + rng() * 0.5, col, 0.5, rng() * TAU);
  }
}

function addHeartTree(mb, rng) {
  const bx = 35.8, bz = -39.85;
  const y0 = 2.2;
  // trunk
  const trunkPts = [[bx, y0, bz], [bx - 0.12, y0 + 1.1, bz + 0.05], [bx + 0.08, y0 + 2.3, bz + 0.12], [bx - 0.05, y0 + 3.5, bz + 0.15]];
  addTube(mb, trunkPts, [0.34, 0.28, 0.2, 0.12], 7, [0.1, 0.16, 0.26], P(0.08, 0.05, 0.2, 0), {
    colors: [[0.14, 0.13, 0.3], [0.22, 0.2, 0.46], [0.28, 0.4, 0.62], [0.35, 0.62, 0.78]],
    pA: P(0.12, 0.05, 0.2, 0), pB: P(0.42, 0.05, 0.2, 0),
  });
  addBlob(mb, [bx, y0 + 0.05, bz + 0.1], 0.75, [0.11, 0.15, 0.21], P(0, 0.05, 0.2), 77, { segsU: 10, segsV: 7, rough: 0.3, freq: 2.0, scale: [1.2, 0.7, 0.8] });
  const branchDefs = [
    { a: 0.55, len: 3.0, spread: 2.5, up: 2.6, col: FLUO.magenta, y: 1.1 },
    { a: 2.45, len: 3.2, spread: 2.7, up: 2.2, col: FLUO.violet, y: 1.6 },
    { a: 1.45, len: 2.6, spread: 2.0, up: 3.0, col: FLUO.cyan, y: 2.3 },
    { a: 3.6, len: 2.4, spread: 2.2, up: 1.7, col: FLUO.magenta, y: 0.7 },
    { a: 5.2, len: 2.3, spread: 2.1, up: 1.9, col: FLUO.cyan, y: 0.85 },
  ];
  for (const b of branchDefs) {
    const dx = Math.cos(b.a), dy = 0.25 + (b.y / 3.5);
    const pts = [], rad = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      pts.push([bx + dx * b.spread * Math.pow(t, 1.35) + Math.sin(t * 4 + b.a) * 0.15, y0 + b.y + dy * b.up * t + Math.sin(t * 3.2 + b.a * 2) * 0.12, bz + 0.15 + 0.35 * Math.sin(t * PI) + 0.1 * t]);
      rad.push(lerp(0.17, 0.045, t));
    }
    addTube(mb, pts, rad, 6, [0.18, 0.28, 0.5], P(0.25, 0.05, 0.2, 0), {
      colorB: cmix(b.col, [0.85, 0.95, 1], 0.2), pB: P(0.92, 0.05, 0.2, 0),
    });
    // endpoint bulb and a couple of side bulbs
    for (const ti of [0.55, 0.8, 1.0]) {
      const t = ti, idx = Math.min(7, Math.round(t * 7));
      const p = pts[idx];
      const rr = 0.16 - 0.05 * t;
      addSphere(mb, [p[0], p[1] + 0.05, p[2]], rr, cmix(b.col, [1, 1, 1], 0.06), P(1.15, 0, 0.2, 0), { segsU: 9, segsV: 6, scale: [1, 1.15, 1] });
      addGlow([p[0], p[1] + 0.05, p[2]], 1.0 + rng() * 0.45, b.col, 0.23, rng() * TAU);
    }
  }
}

function buildCave(gl) {
  buildCaveCenterline(gl);
  const mb = new MeshBuilder();
  const rng = mulberry32(8088);
  const N = CAVE.samples.length, A = 28;

  // ---- Inner shell ----------------------------------------------------------
  const P3 = [];
  for (let i = 0; i < N; i++) {
    const sm = CAVE.samples[i];
    const row = [];
    for (let j = 0; j <= A; j++) {
      const ang = (j / A) * TAU;
      const rr = caveRadius(sm, ang);
      row.push(caveWallOffset(sm, ang, rr));
    }
    P3.push(row);
  }
  const grid = [];
  for (let i = 0; i < N; i++) {
    const row = [];
    const sm = CAVE.samples[i];
    for (let j = 0; j <= A; j++) {
      const ang = (j / A) * TAU;
      const p = P3[i][j];
      const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1);
      const j0 = (j - 1 + A) % A, j1 = (j + 1) % A;
      const dT = vsub(P3[i1][j], P3[i0][j]);
      const dA = vsub(P3[i][j1], P3[i][j0]);
      let n = vnorm(vcross(dT, dA));
      if (vdot(n, vsub(sm.pos, p)) < 0) n = vscale(n, -1);
      const nn = fbm3(p[0] * 0.28 + 1.2, p[1] * 0.28, p[2] * 0.28 - 0.8, 3);
      let col = cmix([0.10, 0.12, 0.16], [0.28, 0.31, 0.35], clamp(nn * 1.25 - 0.1, 0, 1));
      const mineral = smoothstep(0.52, 0.78, fbm3(p[0] * 0.6 + 7.3, p[1] * 0.6, p[2] * 0.6 - 2.4, 2));
      col = cmix(col, [0.16, 0.3, 0.33], mineral * 0.55);
      const upness = Math.sin(ang);
      if (upness > 0.35) col = cscale(col, 0.78);
      if (upness < -0.45) col = cmix(col, [0.32, 0.29, 0.24], (-upness - 0.45) * 0.9);
      col = cscale(col, 0.86 + 0.24 * (nn - 0.5));
      row.push(mb.addRaw(p, n, col, P(0.0, 0.0, 0.2)));
    }
    grid.push(row);
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < A; j++) mb.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);

  // End wall: a dark dome capping the very last ring, far behind the pool
  {
    const sm = CAVE.samples[N - 1];
    const apex = [sm.pos[0] + sm.T[0] * 2.4, sm.pos[1] + sm.T[1] * 2.4, sm.pos[2] + sm.T[2] * 2.4];
    const inN = vscale(sm.T, -1);
    const apexIdx = mb.addRaw(apex, inN, [0.14, 0.18, 0.24], P(0, 0, 0.15));
    const ring = [];
    for (let j = 0; j <= A; j++) ring.push(mb.addRaw(P3[N - 1][j], inN, [0.14, 0.18, 0.24], P(0, 0, 0.15)));
    for (let j = 0; j < A; j++) mb.tri(ring[j], ring[j + 1], apexIdx);
  }

  // Faceted rock buttresses around the chamber give its walls volume and catch the fill light
  const buttresses = [
    [0.79, 0.12, 1.8], [0.86, 0.42, 1.9], [0.92, 0.08, 1.7],
    [0.80, 3.02, 1.8], [0.87, 2.72, 1.9], [0.93, 3.08, 1.7],
    [0.82, 0.66, 1.6], [0.90, 2.48, 1.65], [0.85, 1.2, 1.5], [0.91, 1.94, 1.5],
    [0.84, -0.32, 1.6], [0.92, -2.82, 1.65],
  ];
  for (const [bf, bang, brb] of buttresses) {
    const fr = caveFrameAt(bf);
    const wp = caveWallOffset(fr, bang, caveRadius(fr, bang) * 0.94);
    addBlob(mb, wp, brb, [0.14, 0.18, 0.24], P(0, 0, 0.16), rng() * 60 + 2, {
      segsU: 11, segsV: 8, scale: [1.25, 1.0, 0.8], rough: 0.36, freq: 1.8 + rng() * 0.4, normalJitter: 0.58,
      colorFn: (d, n1) => {
        const col = cmix([0.07, 0.1, 0.15], [0.28, 0.32, 0.39], clamp(n1 * 1.3 - 0.1, 0, 1));
        return cmix(col, [0.16, 0.27, 0.31], smoothstep(0.2, 0.95, d[1] * 0.5 + 0.5) * 0.35);
      },
    });
  }

  const mbOut = new MeshBuilder();

  // ---- Exterior massif: huge boulders stacked around the passage ------------
  const boulderStarts = [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35, 38, 41, 44, 47, 50, 53, 56, 59, 62];
  for (const bi of boulderStarts) {
    const sm = CAVE.samples[Math.min(N - 2, bi)];
    const early = bi <= 8, mouthRing = bi === 11;
    const count = early ? 2 : (sm.r > 6.5 ? 4 : 3);
    for (let k = 0; k < count; k++) {
      const ang = early ? ((18 + (k + 0.3 + rng() * 0.4) / 2 * 144) * PI / 180) : ((-42 + rng() * 264) * PI / 180);
      const rb = early ? 0.95 + rng() * 0.55 : (mouthRing ? 1.3 + rng() * 0.8 : ((sm.r > 6.5 ? 3.1 : 2.25) + rng() * (sm.r > 6.5 ? 1.9 : 1.35)));
      const off = sm.r * 1.06 + rb * 1.9;
      const dirv = [sm.U[0] * Math.cos(ang) * 1.05 + sm.V[0] * Math.sin(ang) * 0.93,
                    sm.U[1] * Math.cos(ang) * 1.05 + sm.V[1] * Math.sin(ang) * 0.93,
                    sm.U[2] * Math.cos(ang) * 1.05 + sm.V[2] * Math.sin(ang) * 0.93];
      const tx = (rng() - 0.5) * 3.2;
      const c = [sm.pos[0] + dirv[0] * off + sm.T[0] * tx, Math.max(heightAt(sm.pos[0], sm.pos[2]) + rb * 0.25, sm.pos[1] + dirv[1] * off), sm.pos[2] + dirv[2] * off + sm.T[2] * tx];
      const sc = [0.9 + rng() * 0.24, 0.72 + rng() * 0.3, 0.9 + rng() * 0.24];
      addBlob(mbOut, c, rb, [0.25, 0.28, 0.32], P(0, 0.3, 0.1), rng() * 90 + 3, {
        segsU: 11, segsV: 8, scale: sc, rough: 0.46, freq: 1.7 + rng() * 0.55, normalJitter: 0.68,
        colorFn: (d, n1, rrel) => {
          let col = cmix([0.07, 0.09, 0.13], [0.3, 0.34, 0.38], clamp(n1 * 1.35 - 0.15, 0, 1));
          const crev = smoothstep(0.55, 0.85, fbm3(d[0] * 3.1 + bi, d[1] * 3.1, d[2] * 3.1, 2));
          col = cscale(col, 1.0 - crev * 0.35);
          const moss = smoothstep(0.15, 0.95, d[1] * 0.5 + 0.5) * hash3(d[0] * 4 + bi, d[1] * 4, d[2] * 4);
          return cmix(col, [0.2, 0.32, 0.29], moss * 0.42);
        },
      });
      CAVE.boulders.push({ c, r: rb * 1.05 });
    }
  }
  // Mid-layer filler boulders plug gaps between the big outer boulders so no unlit interior shows through
  for (const bi of boulderStarts) {
    if (bi <= 11) continue;
    const sm = CAVE.samples[Math.min(N - 2, bi)];
    const big = sm.r > 6.5;
    for (let k = 0; k < 5; k++) {
      const ang = (-55 + (k + 0.25 + rng() * 0.5) / 5 * 290) * PI / 180;
      const rb = (big ? 2.0 : 1.25) + rng() * (big ? 0.9 : 0.6);
      const off = sm.r * 1.06 + rb * 1.74;
      const dirv = [sm.U[0] * Math.cos(ang) * 1.05 + sm.V[0] * Math.sin(ang) * 0.93,
                    sm.U[1] * Math.cos(ang) * 1.05 + sm.V[1] * Math.sin(ang) * 0.93,
                    sm.U[2] * Math.cos(ang) * 1.05 + sm.V[2] * Math.sin(ang) * 0.93];
      const tx = (rng() - 0.5) * 2.2;
      const cc = [sm.pos[0] + dirv[0] * off + sm.T[0] * tx, Math.max(heightAt(sm.pos[0], sm.pos[2]) + rb * 0.2, sm.pos[1] + dirv[1] * off), sm.pos[2] + dirv[2] * off + sm.T[2] * tx];
      addBlob(mbOut, cc, rb, [0.2, 0.24, 0.28], P(0, 0.3, 0.1), rng() * 90 + 7, {
        segsU: 10, segsV: 7, scale: [1.15, 0.95, 1.1], rough: 0.36, freq: 1.7 + rng() * 0.5, normalJitter: 0.52,
        colorFn: (d, n1) => {
          let col = cmix([0.09, 0.115, 0.16], [0.3, 0.34, 0.38], clamp(n1 * 1.3 - 0.12, 0, 1));
          return cmix(col, [0.2, 0.31, 0.29], smoothstep(0.2, 0.95, d[1] * 0.5 + 0.5) * 0.35);
        },
      });
    }
  }

  // Jagged rim teeth and stalactites so the mouth is not a perfect culvert arch
  {
    const teeth = [
      [0.098, 60, 1.25, 1.25, 1.35], [0.118, 93, 1.4, 1.35, 1.3], [0.126, 126, 1.35, 1.25, 1.4],
      [0.101, 20, 1.2, 1.2, 1.25], [0.107, 160, 1.3, 1.2, 1.3], [0.137, 72, 0.95, 1.1, 1.25],
      [0.104, -28, 1.05, 1.05, 1.15], [0.106, 208, 1.05, 1.05, 1.15], [0.114, 40, 1.0, 1.1, 1.1],
      [0.116, 140, 1.0, 1.1, 1.1], [0.123, 8, 0.9, 1.05, 1.05], [0.123, 172, 0.9, 1.05, 1.05],
    ];
    for (const [f, angDeg, rb, scX, scY] of teeth) {
      const fr = caveFrameAt(f);
      const ang = angDeg * PI / 180;
      const rr = caveRadius(fr, ang);
      const p = caveWallOffset(fr, ang, rr * 1.12);
      const c = [p[0] + fr.T[0] * (rng() - 0.5) * 1.0, p[1], p[2] + fr.T[2] * (rng() - 0.5) * 1.0];
      addBlob(mbOut, c, rb, [0.14, 0.17, 0.21], P(0, 0.2, 0.12), rng() * 80 + 5, {
        segsU: 11, segsV: 8, scale: [scX, scY, 0.95], rough: 0.4, freq: 2.1 + rng() * 0.4, normalJitter: 0.62,
        colorFn: (d, n1) => cmix(cmix([0.07, 0.09, 0.13], [0.27, 0.3, 0.34], clamp(n1 * 1.3 - 0.12, 0, 1)), [0.18, 0.28, 0.27], smoothstep(0.25, 0.95, d[1] * 0.5 + 0.5) * 0.38),
      });
    }
    for (const [f, angDeg, len] of [[0.128, 78, 1.45], [0.138, 107, 1.7], [0.12, 96, 1.2]]) {
      const fr = caveFrameAt(f);
      const ang = angDeg * PI / 180;
      const p = caveWallOffset(fr, ang, caveRadius(fr, ang) * 1.0);
      const tip = [p[0] + 0.12, p[1] - len, p[2] - 0.08];
      addCylinder(mbOut, p, tip, 0.5, 0.035, 7, [0.09, 0.12, 0.16], P(0, 0.15, 0.15), { colorB: [0.18, 0.22, 0.26] });
    }
  }
  // scattered skirt rocks around the mouth and massif
  for (let k = 0; k < 26; k++) {
    const fr = caveFrameAt(0.10 + rng() * 0.85);
    const a = rng() * TAU;
    const dist = fr.r + 7 + rng() * 8;
    const x = fr.pos[0] + Math.cos(a) * dist, z = fr.pos[2] + Math.sin(a) * dist * 0.95;
    // keep the approach apron in front of the mouth open so no stray boulder blocks the threshold
    if (x > 4 && x < 31 && z > -10 && z < 12) continue;
    const rr = 1.2 + rng() * 2.4;
    const y = heightAt(x, z);
    const nearC = nearestCaveSample([x, y + rr * 0.25, z]);
    if (nearC && nearC.radialDist < nearC.sample.r * 1.12 + rr * 0.55) continue;
    addBlob(mbOut, [x, y + rr * 0.25, z], rr, [0.25, 0.28, 0.32], P(0, 0.45, 0.08), rng() * 70, {
      segsU: 11, segsV: 7, scale: [1.1, 0.7, 1.0], rough: 0.36, freq: 1.7, colorFn: rockColorFn(rng() * 30),
    });
  }

  // ---- Living light ---------------------------------------------------------
  // Rim colonies framing the threshold from outside so the dark mouth reads as a living arch
  const rimClusters = [[-0.86, FLUO.cyan, 4, true], [-2.28, FLUO.magenta, 4, true], [1.03, FLUO.violet, 3, false], [2.11, FLUO.cyan, 3, false], [-0.25, FLUO.lime, 3, false], [-2.9, FLUO.violet, 3, false]];
  for (const [ang, col, cnt, big] of rimClusters) addMushroomCluster(mb, caveFrameAt(0.09), ang, col, rng, cnt, big);

  // Welcome clusters at the entrance, then along the tunnel and chamber
  addMushroomCluster(mb, caveFrameAt(0.105), -PI / 2 + 0.62, FLUO.cyan, rng, 5, true);
  addMushroomCluster(mb, caveFrameAt(0.12), -PI / 2 - 0.68, FLUO.magenta, rng, 4, false);
  addMushroomCluster(mb, caveFrameAt(0.15), -PI / 2 + 0.45, FLUO.cyan, rng, 3, false);
  CAVE.lights.push({ pos: caveWallOffset(caveFrameAt(0.11), -PI / 2 + 0.6, 3.6), r: 13, color: FLUO.cyan, intensity: 0.44, phase: 0.4 });

  const tunnelMush = [
    [0.23, +0.7, FLUO.lime, 4, false], [0.30, -0.62, FLUO.cyan, 4, true], [0.36, +0.82, FLUO.violet, 3, false],
    [0.42, -0.55, FLUO.magenta, 4, true], [0.48, +0.58, FLUO.amber, 3, false], [0.54, -0.75, FLUO.cyan, 4, false],
    [0.60, +0.52, FLUO.lime, 4, true], [0.66, -0.55, FLUO.magenta, 3, false], [0.71, +0.8, FLUO.cyan, 4, false],
  ];
  const mushColors = [FLUO.lime, FLUO.cyan, FLUO.violet, FLUO.magenta, FLUO.amber, FLUO.cyan, FLUO.lime, FLUO.magenta, FLUO.cyan];
  tunnelMush.forEach(([f, off, col, cnt, big], i) => {
    const fr = caveFrameAt(f);
    const wand = -PI / 2 + off;
    addMushroomCluster(mb, fr, wand, col, rng, cnt, big);
    if ([0, 5, 7, 8].includes(i)) {
      const lp = caveWallOffset(fr, wand, fr.r * 0.55);
      CAVE.lights.push({ pos: [lp[0], lp[1] + 0.6, lp[2]], r: i > 5 ? 14 : 11, color: col, intensity: 0.4 + (i > 5 ? 0.16 : 0), phase: i * 1.7 });
    }
  });

  // Ceiling glow-worms along the tunnel and chamber
  addGlowWorms(mb, caveFrameAt(0.3), rng, 6, FLUO.aqua, true);
  addGlowWorms(mb, caveFrameAt(0.46), rng, 6, FLUO.cyan, true);
  addGlowWorms(mb, caveFrameAt(0.62), rng, 8, FLUO.aqua, true);
  addGlowWorms(mb, caveFrameAt(0.78), rng, 10, FLUO.cyan, true);
  addGlowWorms(mb, caveFrameAt(0.86), rng, 10, FLUO.aqua, true);
  addGlowWorms(mb, caveFrameAt(0.93), rng, 8, FLUO.violet, true);

  // Anemones: tunnel walls and chamber floor
  const anemSpots = [
    [0.2, -PI / 2 - 0.55, FLUO.aqua], [0.27, -PI / 2 + 0.7, FLUO.magenta], [0.34, -PI / 2 - 0.7, FLUO.lime],
    [0.4, -PI / 2 + 0.55, FLUO.violet], [0.45, -PI / 2 - 0.5, FLUO.cyan], [0.52, -PI / 2 + 0.65, FLUO.amber],
    [0.58, -PI / 2 - 0.6, FLUO.magenta], [0.64, -PI / 2 + 0.55, FLUO.cyan], [0.7, -PI / 2 - 0.5, FLUO.lime],
  ];
  anemSpots.forEach(([f, off, col]) => {
    const fr = caveFrameAt(f);
    const ang = off;
    const base = caveWallOffset(fr, ang, caveRadius(fr, ang) * 0.9);
    base[1] = Math.min(base[1], heightAt(base[0], base[2]) + 0.35) + 0.05;
    const dir = vnorm(vsub(fr.pos, base));
    addAnemoneCluster(mb, base, [dir[0] * 0.4, 0.8, dir[2] * 0.4], col, rng, 5 + ((rng() * 3) | 0), 0.8);
  });

  // Chamber floor anemone gardens
  for (let k = 0; k < 8; k++) {
    const f = 0.76 + rng() * 0.16;
    const fr = caveFrameAt(f);
    const a = rng() * TAU, rad = fr.r * (0.35 + rng() * 0.3);
    const x = fr.pos[0] + Math.cos(a) * rad, z = fr.pos[2] + Math.sin(a) * rad * 0.8;
    const y = heightAt(x, z) + 0.05;
    const col = [FLUO.cyan, FLUO.magenta, FLUO.lime, FLUO.aqua, FLUO.violet, FLUO.amber][k % 6];
    addAnemoneCluster(mb, [x, y, z], [0, 0.9, 0], col, rng, 6 + ((rng() * 3) | 0), 1.0 + rng() * 0.35);
  }

  // Crystals around the chamber rim
  const crystalSpots = [
    [0.76, -PI / 2 + 0.75, FLUO.cyan, 6, 1.15], [0.80, -PI / 2 - 0.7, FLUO.violet, 5, 1.0],
    [0.92, -PI / 2 + 0.85, FLUO.aqua, 5, 1.25], [0.87, -PI / 2 - 0.95, FLUO.magenta, 4, 0.9],
  ];
  crystalSpots.forEach(([f, ang, col, cnt, sc]) => {
    const fr = caveFrameAt(f);
    const base = caveWallOffset(fr, ang, caveRadius(fr, ang) * 0.88);
    base[1] = Math.min(base[1], heightAt(base[0], base[2]) + 0.4) - 0.05;
    addCrystalCluster(mb, base, col, rng, cnt, sc);
  });

  // Big mushrooms framing the chamber
  const bigMush = [
    [0.745, -PI / 2 + 0.55, FLUO.cyan, 4, false], [0.775, -PI / 2 - 0.62, FLUO.magenta, 4, false],
    [0.83, PI / 2 + 0.65, FLUO.violet, 4, false], [0.90, -PI / 2 + 0.7, FLUO.lime, 5, true],
    [0.95, -PI / 2 - 0.55, FLUO.cyan, 5, true], [0.99, PI / 2 - 0.6, FLUO.magenta, 4, false],
  ];
  bigMush.forEach(([f, ang, col, cnt, big]) => addMushroomCluster(mb, caveFrameAt(f), ang, col, rng, cnt, big));

  // Chamber lights
  const chamberLights = [
    [0.76, -PI / 2 + 0.55, FLUO.cyan, 15, 0.66, 0.3], [0.775, -PI / 2 - 0.6, FLUO.magenta, 15, 0.58, 1.2],
    [0.93, -PI / 2 + 0.55, FLUO.lime, 14, 0.46, 2.9], [0.80, -PI / 2 - 0.9, FLUO.violet, 14, 0.44, 3.6],
  ];
  chamberLights.forEach(([f, ang, col, r, inten, ph]) => {
    const fr = caveFrameAt(f);
    const lp = caveWallOffset(fr, ang, fr.r * 0.5);
    CAVE.lights.push({ pos: lp, r, color: col, intensity: inten, phase: ph });
  });
  // aura washing the back wall and pool
  CAVE.lights.push({ pos: [35.8, 6.6, -38.4], r: 18, color: [0.28, 0.78, 0.96], intensity: 0.8, phase: 4.1 });
  // cool fill on the chamber's right-hand wall (replaces one mid-tunnel lamp)
  CAVE.lights.push({ pos: [40.0, 6.0, -37.0], r: 13, color: [0.4, 0.5, 0.96], intensity: 0.75, phase: 5.3 });

  // Bioluminescent garden on the chamber's back wall
  addHeartTree(mb, rng);
  addBackWallGarden(mb, rng);
  addGlow([35.8, 5.4, -40.1], 11.0, [0.14, 0.5, 0.74], 0.11, 1.1);
  addGlow([35.8, 8.4, -40.1], 8.0, [0.46, 0.24, 0.78], 0.07, 2.4);
  // soft bioluminescent mist: lifts the black walls just enough to show depth behind each colony
  addGlow([22.6, 6.1, -14.2], 7.5, [0.13, 0.22, 0.44], 0.11, 0.9);
  addGlow([25.6, 5.2, -18.2], 7.5, [0.28, 0.16, 0.46], 0.09, 2.2);
  addGlow([31.4, 8.2, -24.0], 8.5, [0.10, 0.22, 0.42], 0.075, 0.3);
  addGlow([26.4, 6.8, -15.8], 7.0, [0.12, 0.2, 0.36], 0.06, 1.5);
  addGlow([30.8, 8.6, -29.6], 9.5, [0.24, 0.15, 0.46], 0.075, 1.7);
  addGlow([33.6, 7.4, -33.4], 11.0, [0.08, 0.26, 0.4], 0.08, 2.6);
  addGlow([38.2, 9.6, -36.2], 10.0, [0.28, 0.15, 0.44], 0.07, 3.3);
  addGlow([31.0, 7.2, -37.6], 10.0, [0.08, 0.25, 0.36], 0.07, 4.0);
  addGlow([35.8, 10.6, -33.0], 9.0, [0.1, 0.22, 0.42], 0.06, 4.7);

  // Glowing vent pool near the back of the chamber
  const poolFrame = caveFrameAt(0.905);
  const poolX = poolFrame.pos[0], poolZ = poolFrame.pos[2] - 0.5;
  const poolY = Math.max(heightAt(poolX, poolZ), heightAt(poolFrame.pos[0], poolFrame.pos[2])) + 0.07;
  CAVE.pool = [poolX, poolY, poolZ];
  addDisc(mb, [poolX, poolY, poolZ], 2.6, 22, [0.012, 0.11, 0.19], P(0.18, 0, 0.2));
  addDisc(mb, [poolX + 0.07, poolY + 0.012, poolZ - 0.05], 2.06, 20, [0.02, 0.2, 0.29], P(0.27, 0, 0.2));
  addDisc(mb, [poolX - 0.06, poolY + 0.024, poolZ + 0.04], 1.48, 18, [0.03, 0.3, 0.39], P(0.36, 0, 0.2));
  addDisc(mb, [poolX + 0.04, poolY + 0.036, poolZ - 0.02], 0.88, 14, [0.055, 0.42, 0.5], P(0.46, 0, 0.2));
  addDisc(mb, [poolX - 0.35, poolY + 0.05, poolZ - 0.4], 0.34, 12, [0.2, 0.72, 0.78], P(0.62, 0, 0.3));
  addGlow([poolX - 0.35, poolY + 0.2, poolZ - 0.4], 1.1, [0.45, 0.95, 0.95], 0.22, 0.7);
  addGlow([poolX, poolY + 0.45, poolZ], 4.2, [0.08, 0.62, 0.74], 0.13, 0.5);
  addGlow([poolX, poolY + 0.25, poolZ], 1.8, [0.3, 0.82, 0.8], 0.16, 1.9);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU + rng() * 0.4;
    const rr = 2.8 + rng() * 0.4;
    const x = poolX + Math.cos(a) * rr, z = poolZ + Math.sin(a) * rr;
    addBlob(mb, [x, poolY + 0.1, z], 0.35 + rng() * 0.35, [0.16, 0.2, 0.24], P(0, 0.2, 0.2), rng() * 30, {
      segsU: 8, segsV: 6, rough: 0.3, freq: 2.0,
    });
    if (k % 2 === 0) {
      addCrystalCluster(mb, [x + Math.cos(a) * 0.2, poolY + 0.05, z + Math.sin(a) * 0.2], k % 4 === 0 ? FLUO.cyan : FLUO.violet, rng, 3, 0.65);
    }
  }

  CAVE.mesh = mb.build(gl);
  CAVE.meshExterior = mbOut.build(gl);
  return { interior: CAVE.mesh, exterior: CAVE.meshExterior };
}
