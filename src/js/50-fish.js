// ---------------------------------------------------------------------------
// Fish: instanced silver school driven by boids, plus a few larger reef fish
// ---------------------------------------------------------------------------
const FISH_VERT = [];
const FISH_DATA = []; // per-instance 16 floats

function buildFishMesh(gl) {
  const mb = new MeshBuilder();
  const top = [0.24, 0.38, 0.52], side = [0.88, 0.94, 0.97], belly = [1.0, 1.0, 0.98];
  const body = [
    [0.40, 0.012], [0.35, 0.07], [0.27, 0.12], [0.16, 0.15], [0.02, 0.155],
    [-0.12, 0.13], [-0.24, 0.09], [-0.35, 0.05], [-0.44, 0.028],
  ];
  const segs = 8;
  const prm = P(0.0, 0.0, 0.5, 0.0);
  const rings = [];
  for (const [x, r] of body) {
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU;
      const cy = Math.cos(a), sz = Math.sin(a);
      const y = cy * r, z = sz * r * 0.48;
      let col = cmix(belly, side, smoothstep(-0.75, -0.05, cy));
      col = cmix(col, top, smoothstep(0.1, 0.85, cy));
      // lateral sheen stripe
      col = cmix(col, [1.0, 1.0, 1.0], Math.exp(-Math.pow((cy + 0.1) * 3.2, 2)) * 0.45);
      const n = vnorm([x > 0.2 ? 0.25 : 0, cy, sz * 0.7]);
      ring.push(mb.addRaw([x, y, z], n, col, prm));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segs; j++) mb.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]);
  }
  // tail fin (vertical crescent)
  const finCol = [0.26, 0.34, 0.42], finCol2 = [0.4, 0.47, 0.52];
  const tTop = mb.addRaw([-0.36, 0.06, 0], [0, 0, 1], finCol, prm);
  const tBot = mb.addRaw([-0.36, -0.06, 0], [0, 0, 1], finCol, prm);
  const tUp = mb.addRaw([-0.64, 0.21, 0], [0, 0, 1], finCol, prm);
  const tLo = mb.addRaw([-0.64, -0.21, 0], [0, 0, 1], finCol2, prm);
  const tMid = mb.addRaw([-0.53, 0.0, 0], [0, 0, 1], finCol, prm);
  mb.tri(tTop, tUp, tMid); mb.tri(tBot, tMid, tLo);
  // dorsal fin
  const d0 = mb.addRaw([0.14, 0.14, 0], [0, 0.3, 1], finCol, prm);
  const d1 = mb.addRaw([-0.16, 0.115, 0], [0, 0.3, 1], finCol, prm);
  const d2 = mb.addRaw([-0.11, 0.3, 0], [0, 0.3, 1], finCol, prm);
  mb.tri(d0, d2, d1);
  // pectoral fins
  for (const s of [-1, 1]) {
    const p0 = mb.addRaw([0.16, -0.03, s * 0.055], [0, 0, 1], finCol2, prm);
    const p1 = mb.addRaw([0.0, -0.04, s * 0.06], [0, 0, 1], finCol2, prm);
    const p2 = mb.addRaw([-0.04, -0.10, s * 0.17], [0, 0.5, 0.4], finCol2, prm);
    mb.tri(p0, p1, p2);
  }
  // eyes
  for (const s of [-1, 1]) {
    addSphere(mb, [0.29, 0.035, s * 0.043], 0.024, [0.02, 0.02, 0.025], prm, { segsU: 6, segsV: 4 });
  }
  return mb.build(gl);
}

const school = {
  count: 290,
  px: null, py: null, pz: null, vx: null, vy: null, vz: null, phase: null, scale: null,
  tint: null, centroid: [0, 0, 0],
  fwd: null, up: null,
};
const reefFish = [];
const FISH_MESH = { mesh: null, instBuf: null, gl: null, stride: 64 };

