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
  [2.0, 6.2, 13.6],
  [-14.0, 8.4, 15.0],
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
  [8.5, 6.9, 10.8],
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
    const d = Math.hypot(p[0] - 3.2, p[1] - 6.2, p[2] - 13.4);
    if (d < best) { best = d; bestI = i; }
  }
  SHARK.s = SHARK.path.cum[bestI];
  updateSharkTransform(0, 0);

  const mb = new MeshBuilder();
  const top = [0.13, 0.19, 0.26], side = [0.33, 0.41, 0.47], belly = [0.9, 0.9, 0.86];
  const prm = P(0.0, 0.3, 0.42, 0.0);
  const stations = [
    [2.5, 0.015], [2.35, 0.11], [2.1, 0.21], [1.8, 0.31], [1.4, 0.41], [0.9, 0.48], [0.3, 0.5],
    [-0.3, 0.46], [-0.9, 0.38], [-1.45, 0.27], [-1.95, 0.16], [-2.3, 0.095], [-2.55, 0.058], [-2.72, 0.038],
  ];
  const YS = 1.02, ZS = 0.74;
  const radiusAt = (x) => {
    for (let i = 0; i < stations.length - 1; i++) {
      if (x <= stations[i][0] && x >= stations[i + 1][0]) {
        const t = (stations[i][0] - x) / (stations[i][0] - stations[i + 1][0]);
        return lerp(stations[i][1], stations[i + 1][1], t);
      }
    }
    return 0.06;
  };
  const segs = 14;
  const rings = [];
  for (const [x, r] of stations) {
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU;
      const cy = Math.cos(a), sz = Math.sin(a);
      const y = cy * r * YS;
      const z = sz * r * ZS;
      let col;
      if (cy >= 0) col = cmix(side, top, smoothstep(0.08, 0.72, cy));
      else col = cmix(side, belly, smoothstep(0.06, 0.68, -cy));
      // bright lateral sheen along the flank
      col = cmix(col, [0.6, 0.68, 0.72], Math.exp(-Math.pow((cy + 0.02) * 4.2, 2)) * 0.3);
      // dark snout top and mouth-underside shading
      if (x > 1.55 && cy < 0.02) col = cmix(col, [0.08, 0.11, 0.15], smoothstep(1.55, 2.2, x) * smoothstep(0.02, 0.5, -cy) * 0.8);
      if (x > 1.7) col = cmix(col, [0.1, 0.14, 0.19], smoothstep(1.7, 2.35, x) * 0.42);
      // faint saddle markings
      const saddle = Math.exp(-Math.pow((x - 0.4) / 0.55, 2)) + 0.65 * Math.exp(-Math.pow((x + 1.2) / 0.42, 2));
      if (cy > 0.22) col = cscale(col, 1.0 - 0.16 * saddle);
      const n = vnorm([x > 1.2 ? 0.25 : 0, cy, sz * 0.78]);
      ring.push(mb.addRaw([x, y, z], n, col, prm));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segs; j++) mb.quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]);
  }
  // gill slits
  for (const sx of [-1, 1]) {
    for (const gx of [1.52, 1.4, 1.28, 1.16, 1.04]) {
      const r = radiusAt(gx);
      addBox(mb, [gx, -0.055, sx * (r * ZS + 0.006)], [0.012, 0.1, 0.012], [0.13, 0.19, 0.25], prm, [0, 0, sx * -0.16]);
    }
  }
  // eyes with a dark socket
  for (const sx of [-1, 1]) {
    const ez = radiusAt(1.8) * ZS * 0.9;
    addSphere(mb, [1.8, 0.095, sx * ez], 0.05, [0.012, 0.015, 0.02], P(0, 0, 0.9, 0), { segsU: 8, segsV: 6 });
    addSphere(mb, [1.78, 0.1, sx * (ez - 0.018)], 0.072, [0.08, 0.11, 0.14], prm, { segsU: 8, segsV: 6, scale: [0.7, 0.7, 0.35] });
  }
  // slightly open mouth: dark slit with a pale lower jaw edge
  addBox(mb, [2.04, -0.165, 0], [0.29, 0.024, 0.155], [0.05, 0.065, 0.09], prm, [0, 0, 0.27]);
  addBox(mb, [1.99, -0.21, 0], [0.2, 0.02, 0.115], [0.52, 0.56, 0.56], prm, [0, 0, 0.22]);
  // dorsal fins (thin planes, slightly offset for body)
  const finDark = [0.2, 0.27, 0.34], finMid = [0.3, 0.38, 0.44], finEdge = [0.44, 0.52, 0.57];
  for (const dz of [-0.03, 0.03]) {
    const a1 = mb.addRaw([0.82, 0.4, dz], [0, 0.4, 1], finMid, prm);
    const b1 = mb.addRaw([-0.34, 1.16, dz], [0, 0.4, 1], finDark, prm);
    const c1 = mb.addRaw([-0.4, 0.5, dz], [0, 0.4, 1], finDark, prm);
    const d1 = mb.addRaw([-0.6, 0.58, dz], [0, 0.4, 1], finEdge, prm);
    mb.tri(a1, b1, c1);
    mb.tri(c1, b1, d1);
  }
  for (const dz of [-0.025, 0.025]) {
    const a1 = mb.addRaw([-1.2, 0.3, dz], [0, 0.4, 1], finMid, prm);
    const b1 = mb.addRaw([-1.62, 0.64, dz], [0, 0.4, 1], finDark, prm);
    const c1 = mb.addRaw([-1.72, 0.24, dz], [0, 0.4, 1], finDark, prm);
    mb.tri(a1, b1, c1);
  }
  // caudal fin: clear crescent with an upper and a lower lobe
  // Caudal fin: lobes grow directly out of the tail stock so there is no gap at the joint.
  for (const dz of [-0.022, 0.022]) {
    const tRootTop = mb.addRaw([-2.56, 0.062, dz], [0, 0.3, 1], finMid, prm);
    const tRootMid = mb.addRaw([-2.66, 0.0, dz], [0, 0.3, 1], finMid, prm);
    const tRootBot = mb.addRaw([-2.56, -0.062, dz], [0, 0.3, 1], finMid, prm);
    const tUpTip = mb.addRaw([-3.52, 1.02, dz], [0, 0.3, 1], finDark, prm);
    const tLoMid = mb.addRaw([-3.08, 0.42, dz], [0, 0.3, 1], finEdge, prm);
    const tNotch = mb.addRaw([-2.86, 0.02, dz], [0, 0.3, 1], finMid, prm);
    const tLoMid2 = mb.addRaw([-3.0, -0.36, dz], [0, 0.3, 1], finEdge, prm);
    const tLoTip = mb.addRaw([-3.26, -0.84, dz], [0, 0.3, 1], finDark, prm);
    // upper and lower lobes, plus a small gusset filling the fork root
    mb.tri(tRootTop, tUpTip, tNotch);
    mb.tri(tRootTop, tNotch, tRootMid);
    mb.tri(tRootMid, tNotch, tRootBot);
    mb.tri(tNotch, tLoTip, tRootBot);
    mb.tri(tNotch, tLoMid2, tLoTip);
    mb.tri(tRootTop, tLoMid, tUpTip);
  }
  // pectoral fins
  for (const s of [-1, 1]) {
    const zr = radiusAt(0.95) * ZS * 0.82;
    const p0 = mb.addRaw([1.08, -0.14, s * zr], [0, 0.6, 0.6 * s], finMid, prm);
    const p1 = mb.addRaw([0.18, -0.32, s * zr], [0, 0.6, 0.6 * s], finMid, prm);
    const p2 = mb.addRaw([0.2, -0.55, s * 1.62], [0, 0.6, 0.6 * s], finDark, prm);
    const p3 = mb.addRaw([0.62, -0.28, s * 1.3], [0, 0.6, 0.6 * s], finDark, prm);
    mb.tri(p0, p3, p2); mb.tri(p0, p2, p1);
  }
  // pelvic fins
  for (const s of [-1, 1]) {
    const zr = radiusAt(-0.7) * ZS * 0.82;
    const p0 = mb.addRaw([-0.42, -0.38, s * zr], [0, 0.5, 0.5 * s], finMid, prm);
    const p1 = mb.addRaw([-0.9, -0.36, s * zr], [0, 0.5, 0.5 * s], finMid, prm);
    const p2 = mb.addRaw([-0.84, -0.56, s * 0.5], [0, 0.5, 0.5 * s], finDark, prm);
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
  SHARK.model = m4mul(m4basis(fwd, up, _sp), m4scale(0.74, 0.74, 0.74));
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
