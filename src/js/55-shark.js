// ---------------------------------------------------------------------------
// The grey pilgrim: a 4.5 m reef shark that patrols the entire world on a loop,
// swimming through the kelp, past the wreck and right through the cave.
// Local frame: +X forward (nose), +Y up, Z sideways.
// ---------------------------------------------------------------------------
const SHARK = {
  mesh: null,
  path: null,
  s: 0,
  speed: 3.15,
  pos: [8, 9, 9],
  fwd: [1, 0, 0],
  model: null,
  lane: 0,
};

const SHARK_WAYPOINTS = [
  [2.0, 9.4, 12.0],
  [-14.0, 9.2, 15.0],
  [-27.0, 8.6, 20.0],
  [-39.0, 8.2, 16.0],
  [-45.0, 7.2, 4.0],
  [-36.0, 7.6, -8.0],
  [-18.0, 9.0, -5.0],
  [4.0, 9.2, 8.5],
  [15.5, 8.0, 4.5],
  [20.3, 6.4, 0.0],
  [22.2, 5.7, -13.0],
  [25.0, 5.6, -17.8],
  [28.0, 5.6, -22.8],
  [30.8, 5.7, -28.0],
  [33.2, 5.8, -32.3],
  [38.0, 5.4, -35.8],
  [38.6, 5.2, -38.8],
  [36.4, 5.0, -40.8],
  [33.5, 5.2, -39.3],
  [32.8, 4.8, -36.0],
  [32.2, 4.5, -32.2],
  [30.4, 4.2, -27.0],
  [27.7, 4.2, -22.0],
  [24.8, 4.3, -17.5],
  [22.0, 4.5, -13.0],
  [19.0, 5.3, -7.8],
  [14.5, 7.4, 0.5],
];

function makeClosedPath(points, subdiv = 24) {
  const n = points.length;
  const pos = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let k = 0; k < subdiv; k++) {
      const t = k / subdiv, t2 = t * t, t3 = t2 * t;
      const q = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        q[c] = 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
      }
      pos.push(q);
    }
  }
  const cum = [0];
  for (let i = 1; i <= pos.length; i++) {
    const a = pos[i - 1], b = pos[i % pos.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return { pos, cum, length: cum[pos.length], subdiv, n };
}

function samplePath(path, s, out) {
  const L = path.length;
  s = ((s % L) + L) % L;
  const cum = path.cum;
  let lo = 0, hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const span = cum[lo + 1] - cum[lo] || 1;
  const t = (s - cum[lo]) / span;
  const a = path.pos[lo % path.pos.length], b = path.pos[(lo + 1) % path.pos.length];
  out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t);
  return out;
}

