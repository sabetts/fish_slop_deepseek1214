// ---------------------------------------------------------------------------
// Atmosphere: water surface, god rays, marine snow, glow sprites and bubbles
// ---------------------------------------------------------------------------
const SUN_DIR = vnorm([-0.36, 0.84, 0.40]);
const SUN_COLOR = [0.95, 0.90, 0.80];
const AMB_TOP_OUT = [0.14, 0.29, 0.32];
const AMB_BOT_OUT = [0.035, 0.095, 0.125];
const FOG_OUT_DEEP = [0.082, 0.295, 0.35];
const FOG_OUT_HIGH = [0.105, 0.36, 0.41];
const FOG_CAVE = [0.006, 0.014, 0.028];
const AMB_TOP_CAVE = [0.036, 0.058, 0.09];
const AMB_BOT_CAVE = [0.012, 0.019, 0.03];

const ATMO = {
  quads: null,
  surface: null,
  rayCount: 0,
  snowCount: 650,
  glowCount: 0,
  bubbles: [],
  emitters: [],
  bubbleVAO: null, bubbleBuf: null,
  glowVAO: null, glowBuf: null,
  snowVAO: null,
  rayVAO: null,
};

function makeCornerQuadVAO(gl) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  makeBuffer(gl, new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return vao;
}

function buildSurface(gl) {
  const mb = new MeshBuilder();
  const N = 30, HALF = 118;
  const g = [];
  for (let iz = 0; iz <= N; iz++) {
    const row = [];
    for (let ix = 0; ix <= N; ix++) {
      const x = -HALF + (ix / N) * HALF * 2, z = -HALF + (iz / N) * HALF * 2;
      row.push(mb.addRaw([x, 0, z], [0, 1, 0], [1, 1, 1], P()));
    }
    g.push(row);
  }
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) mb.quad(g[iz][ix], g[iz + 1][ix], g[iz + 1][ix + 1], g[iz][ix + 1]);
  return mb.build(gl);
}

function initAtmosphere(gl) {
  ATMO.quads = makeCornerQuadVAO(gl);
  ATMO.surface = buildSurface(gl);

  // ---- Marine snow ---------------------------------------------------------
  {
    const rng = mulberry32(5150);
    const data = new Float32Array(ATMO.snowCount * 4);
    for (let i = 0; i < ATMO.snowCount; i++) {
      data[i * 4] = rng(); data[i * 4 + 1] = rng(); data[i * 4 + 2] = rng();
      data[i * 4 + 3] = 0.022 + Math.pow(rng(), 2.2) * 0.075;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const qb = makeBuffer(gl, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), gl.ARRAY_BUFFER, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const sb = makeBuffer(gl, data);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    ATMO.snowVAO = vao;
  }

  // ---- God rays ------------------------------------------------------------
  {
    const rng = mulberry32(2718);
    const rays = [];
    const addRay = (x, z, w, h, inten, tint) => rays.push({ base: [x, 20.6, z], w, h, phase: rng(), inten, tint });
    for (let i = 0; i < 9; i++) addRay(-40 + (rng() - 0.5) * 24, 8 + (rng() - 0.5) * 22, 2.4 + rng() * 3.2, 18 + rng() * 5, 0.55 + rng() * 0.5, [0.42, 0.82, 0.82]);
    for (let i = 0; i < 8; i++) addRay(-8 + rng() * 22, -6 + rng() * 26, 2.6 + rng() * 3.6, 17 + rng() * 6, 0.5 + rng() * 0.45, [0.66, 0.9, 0.86]);
    addRay(24, 2, 3.0, 18, 0.42, [0.55, 0.86, 0.84]);
    ATMO.rayCount = rays.length;
    const data = new Float32Array(rays.length * 10);
    rays.forEach((r, i) => {
      const o = i * 10;
      data[o] = r.base[0]; data[o + 1] = r.base[1]; data[o + 2] = r.base[2];
      data[o + 3] = r.w; data[o + 4] = r.h; data[o + 5] = r.phase; data[o + 6] = r.inten;
      data[o + 7] = r.tint[0]; data[o + 8] = r.tint[1]; data[o + 9] = r.tint[2];
    });
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    makeBuffer(gl, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const rb = makeBuffer(gl, data);
    const stride = 40;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 12); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 28); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    ATMO.rayVAO = vao;
  }

  // ---- Glows ---------------------------------------------------------------
  {
    const glows = [];
    for (const g of CAVE.glows) glows.push({ pos: g.pos, size: g.size, color: g.color, alpha: g.alpha, phase: g.phase });
    // ship lantern and portholes
    glows.push({ pos: SHIP.lanternWorld, size: 3.0, color: [1.0, 0.66, 0.32], alpha: 0.5, phase: 0.2 });
    for (let i = 0; i < SHIP.portholes.length; i++) {
      glows.push({ pos: SHIP.portholes[i], size: 1.05, color: [1.0, 0.68, 0.36], alpha: 0.26, phase: i * 1.3 });
    }
    // a few faint sparkles above the kelp canopy
    const rng = mulberry32(808);
    for (let i = 0; i < 16; i++) {
      const x = -38 + (rng() - 0.5) * 34, z = 8 + (rng() - 0.5) * 28;
      glows.push({ pos: [x, 10 + rng() * 7, z], size: 0.8 + rng() * 0.9, color: [0.62, 0.95, 0.55], alpha: 0.16, phase: rng() * TAU });
    }
    ATMO.glowCount = glows.length;
    const data = new Float32Array(glows.length * 12);
    glows.forEach((g, i) => {
      const o = i * 12;
      data[o] = g.pos[0]; data[o + 1] = g.pos[1]; data[o + 2] = g.pos[2];
      data[o + 3] = g.size; data[o + 4] = g.phase; data[o + 5] = 0; data[o + 6] = 0;
      data[o + 7] = g.color[0]; data[o + 8] = g.color[1]; data[o + 9] = g.color[2]; data[o + 10] = g.alpha; data[o + 11] = 0;
    });
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    makeBuffer(gl, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const gb = makeBuffer(gl, data);
    const stride = 48;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 12); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 28); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    ATMO.glowVAO = vao;
  }

  // ---- Bubbles -------------------------------------------------------------
  {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    makeBuffer(gl, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ATMO.bubbleBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ATMO.bubbleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, 220 * 48, gl.DYNAMIC_DRAW);
    const stride = 48;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 12); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 28); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    ATMO.bubbleVAO = vao;
  }

  // Emitters: vent pool, cave cracks, kelp and wreck
  ATMO.emitters = [];
  const pool = CAVE.pool;
  ATMO.emitters.push({ p: [pool[0], pool[1] + 0.15, pool[2]], rate: 15, spread: 1.3, rise: 0.95, size: [0.045, 0.13], acc: 0 });
  const rng = mulberry32(606);
  for (let i = 0; i < 4; i++) {
    ATMO.emitters.push({ p: [pool[0] + (rng() - 0.5) * 5, pool[1] + 0.1, pool[2] + (rng() - 0.5) * 4], rate: 3.5, spread: 0.5, rise: 0.8, size: [0.035, 0.09], acc: 0 });
  }
  for (const [x, z, rate] of [[-36.5, 10.5, 3.2], [-42, 5, 2.6], [-31, 15, 2.4], [6.8, -5.2, 2.8], [-12, 9, 1.8], [24, -7, 2.0]]) {
    ATMO.emitters.push({ p: [x, heightAt(x, z) + 0.15, z], rate, spread: 0.35, rise: 1.05, size: [0.035, 0.095], acc: 0 });
  }
}