function initFish(gl) {
  const n = school.count;
  Object.assign(school, {
    px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
    vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n),
    phase: new Float32Array(n), scale: new Float32Array(n),
    tint: new Float32Array(n * 3),
  });
  const rng = mulberry32(777);
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, rr = Math.pow(rng(), 0.55) * 6.5;
    school.px[i] = -8 + Math.cos(a) * rr * 1.45;
    school.py[i] = 6.9 + (rng() - 0.5) * 3.0 + Math.sin(a) * 0.5;
    school.pz[i] = 3.6 + Math.sin(a) * rr * 0.95;
    school.vx[i] = (rng() - 0.5) * 1.5 + 1.2;
    school.vy[i] = (rng() - 0.5) * 0.3;
    school.vz[i] = (rng() - 0.5) * 1.5 - 1.6;
    school.phase[i] = rng() * TAU;
    school.scale[i] = rng() < 0.13 ? 1.2 + rng() * 0.32 : 0.72 + rng() * 0.5;
    const pick = rng();
    const warm = pick < 0.11;
    const t = warm ? [1.0, 0.85 + rng() * 0.08, 0.64] : (pick < 0.27 ? [0.74 + rng() * 0.1, 0.86 + rng() * 0.08, 0.98] : [0.93 + rng() * 0.08, 0.97 + rng() * 0.05, 1.0]);
    school.tint[i * 3] = t[0]; school.tint[i * 3 + 1] = t[1]; school.tint[i * 3 + 2] = t[2];
  }
  reefFish.length = 0;
  const anchors = [
    [-34, 5.6, 12, 4.2, [1.0, 0.66, 0.34], 1.5], [-43, 5.2, 2, 3.6, [1.0, 0.78, 0.42], 1.35],
    [-30, 6.6, 2, 3.2, [0.95, 0.52, 0.35], 1.25], [11.5, 3.4, -4.5, 2.8, [1.0, 0.62, 0.3], 1.4],
    [16.5, 4.2, -9.5, 2.6, [0.95, 0.55, 0.38], 1.3], [-51, 5.0, 10, 3.4, [1.0, 0.72, 0.4], 1.45],
    [-25, 5.6, 16, 3.0, [1.0, 0.6, 0.32], 1.2], [8.5, 4.0, -17.5, 3.2, [0.96, 0.7, 0.45], 1.3],
    [-10, 4.8, 6, 3.5, [1.0, 0.7, 0.38], 1.25], [-47, 6.0, 22, 3.0, [0.98, 0.58, 0.32], 1.35],
    [-38, 7.4, -2, 3.0, [1.0, 0.75, 0.45], 1.3], [-20, 4.5, 8, 2.6, [1.0, 0.64, 0.36], 1.2],
  ];
  anchors.forEach((a, i) => {
    reefFish.push({ anchor: a, phase: rng() * TAU, speed: 0.35 + rng() * 0.3, size: a[5], tint: a[4], seed: i * 2.3 });
  });

  FISH_MESH.mesh = buildFishMesh(gl);
  FISH_MESH.gl = gl;
  const total = n + reefFish.length;
  FISH_MESH.instBuf = gl.createBuffer();
  gl.bindVertexArray(FISH_MESH.mesh.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, FISH_MESH.instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, total * FISH_MESH.stride, gl.DYNAMIC_DRAW);
  const stride = FISH_MESH.stride;
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 12); gl.vertexAttribDivisor(5, 1);
  gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, stride, 28); gl.vertexAttribDivisor(6, 1);
  gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 3, gl.FLOAT, false, stride, 40); gl.vertexAttribDivisor(7, 1);
  gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 3, gl.FLOAT, false, stride, 52); gl.vertexAttribDivisor(8, 1);
  gl.bindVertexArray(null);
  FISH_DATA.length = 0;
  for (let i = 0; i < total * 16; i++) FISH_DATA.push(0);
}

function fishGoal(t, out) {
  out[0] = -8 + 16 * Math.sin(t * 0.075);
  out[1] = 6.5 + 1.9 * Math.sin(t * 0.11 + 0.7);
  out[2] = -1.5 + 8.5 * Math.cos(t * 0.06);
}