function initShark(gl) {
  SHARK.path = makeClosedPath(SHARK_WAYPOINTS, 26);
  // Start on the stretch that crosses in front of the spawn point.
  let best = 1e9, bestI = 0;
  for (let i = 0; i < SHARK.path.pos.length; i++) {
    const p = SHARK.path.pos[i];
    const d = Math.hypot(p[0] - 5.5, p[1] - 9.0, p[2] - 9.4);
    if (d < best) { best = d; bestI = i; }
  }
  SHARK.s = SHARK.path.cum[bestI];
  updateSharkTransform(0, 0);

  const mb = new MeshBuilder();
  const top = [0.20, 0.27, 0.34], side = [0.36, 0.44, 0.50], belly = [0.86, 0.87, 0.83];
  const prm = P(0.0, 0.3, 0.42, 0.0);
  const stations = [
    [2.3, 0.02], [2.15, 0.14], [1.9, 0.27], [1.55, 0.39], [1.1, 0.49], [0.55, 0.56],
    [-0.1, 0.57], [-0.7, 0.49], [-1.25, 0.37], [-1.75, 0.24], [-2.15, 0.14], [-2.4, 0.085], [-2.62, 0.05],
  ];
  const radiusAt = (x) => {
    for (let i = 0; i < stations.length - 1; i++) {
      if (x <= stations[i][0] && x >= stations[i + 1][0]) {
        const t = (stations[i][0] - x) / (stations[i][0] - stations[i + 1][0]);
        return lerp(stations[i][1], stations[i + 1][1], t);
      }
    }
    return 0.1;
  };
  const segs = 12;
  const rings = [];
  for (const [x, r] of stations) {
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU;
      const cy = Math.cos(a), sz = Math.sin(a);
      const y = cy * r * 1.12;
      const z = sz * r * 0.86;
      let col;
      if (cy >= 0) col = cmix(side, top, smoothstep(0.1, 0.8, cy));
      else col = cmix(side, belly, smoothstep(0.1, 0.8, -cy));
      // lighter flank highlight and darker snout
      col = cmix(col, [0.52, 0.6, 0.64], Math.exp(-Math.pow((cy + 0.05) * 4.0, 2)) * 0.22);
      if (x > 1.6 && cy < 0.05) col = cmix(col, [0.10, 0.13, 0.17], smoothstep(1.6, 2.15, x) * smoothstep(0.05, 0.55, -cy) * 0.75);
      if (x > 1.7) col = cmix(col, [0.14, 0.18, 0.22], smoothstep(1.7, 2.25, x) * 0.35);
      const saddle = Math.exp(-Math.pow((x - 0.35) / 0.55, 2)) + 0.6 * Math.exp(-Math.pow((x + 1.15) / 0.45, 2));
      if (cy > 0.25) col = cscale(col, 1.0 - 0.14 * saddle);
      const n = vnorm([x > 1.2 ? 0.24 : 0, cy, sz * 0.72]);
      ring.push(mb.addRaw([x, y, z], n, col, prm));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segs; j++) mb.quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]);
  }
  // gill slits
  for (const sx of [-1, 1]) {
    for (const gx of [1.5, 1.37, 1.24, 1.11, 0.98]) {
      const r = radiusAt(gx);
      addBox(mb, [gx, -0.06, sx * (r * 0.84 + 0.004)], [0.012, 0.105, 0.012], [0.15, 0.21, 0.27], prm, [0, 0, sx * -0.16]);
    }
  }
  // eyes
  for (const sx of [-1, 1]) {
    addSphere(mb, [1.86, 0.115, sx * 0.235], 0.045, [0.015, 0.018, 0.022], P(0, 0, 0.8, 0), { segsU: 8, segsV: 6 });
  }
  // dorsal fin (slightly thick)
  const finDark = [0.19, 0.26, 0.33], finMid = [0.27, 0.35, 0.42];
  for (const dz of [-0.035, 0.035]) {
    const a = mb.addRaw([0.62, 0.5, dz], [0, 0.4, 1], finMid, prm);
    const b = mb.addRaw([-0.32, 1.16, dz], [0, 0.4, 1], finDark, prm);
    const c = mb.addRaw([-0.34, 0.5, dz], [0, 0.4, 1], finDark, prm);
    mb.tri(a, b, c);
  }
  // second dorsal
  for (const dz of [-0.03, 0.03]) {
    const a = mb.addRaw([-1.15, 0.33, dz], [0, 0.4, 1], finMid, prm);
    const b = mb.addRaw([-1.55, 0.62, dz], [0, 0.4, 1], finDark, prm);
    const c = mb.addRaw([-1.62, 0.26, dz], [0, 0.4, 1], finDark, prm);
    mb.tri(a, b, c);
  }
  // tail fin (crescent)
  const tA = mb.addRaw([-2.35, 0.15, 0], [0, 0.3, 1], finDark, prm);
  const tB = mb.addRaw([-3.38, 1.02, 0], [0, 0.3, 1], finDark, prm);
  const tC = mb.addRaw([-2.72, 0.06, 0], [0, 0.3, 1], finMid, prm);
  const tD = mb.addRaw([-2.35, -0.12, 0], [0, 0.3, 1], finDark, prm);
  const tE = mb.addRaw([-3.14, -0.82, 0], [0, 0.3, 1], finDark, prm);
  mb.tri(tA, tB, tC); mb.tri(tD, tC, tE);
  // pectoral fins
  for (const s of [-1, 1]) {
    const p0 = mb.addRaw([1.02, -0.16, s * 0.36], [0, 0.6, 0.6 * s], finMid, prm);
    const p1 = mb.addRaw([0.15, -0.34, s * 0.36], [0, 0.6, 0.6 * s], finMid, prm);
    const p2 = mb.addRaw([0.22, -0.5, s * 1.45], [0, 0.6, 0.6 * s], finDark, prm);
    const p3 = mb.addRaw([0.55, -0.3, s * 1.2], [0, 0.6, 0.6 * s], finDark, prm);
    mb.tri(p0, p3, p2); mb.tri(p0, p2, p1);
  }
  // pelvic fins
  for (const s of [-1, 1]) {
    const p0 = mb.addRaw([-0.45, -0.44, s * 0.22], [0, 0.5, 0.5 * s], finMid, prm);
    const p1 = mb.addRaw([-0.95, -0.44, s * 0.22], [0, 0.5, 0.5 * s], finMid, prm);
    const p2 = mb.addRaw([-0.85, -0.7, s * 0.62], [0, 0.5, 0.5 * s], finDark, prm);
    mb.tri(p0, p2, p1);
  }
  SHARK.mesh = mb.build(gl);
}

