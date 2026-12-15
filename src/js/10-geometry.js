// ---------------------------------------------------------------------------
// Mesh building: interleaved [pos3, normal3, color3, params4(emissive,caustic,spec,sway)]
// ---------------------------------------------------------------------------
class MeshBuilder {
  constructor() {
    this.v = [];
    this.idx = [];
    this.xf = null;
  }
  setTransform(m) { this.xf = m || null; return this; }
  addRaw(pos, normal, color, prm) {
    let p = pos, n = normal;
    if (this.xf) {
      p = m4transformPoint(this.xf, pos);
      n = vnorm(m4transformDir(this.xf, normal));
    }
    const i = this.v.length / 13;
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], color[0], color[1], color[2],
      prm[0], prm[1], prm[2], prm[3]);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  get vertexCount() { return this.v.length / 13; }
  get triCount() { return this.idx.length / 3; }
  build(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = makeBuffer(gl, new Float32Array(this.v));
    const stride = 13 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 36);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: this.idx.length, tris: this.idx.length / 3 };
  }
}

const P = (em = 0, caust = 0, spec = 0, sway = 0) => [em, caust, spec, sway];

function addBox(mb, c, half, color, prm, rot) {
  const faces = [
    { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
    { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0] },
  ];
  const R = rot ? m4mul(m4rotZ(rot[2] || 0), m4mul(m4rotY(rot[1] || 0), m4rotX(rot[0] || 0))) : null;
  const tf = (d) => (R ? m4transformDir(R, d) : d);
  for (const f of faces) {
    const n = tf(f.n), u = tf(f.u), v = tf(f.v);
    const offs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ids = [];
    for (const [su, sv] of offs) {
      let px = c[0] + f.n[0] * half[0] + f.u[0] * su * half[0] + f.v[0] * sv * half[0];
      let py = c[1] + f.n[1] * half[1] + f.u[1] * su * half[1] + f.v[1] * sv * half[1];
      let pz = c[2] + f.n[2] * half[2] + f.u[2] * su * half[2] + f.v[2] * sv * half[2];
      if (R) { const t = m4transformDir(R, [px - c[0], py - c[1], pz - c[2]]); px = c[0] + t[0]; py = c[1] + t[1]; pz = c[2] + t[2]; }
      ids.push(mb.addRaw([px, py, pz], n, color, prm));
    }
    mb.quad(ids[0], ids[1], ids[2], ids[3]);
  }
}

function addCylinder(mb, a, b, ra, rb, segs, colorA, prmA, opts = {}) {
  const colorB = opts.colorB || colorA;
  const prmB = opts.pB || prmA;
  const axis = vsub(b, a), len = vlen(axis);
  if (len < 1e-6) return;
  const ax = vscale(axis, 1 / len);
  const ref = Math.abs(ax[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  const u = vnorm(vcross(ax, ref));
  const v = vcross(ax, u);
  const ringA = [], ringB = [];
  for (let i = 0; i <= segs; i++) {
    const ang = (i / segs) * TAU, c = Math.cos(ang), s = Math.sin(ang);
    const rdir = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
    const n = vnorm([rdir[0] * len + ax[0] * (ra - rb), rdir[1] * len + ax[1] * (ra - rb), rdir[2] * len + ax[2] * (ra - rb)]);
    ringA.push(mb.addRaw(vmad(a, rdir, ra), n, colorA, prmA));
    ringB.push(mb.addRaw(vmad(b, rdir, rb), n, colorB, prmB));
  }
  for (let i = 0; i < segs; i++) mb.quad(ringA[i], ringA[i + 1], ringB[i + 1], ringB[i]);
  if (opts.caps !== false) {
    const na = vscale(ax, -1), nb = ax;
    const ca = mb.addRaw(a, na, colorA, prmA), cb = mb.addRaw(b, nb, colorB, prmB);
    const ra0 = [], rb0 = [];
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * TAU, c = Math.cos(ang), s = Math.sin(ang);
      const rdir = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      if (ra > 1e-4) ra0.push(mb.addRaw(vmad(a, rdir, ra), na, colorA, prmA));
      if (rb > 1e-4) rb0.push(mb.addRaw(vmad(b, rdir, rb), nb, colorB, prmB));
    }
    if (ra > 1e-4) for (let i = 0; i < segs; i++) mb.tri(ca, ra0[i + 1], ra0[i]);
    if (rb > 1e-4) for (let i = 0; i < segs; i++) mb.tri(cb, rb0[i], rb0[i + 1]);
  }
}

function addSphere(mb, c, r, color, prm, opts = {}) {
  const segsU = opts.segsU || 12, segsV = opts.segsV || 8;
  const sc = opts.scale || [1, 1, 1];
  const colorFn = opts.colorFn || null;
  const e1 = opts.emisTop, e2 = opts.emisBottom;
  const grid = [];
  for (let iv = 0; iv <= segsV; iv++) {
    const lat = -PI / 2 + (iv / segsV) * PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    const row = [];
    for (let iu = 0; iu <= segsU; iu++) {
      const lon = (iu / segsU) * TAU;
      const dir = [cl * Math.cos(lon), sl, cl * Math.sin(lon)];
      const pos = [c[0] + dir[0] * r * sc[0], c[1] + dir[1] * r * sc[1], c[2] + dir[2] * r * sc[2]];
      const n = vnorm([dir[0] / sc[0], dir[1] / sc[1], dir[2] / sc[2]]);
      let col = colorFn ? colorFn(dir, iv / segsV) : color;
      let pp = prm;
      if (e1 !== undefined && e2 !== undefined) pp = [lerp(e2, e1, iv / segsV), prm[1], prm[2], prm[3]];
      row.push(mb.addRaw(pos, n, col, pp));
    }
    grid.push(row);
  }
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      mb.quad(grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]);
    }
  }
}