const _goal = [0, 0, 0];
function updateSchool(dt, time, sharkPos, playerPos) {
  const n = school.count;
  const { px, py, pz, vx, vy, vz, phase } = school;
  fishGoal(time, _goal);
  const gx = _goal[0], gy = _goal[1], gz = _goal[2];
  const R2 = 2.7 * 2.7;
  const cruise = 3.6;
  const sx = sharkPos[0], sy = sharkPos[1], sz = sharkPos[2];
  const ppx = playerPos[0], ppy = playerPos[1], ppz = playerPos[2];
  for (let i = 0; i < n; i++) {
    const x = px[i], y = py[i], z = pz[i];
    let ax = 0, ay = 0, az = 0;
    let sepX = 0, sepY = 0, sepZ = 0, aliX = 0, aliY = 0, aliZ = 0, cohX = 0, cohY = 0, cohZ = 0, cnt = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = x - px[j], dz = z - pz[j];
      const dy = y - py[j];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R2) {
        const d = Math.sqrt(d2) + 0.001;
        const w = 1 / (d * d + 0.15);
        sepX += dx * w; sepY += dy * w * 1.4; sepZ += dz * w;
        aliX += vx[j]; aliY += vy[j]; aliZ += vz[j];
        cohX += px[j]; cohY += py[j]; cohZ += pz[j];
        cnt++;
      }
    }
    ax += sepX * 2.5; ay += sepY * 3.0; az += sepZ * 2.5;
    const breaker = i % 11 === 0 ? 0.32 : 1.0;
    if (cnt > 0) {
      ax += (aliX / cnt - vx[i]) * 1.15 * breaker;
      ay += (aliY / cnt - vy[i]) * 1.15 * breaker;
      az += (aliZ / cnt - vz[i]) * 1.15 * breaker;
      ax += (cohX / cnt - x) * 0.42 * breaker;
      ay += (cohY / cnt - y) * 0.42 * breaker;
      az += (cohZ / cnt - z) * 0.42 * breaker;
    }
    // goal attraction: the school constantly drifts along its roaming loop
    const tgx = gx - x, tgy = gy - y, tgz = gz - z;
    const tg = Math.hypot(tgx, tgy, tgz) + 0.001;
    ax += (tgx / tg * cruise - vx[i]) * 0.62 + tgx / tg * 0.9;
    ay += (tgy / tg * cruise - vy[i]) * 0.62 + tgy / tg * 0.9;
    az += (tgz / tg * cruise - vz[i]) * 0.62 + tgz / tg * 0.9;

    // wander
    const ph = phase[i];
    ax += Math.sin(time * 0.9 + ph * 3.1) * 0.55;
    ay += Math.sin(time * 1.1 + ph * 1.7) * 0.35;
    az += Math.cos(time * 0.8 + ph * 2.3) * 0.55;

    // shark: scatter
    {
      const dx = x - sx, dy = y - sy, dz = z - sz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 9.5) {
        const f = (1 - d / 9.5);
        ax += dx / (d + 0.1) * f * 16; ay += dy / (d + 0.1) * f * 10 + f * 2.0; az += dz / (d + 0.1) * f * 16;
      }
    }
    // diver: gentle avoidance
    {
      const dx = x - ppx, dy = y - ppy, dz = z - ppz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 4.2) {
        const f = 1 - d / 4.2;
        ax += dx / (d + 0.1) * f * 13; ay += dy / (d + 0.1) * f * 5; az += dz / (d + 0.1) * f * 13;
      }
    }
    // seabed / surface
    const floor = heightAt(x, z) + 1.7;
    if (y < floor) { ay += (floor - y) * 6 + 2; }
    if (y > 14.5) ay -= (y - 14.5) * 4;
    // ship hull colliders (predator-distance repulsion)
    for (let c = 0; c < SHIP.colliders.length; c++) {
      const col = SHIP.colliders[c];
      const dx = x - col.c[0], dy = y - col.c[1], dz = z - col.c[2];
      const d = Math.hypot(dx, dy, dz);
      const lim = col.r + 2.3;
      if (d < lim) {
        const f = (1 - d / lim) * 17;
        ax += dx / (d + 0.1) * f; ay += dy / (d + 0.1) * f * 0.6; az += dz / (d + 0.1) * f;
      }
    }
    // stay away from the cave massif
    if (x > 13 && z < -3) {
      const d = cavePathDist2D(x, z);
      if (d < 10) { ax -= (10 - d) * 0.9; az += (10 - d) * 0.45; }
    }
    // world bounds
    const rr = Math.hypot(x, z);
    if (rr > 62) { ax -= x / rr * (rr - 62) * 1.2; az -= z / rr * (rr - 62) * 1.2; }

    // clamp acceleration
    const am = Math.hypot(ax, ay, az);
    if (am > 11) { const s = 11 / am; ax *= s; ay *= s; az *= s; }

    let nvx = vx[i] + ax * dt, nvy = vy[i] + ay * dt, nvz = vz[i] + az * dt;
    let sp = Math.hypot(nvx, nvy, nvz);
    if (sp < 2.2) { const s = 2.2 / (sp + 1e-5); nvx *= s; nvy *= s; nvz *= s; }
    else if (sp > 6.0) { const s = 6.0 / sp; nvx *= s; nvy *= s; nvz *= s; }
    vx[i] = nvx; vy[i] = nvy; vz[i] = nvz;
    px[i] = x + nvx * dt; py[i] = y + nvy * dt; pz[i] = z + nvz * dt;
  }
  // centroid
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += px[i]; cy += py[i]; cz += pz[i]; }
  school.centroid[0] = cx / n; school.centroid[1] = cy / n; school.centroid[2] = cz / n;
}