const _sp = [0, 0, 0], _sp2 = [0, 0, 0];
function caveCorridorClamp(p, frac = 0.46) {
  const c = nearestCaveSample(p);
  if (c && c.radialDist < c.sample.r + 2.5 && c.sample.depth > 0.4) {
    const lim = c.sample.r * frac;
    if (c.radialDist > lim) {
      const k = lim / (c.radialDist || 1e-5);
      p[0] = c.sample.pos[0] + c.rx * k;
      p[1] = c.sample.pos[1] + c.ry * k;
      p[2] = c.sample.pos[2] + c.rz * k;
    }
  }
  return p;
}

function updateSharkTransform(time, dt) {
  const path = SHARK.path;
  if (!path) return;
  SHARK.s = (SHARK.s + SHARK.speed * dt) % path.length;
  samplePath(path, SHARK.s, _sp);
  caveCorridorClamp(_sp, 0.45);
  samplePath(path, SHARK.s + 0.35, _sp2);
  caveCorridorClamp(_sp2, 0.45);
  const fwd = vnorm(vsub(_sp2, _sp));
  samplePath(path, SHARK.s + 1.7, _sp2);
  caveCorridorClamp(_sp2, 0.45);
  const fwdAhead = vnorm(vsub(_sp2, _sp));
  const upRef = [0, 1, 0];
  const side = vnorm(vcross(fwd, upRef));
  const turnY = vcross(fwd, fwdAhead)[1];
  const bank = clamp(turnY * 5.0, -0.55, 0.55);
  const up = vnorm([upRef[0] - side[0] * bank, upRef[1] - side[1] * bank, upRef[2] - side[2] * bank]);
  SHARK.pos[0] = _sp[0]; SHARK.pos[1] = _sp[1]; SHARK.pos[2] = _sp[2];
  SHARK.fwd = fwd;
  SHARK.model = m4basis(fwd, up, _sp);
}

function updateShark(dt) {
  updateSharkTransform(0, dt);
}

function drawShark(gl, prog, proj, view, time) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).m4('uModel', SHARK.model).f('uTime', time).f('uPhase', SHARK.s * 0.6);
  gl.bindVertexArray(SHARK.mesh.vao);
  gl.drawElements(gl.TRIANGLES, SHARK.mesh.count, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);
}