function addBlob(mb, c, r, color, prm, seed, opts = {}) {
  const segsU = opts.segsU || 14, segsV = opts.segsV || 10;
  const sc = opts.scale || [1, 0.82, 1];
  const rough = opts.rough === undefined ? 0.34 : opts.rough;
  const freq = opts.freq || 1.5;
  const colorFn = opts.colorFn || null;
  const nj = opts.normalJitter === undefined ? 0.32 : opts.normalJitter;
  const sd = seed || 1;
  const grid = [];
  for (let iv = 0; iv <= segsV; iv++) {
    const lat = -PI / 2 + (iv / segsV) * PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    const row = [];
    for (let iu = 0; iu <= segsU; iu++) {
      const lon = (iu / segsU) * TAU;
      const dir = [cl * Math.cos(lon), sl, cl * Math.sin(lon)];
      const n1 = fbm3(dir[0] * freq + sd * 3.17, dir[1] * freq + sd * 1.71, dir[2] * freq + sd * 2.43, 3);
      const ridge = 1 - Math.abs(n1 * 2 - 1);
      const rr = r * (1 + (n1 - 0.5) * 2 * rough + (ridge - 0.5) * rough * 0.7);
      const pos = [c[0] + dir[0] * rr * sc[0], c[1] + dir[1] * rr * sc[1], c[2] + dir[2] * rr * sc[2]];
      const jitter = vhash(dir, sd);
      const n = vnorm([dir[0] + jitter[0] * nj, dir[1] + jitter[1] * nj, dir[2] + jitter[2] * nj]);
      const col = colorFn ? colorFn(dir, n1, rr / r, iv / segsV) : color;
      row.push(mb.addRaw(pos, n, col, prm));
    }
    grid.push(row);
  }
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      mb.quad(grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]);
    }
  }
}

function addTube(mb, pts, radii, segs, colorA, prmA, opts = {}) {
  const colorB = opts.colorB || colorA;
  const prmB = opts.pB || prmA;
  const n = pts.length;
  if (n < 2) return;
  let prevU = null;
  const rings = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const t = vnorm(vsub(b, a));
    let u;
    if (!prevU) {
      const ref = Math.abs(t[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
      u = vnorm(vcross(t, ref));
    } else {
      u = vnorm(vsub(prevU, vscale(t, vdot(prevU, t))));
    }
    prevU = u;
    const v = vcross(t, u);
    const tt = n === 1 ? 0 : i / (n - 1);
    const col = opts.colors ? opts.colors[i] : cmix(colorA, colorB, tt);
    const prm = [lerp(prmA[0], prmB[0], tt), lerp(prmA[1], prmB[1], tt), lerp(prmA[2], prmB[2], tt), lerp(prmA[3], prmB[3], tt)];
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const ang = (j / segs) * TAU, c = Math.cos(ang), s = Math.sin(ang);
      const rd = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      ring.push({ i: mb.addRaw(vmad(pts[i], rd, radii[i]), rd, col, prm) });
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < segs; j++) {
      mb.quad(rings[i][j].i, rings[i][j + 1].i, rings[i + 1][j + 1].i, rings[i + 1][j].i);
    }
  }
}

function addDisc(mb, center, radius, segs, color, prm) {
  const c = mb.addRaw(center, [0, 1, 0], color, prm);
  const ring = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    ring.push(mb.addRaw([center[0] + Math.cos(a) * radius, center[1], center[2] + Math.sin(a) * radius], [0, 1, 0], color, prm));
  }
  for (let i = 0; i < segs; i++) mb.tri(c, ring[i + 1], ring[i]);
}

function addDiamond(mb, center, rx, ry, rz, color, prm) {
  const top = mb.addRaw([center[0], center[1] + ry, center[2]], [0, 1, 0], color, prm);
  const bot = mb.addRaw([center[0], center[1] - ry, center[2]], [0, -1, 0], color, prm);
  const mids = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    mids.push(mb.addRaw([center[0] + Math.cos(a) * rx, center[1], center[2] + Math.sin(a) * rz],
      [Math.cos(a), 0, Math.sin(a)], color, prm));
  }
  for (let i = 0; i < 6; i++) {
    const a = mids[i], b = mids[(i + 1) % 6];
    mb.tri(top, a, b);
    mb.tri(bot, b, a);
  }
}