function updateFishInstances(time) {
  const n = school.count;
  const data = FISH_DATA;
  const { px, py, pz, vx, vy, vz, phase, scale, tint } = school;
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    const sp = Math.hypot(vx[i], vy[i], vz[i]) + 1e-5;
    const ph = phase[i];
    // per-fish heading wobble so the school never looks like aligned stamps
    const headOff = 0.3 * Math.sin(ph * 1.7 + time * 0.55 + i * 0.6) + (i % 7 === 0 ? 0.28 * Math.sin(time * 0.8 + ph) : 0.0);
    const ca = Math.cos(headOff), sa = Math.sin(headOff);
    const fwx = (vx[i] / sp) * ca - (vz[i] / sp) * sa;
    const fwz = (vx[i] / sp) * sa + (vz[i] / sp) * ca;
    const fwy = vy[i] / sp * 0.8 + 0.06 * Math.sin(time * 0.9 + ph * 2.3);
    // bank the fish around its forward axis
    const bank = 0.42 * Math.sin(ph * 2.3 + time * 1.15 + i);
    const rx = -fwz, rz = fwx;
    const rl = Math.hypot(rx, rz) + 1e-5;
    const ux = (rx / rl) * bank, uz = (rz / rl) * bank;
    const ul = Math.hypot(ux, 1.0, uz);
    data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i];
    data[o + 3] = scale[i]; data[o + 4] = ph; data[o + 5] = 0.075 + 0.065 * Math.abs(Math.sin(ph * 1.9));
    data[o + 6] = 0.03 * Math.sin(time * 0.55 + ph * 2.0);
    data[o + 7] = tint[i * 3]; data[o + 8] = tint[i * 3 + 1]; data[o + 9] = tint[i * 3 + 2];
    data[o + 10] = fwx; data[o + 11] = fwy; data[o + 12] = fwz;
    data[o + 13] = ux / ul; data[o + 14] = 1.0 / ul; data[o + 15] = uz / ul;
  }
  for (let k = 0; k < reefFish.length; k++) {
    const f = reefFish[k];
    const a = f.anchor;
    const w = time * f.speed + f.phase;
    const x = a[0] + Math.sin(w) * a[3];
    const z = a[2] + Math.cos(w * 1.0) * a[3] * 0.9;
    const y = Math.max(heightAt(x, z) + 1.5, a[1] + Math.sin(w * 1.7 + f.seed) * 1.3);
    const dx = Math.cos(w) * a[3] * f.speed;
    const dz = -Math.sin(w) * a[3] * 0.9 * f.speed;
    const dy = Math.cos(w * 1.7 + f.seed) * 1.3 * f.speed * 1.7;
    const sp = Math.hypot(dx, dy, dz) + 1e-5;
    const o = (n + k) * 16;
    data[o] = x; data[o + 1] = y; data[o + 2] = z;
    data[o + 3] = f.size; data[o + 4] = f.phase + time * 1.3; data[o + 5] = 0.14;
    data[o + 6] = 0.05 * Math.sin(w * 2.0 + f.seed);
    data[o + 7] = f.tint[0]; data[o + 8] = f.tint[1]; data[o + 9] = f.tint[2];
    data[o + 10] = dx / sp; data[o + 11] = dy / sp; data[o + 12] = dz / sp;
    data[o + 13] = 0.0; data[o + 14] = 1.0; data[o + 15] = 0.0;
  }
  const gl = FISH_MESH.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER, FISH_MESH.instBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(data));
}

function drawFish(gl, prog, proj, view, time) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).f('uTime', time);
  gl.bindVertexArray(FISH_MESH.mesh.vao);
  gl.drawElementsInstanced(gl.TRIANGLES, FISH_MESH.mesh.count, gl.UNSIGNED_INT, 0, school.count + reefFish.length);
  gl.bindVertexArray(null);
}