function emitBubble(pos, vel, size, life, color) {
  if (ATMO.bubbles.length >= 220) ATMO.bubbles.splice(0, 8);
  ATMO.bubbles.push({
    x: pos[0], y: pos[1], z: pos[2], vx: vel[0], vy: vel[1], vz: vel[2],
    size, phase: Math.random() * TAU, life, maxLife: life, color: color || [0.72, 0.92, 1.0],
  });
}

function updateBubbles(dt, time) {
  for (const em of ATMO.emitters) {
    em.acc += em.rate * dt;
    while (em.acc >= 1) {
      em.acc -= 1;
      emitBubble(
        [em.p[0] + (Math.random() - 0.5) * em.spread, em.p[1] + Math.random() * 0.2, em.p[2] + (Math.random() - 0.5) * em.spread],
        [(Math.random() - 0.5) * 0.15, em.rise * (0.65 + Math.random() * 0.6), (Math.random() - 0.5) * 0.15],
        0.04 + Math.random() * 0.09, 3.5 + Math.random() * 4,
      );
    }
  }
  const b = ATMO.bubbles;
  for (let i = b.length - 1; i >= 0; i--) {
    const p = b[i];
    p.life -= dt;
    if (p.life <= 0 || p.y > SURFACE_Y - 0.5) { b.splice(i, 1); continue; }
    p.vx = damp(p.vx, Math.sin(time * 2.4 + p.phase) * 0.16, 1.2, dt);
    p.vz = damp(p.vz, Math.cos(time * 2.0 + p.phase * 1.3) * 0.16, 1.2, dt);
    p.vy = damp(p.vy, 1.1 + (p.size * 4.0), 1.5, dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
}

function drawBubbles(gl, prog, proj, view, time) {
  const b = ATMO.bubbles;
  if (!b.length) return;
  const data = new Float32Array(b.length * 12);
  for (let i = 0; i < b.length; i++) {
    const p = b[i], o = i * 12;
    const fade = Math.min(1, p.maxLife - p.life > 0.25 ? 1 : (p.maxLife - p.life) / 0.25) * Math.min(1, p.life / 0.4);
    data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z;
    data[o + 3] = p.size * (0.85 + 0.15 * Math.sin(time * 7 + p.phase)); data[o + 4] = p.phase; data[o + 5] = 0; data[o + 6] = 0;
    data[o + 7] = p.color[0]; data[o + 8] = p.color[1]; data[o + 9] = p.color[2]; data[o + 10] = 0.85 * fade; data[o + 11] = 0;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, ATMO.bubbleBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).f('uTime', time);
  gl.bindVertexArray(ATMO.bubbleVAO);
  gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, b.length);
  gl.bindVertexArray(null);
}

function drawGlows(gl, prog, proj, view, time, fogDensity, fade) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).f('uTime', time).f('uFogDensity', fogDensity).f('uGlowFade', fade);
  gl.bindVertexArray(ATMO.glowVAO);
  gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, ATMO.glowCount);
  gl.bindVertexArray(null);
}

function drawSnow(gl, prog, proj, view, camPos, time, fogDensity, alpha) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).v3('uCamPos', camPos).f('uTime', time).f('uFogDensity', fogDensity).f('uSnowAlpha', alpha);
  gl.bindVertexArray(ATMO.snowVAO);
  gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, ATMO.snowCount);
  gl.bindVertexArray(null);
}

function drawGodRays(gl, prog, proj, view, camPos, time, fogDensity, sunFade) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).v3('uCamPos', camPos).v3('uSunDir', SUN_DIR).f('uTime', time).f('uFogDensity', fogDensity).f('uSunFade', sunFade);
  gl.bindVertexArray(ATMO.rayVAO);
  gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, ATMO.rayCount);
  gl.bindVertexArray(null);
}
