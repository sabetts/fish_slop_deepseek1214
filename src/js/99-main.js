// ---------------------------------------------------------------------------
// Boot, simulation loop, rendering and debug hooks
// ---------------------------------------------------------------------------
const APP = {
  gl: null, canvas: null,
  worldMeshes: [],
  lights: [],
  env: null,
  lastT: 0,
  frameCount: 0,
  startedAt: 0,
  perfAccum: 0, perfFrames: 0, perfSkip: 0,
  fps: 0, fpsAccum: 0, fpsFrames: 0,
  glError: null,
  lightPos: new Float32Array(48),
  lightCol: new Float32Array(48),
  startupOk: false,
  quality: 1.0,
};

function showError(msg) {
  const el = document.getElementById('error');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('is-hidden');
}

function setupControls() {
  const startBtn = document.getElementById('btn-start');
  if (startBtn) startBtn.addEventListener('click', () => startDive(false));
  const resetBtn = document.getElementById('btn-reset');
  if (resetBtn) resetBtn.addEventListener('click', () => { resetPlayer(); HUD.lockHintDismissed = false; });
  const audioBtn = document.getElementById('btn-audio');
  if (audioBtn) audioBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleAudio(); });
  window.addEventListener('keydown', (e) => {
    if (!DIVE.started && (e.code === 'Enter' || e.code === 'Space')) {
      if (document.activeElement !== startBtn) { e.preventDefault(); startDive(false); }
    }
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === APP.canvas) DIVE.lockHintDismissed = true;
  });
  window.addEventListener('resize', () => { if (APP.gl) applySize(); });
}

function startDive(debug) {
  if (DIVE.started) return;
  resetPlayer();
  DIVE.started = true;
  DIVE.time = 0;
  APP.startedAt = DIVE.time;
  DIVE.hintAlpha = 1;
  DIVE.lockHintDismissed = false;
  player.hintLife = 0;
  if (debug) return;
  const title = document.getElementById('title');
  if (title) title.classList.add('is-leaving');
  if (HUD.els.hud) HUD.els.hud.classList.remove('is-hidden');
  startAudio();
  try {
    if (!DIVE.isTouch && APP.canvas.requestPointerLock) {
      const pr = APP.canvas.requestPointerLock();
      if (pr && pr.catch) pr.catch(() => {});
    }
  } catch (err) { /* drag-to-look fallback */ }
}

function applySize() {
  const gl = APP.gl, canvas = APP.canvas;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const cw = Math.max(1, window.innerWidth), ch = Math.max(1, window.innerHeight);
  const scale = POST.renderScale;
  const w = Math.max(64, Math.floor(cw * dpr * scale));
  const h = Math.max(64, Math.floor(ch * dpr * scale));
  if (canvas.width !== w || canvas.height !== h || !POST.res) {
    canvas.width = w; canvas.height = h;
    resizePost(gl, w, h);
  }
}

function computeEnv() {
  const cam = player.eye;
  const dark = caveDarkness(cam);
  const depthK = smoothstep(0.1, 0.68, clamp((SURFACE_Y - cam[1]) / SURFACE_Y, 0, 1));
  const fogOut = vlerp(FOG_OUT_HIGH, FOG_OUT_DEEP, depthK);
  const env = {
    dark,
    fog: vlerp(fogOut, FOG_CAVE, dark),
    skyColor: vlerp(vscale(fogOut, 1.38), FOG_CAVE, dark),
    fogDensity: lerp(0.0172, 0.055, dark),
    ambTop: vlerp(AMB_TOP_OUT, AMB_TOP_CAVE, dark),
    ambBot: vlerp(AMB_BOT_OUT, AMB_BOT_CAVE, dark),
    sunFade: 1 - dark,
    bloom: lerp(0.42, 0.44, dark),
    exposure: lerp(1.0, 0.98, dark),
    snowAlpha: lerp(1.0, 0.38, dark),
    lampPower: lerp(1.2, 1.25, dark),
  };
  if (APP.envOverride) Object.assign(env, APP.envOverride);
  return env;
}

function updateLightUniforms(time) {
  const list = APP.lights;
  for (let i = 0; i < 12; i++) {
    const o = i * 4;
    if (i < list.length) {
      const l = list[i];
      const pulse = 0.84 + 0.16 * Math.sin(time * 1.6 + l.phase * 2.1 + i * 0.7);
      APP.lightPos[o] = l.pos[0]; APP.lightPos[o + 1] = l.pos[1]; APP.lightPos[o + 2] = l.pos[2]; APP.lightPos[o + 3] = l.r;
      APP.lightCol[o] = l.color[0]; APP.lightCol[o + 1] = l.color[1]; APP.lightCol[o + 2] = l.color[2]; APP.lightCol[o + 3] = l.intensity * pulse;
    } else {
      APP.lightPos[o] = 0; APP.lightPos[o + 1] = 0; APP.lightPos[o + 2] = 0; APP.lightPos[o + 3] = 0;
      APP.lightCol[o] = 0; APP.lightCol[o + 1] = 0; APP.lightCol[o + 2] = 0; APP.lightCol[o + 3] = 0;
    }
  }
}

function setLightingUniforms(prog, proj, view, time, env) {
  const cam = player.eye;
  prog.m4('uProj', proj).m4('uView', view).f('uTime', time);
  prog.v3('uCamPos', cam).v3('uCamFwd', player.forward);
  prog.v3('uSunDir', SUN_DIR).v3('uSunColor', SUN_COLOR);
  prog.v3('uAmbTop', env.ambTop).v3('uAmbBot', env.ambBot);
  prog.v3('uFogColor', env.fog).f('uFogDensity', env.fogDensity).f('uSunFade', env.sunFade);
  prog.v3('uLampColor', [1.0, 0.92, 0.78]).f('uLampRange', 40).f('uLampPower', env.lampPower);
  prog.v4('uLightPos', APP.lightPos).v4('uLightCol', APP.lightCol);
}

function updateSim(dt, time) {
  // Player
  let boosting = false;
  if (DIVE.started) {
    if (input.resetRequested) { input.resetRequested = false; resetPlayer(); }
    boosting = updatePlayer(dt, time);
    if (boosting && !player.wasBoosting) audioBoost();
    if (player.movedDist > 1.6) DIVE.lockHintDismissed = true;
  } else {
    // idle breathing camera for the title screen (portrait phones tilt down to keep the shark clear of the wordmark)
    computeBasis();
    const portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.82;
    player.eye = [player.pos[0], player.pos[1] + Math.sin(time * 0.6) * 0.12, player.pos[2]];
    player.yaw = SPAWN.yaw + Math.sin(time * 0.17) * 0.025;
    player.pitch = SPAWN.pitch + (portrait ? -0.335 : 0) + Math.sin(time * 0.23 + 1) * 0.012;
  }
  player.wasBoosting = boosting;

  updateShark(dt);
  updateSchool(dt, time, SHARK.pos, player.pos);
  updateFishInstances(time);
  updateBubbles(dt, time);
  updateAudio(dt);

  computeBasis();
  const dark = caveDarkness(player.eye);
  if (Math.abs(dark - (APP.lastCaveAudio || 0)) > 0.06) {
    APP.lastCaveAudio = dark;
    setAudioCave(dark);
  }
  // Periodic ambient bubble texture is driven by updateAudio; player bubbles by updatePlayer.
}

function render(dt) {
  const gl = APP.gl, p = POST.progs;
  applySize();
  const canvas = APP.canvas;
  const aspect = canvas.width / canvas.height;
  const cam = player.eye;
  computeBasis();
  const fovY = DIVE.debugFov || (aspect < 1.0 ? Math.min(1.72, 2 * Math.atan(Math.tan(48 * PI / 180) / Math.max(aspect, 0.42))) : 68 * PI / 180);
  const proj = m4perspective(fovY, aspect, 0.12, 230);
  const view = viewMatrix();
  projMatrixCached = proj; viewMatrixCached = view;
  const time = DIVE.time;
  const env = computeEnv();
  APP.env = env;
  updateLightUniforms(time);

  beginScene(gl, env.skyColor || env.fog);

  // --- Opaque world ---
  setLightingUniforms(p.world.use(), proj, view, time, env);
  for (const wm of APP.worldMeshes) {
    p.world.f('uCaveZone', wm.zone);
    gl.bindVertexArray(wm.mesh.vao);
    gl.drawElements(gl.TRIANGLES, wm.mesh.count, gl.UNSIGNED_INT, 0);
  }
  gl.bindVertexArray(null);

  // --- Fish ---
  setLightingUniforms(p.fish.use(), proj, view, time, env);
  p.fish.f('uCaveZone', 1);
  drawFish(gl, p.fish, proj, view, time);

  // --- Kelp ---
  setLightingUniforms(p.kelp.use(), proj, view, time, env);
  p.kelp.f('uCaveZone', 1);
  drawKelp(gl, p.kelp, proj, view, time);

  // --- Shark ---
  setLightingUniforms(p.shark.use(), proj, view, time, env);
  p.shark.f('uCaveZone', 1);
  drawShark(gl, p.shark, proj, view, time);

  // --- Water surface seen from below ---
  {
    const s = p.surface.use();
    s.m4('uProj', proj).m4('uView', view).f('uTime', time).v3('uCamPos', cam).v3('uSunDir', SUN_DIR)
      .v3('uFogColor', env.fog).f('uFogDensity', env.fogDensity).f('uSunFade', env.sunFade);
    gl.bindVertexArray(ATMO.surface.vao);
    gl.drawElements(gl.TRIANGLES, ATMO.surface.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  // --- Additive atmosphere ---
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.depthMask(false);
  drawGodRays(gl, p.ray, proj, view, cam, time, env.fogDensity, env.sunFade);
  drawSnow(gl, p.snow, proj, view, cam, time, env.fogDensity, env.snowAlpha);
  drawGlows(gl, p.glow, proj, view, time, env.fogDensity, 1.0);
  drawBubbles(gl, p.bubble, proj, view, time);
  gl.depthMask(true);
  gl.disable(gl.BLEND);

  resolveScene(gl);
  runPost(gl, time, { bloom: env.bloom, cave: env.dark, exposure: env.exposure });

  if (DIVE.started && HUD.els.hud) updateHud(dt, time, env.dark);

  APP.frameCount++;
}

function trackPerf(rawDt) {
  if (!DIVE.started || DIVE.debug || DIVE.frozen) return;
  APP.fpsAccum += rawDt; APP.fpsFrames++;
  if (APP.fpsAccum > 0.75) { APP.fps = APP.fpsFrames / APP.fpsAccum; APP.fpsAccum = 0; APP.fpsFrames = 0; }
  if (DIVE.time < APP.startedAt + 2.5) return;
  APP.perfAccum += rawDt; APP.perfFrames++;
  if (APP.perfFrames >= 75) {
    const avg = APP.perfAccum / APP.perfFrames;
    APP.perfAccum = 0; APP.perfFrames = 0;
    if (avg > 0.032 && POST.renderScale > 0.62) {
      POST.renderScale = Math.max(0.62, POST.renderScale - 0.12);
      applySize();
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - APP.lastT) / 1000 || 0.016));
  APP.lastT = now;
  if (DIVE.frozen) return;
  DIVE.time += rawDt;
  updateSim(rawDt, DIVE.time);
  render(rawDt);
  trackPerf(rawDt);
}

// ---------------------------------------------------------------------------
// Debug / capture API (used by tools/shoot.mjs and automated checks)
// ---------------------------------------------------------------------------
function poseLookingAt(eye, target) {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
  return { eye: eye.slice(), yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

function debugHideBanner() {
  HUD.bannerTimer = 0;
  if (HUD.els.banner) { HUD.els.banner.classList.remove('show'); HUD.els.banner.style.display = 'none'; }
}

function debugSetView(name, opts = {}) {
  opts = opts || {};
  DIVE.debug = true; DIVE.frozen = true;
  if (!DIVE.started) {
    DIVE.started = true;
    DIVE.time = 0;
    const title = document.getElementById('title');
    if (title) { title.classList.add('is-leaving'); title.style.display = 'none'; }
    if (HUD.els.hud) { HUD.els.hud.style.transition = 'none'; HUD.els.hud.classList.remove('is-hidden'); }
  }
  resetPlayer();
  DIVE.hintAlpha = 0;
  let pose = poseLookingAt(SPAWN.pos, [player.pos[0] - Math.sin(SPAWN.yaw) * 10, SPAWN.pos[1] + Math.tan(SPAWN.pitch) * 10, SPAWN.pos[2] - Math.cos(SPAWN.yaw) * 10]);
  computeBasis();
  const sh = SHARK;
  const prevSharkS = sh.s;
  if (name === 'spawn' || name === 'title') {
    pose = { eye: SPAWN.pos.slice(), yaw: SPAWN.yaw, pitch: SPAWN.pitch };
  } else if (name === 'wreck') {
    pose = poseLookingAt([-32.0, 12.5, -30.0], [-4.0, 7.2, -11.5]);
    DIVE.debugFov = 74 * PI / 180;
  } else if (name === 'wreckclose') {
    pose = poseLookingAt([7.2, 4.0, -1.5], [-1.0, 4.6, -11.0]);
  } else if (name === 'fish') {
    const c = school.centroid;
    let dx = c[0] - 0, dz = c[2] + 10;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    let ox = dx * 0.35 + 0.1, oz = 1.0;
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const eye = [c[0] + ox * 13.5, Math.max(heightAt(c[0], c[2]) + 2.8, c[1] + 2.8), c[2] + oz * 13.5];
    pose = poseLookingAt(eye, [c[0], c[1] + 0.25, c[2]]);
  } else if (name === 'shark') {
    // Park the shark on the kelp stretch for a portrait
    let best = 1e9, bestI = 0;
    for (let i = 0; i < sh.path.pos.length; i++) {
      const q = sh.path.pos[i];
      const d = Math.hypot(q[0] - 3.2, q[1] - 6.2, q[2] - 13.4);
      if (d < best) { best = d; bestI = i; }
    }
    sh.s = sh.path.cum[bestI];
    updateSharkTransform(0, 0);
    const f = sh.fwd, right = vnorm(vcross(f, [0, 1, 0]));
    const eye = [sh.pos[0] - right[0] * 4.2 + f[0] * 1.5, sh.pos[1] + 1.18, sh.pos[2] - right[2] * 4.2 + f[2] * 1.5];
    const target = [sh.pos[0] + f[0] * 0.2, sh.pos[1] + 0.08, sh.pos[2] + f[2] * 0.2];
    pose = poseLookingAt(eye, target);
  } else if (name === 'kelp') {
    pose = poseLookingAt([kelpLaneX(27.0), 6.9, 27.0], [kelpLaneX(10.5), 8.2, 10.5]);
  } else if (name === 'kelpwide') {
    pose = poseLookingAt([-22.0, 9.5, 24.0], [-39.0, 6.0, 7.0]);
  } else if (name === 'cavemouth') {
    pose = poseLookingAt([10.2, 7.2, 7.8], [21.3, 5.3, -11.9]);
  } else if (name === 'cave') {
    pose = poseLookingAt([33.0, 5.8, -31.9], [35.8, 4.5, -39.1]);
  } else if (name === 'cavepool') {
    const pool = CAVE.pool;
    pose = poseLookingAt([34.3, 5.2, -32.1], [35.45, 4.25, -39.2]);
  } else if (name === 'overview') {
    pose = poseLookingAt([-12.0, 15.5, 28.0], [0.0, 5.0, -9.0]);
  } else if (name === 'surface') {
    pose = poseLookingAt([kelpLaneX(25.3), 4.8, 25.3], [kelpLaneX(12.0), 18.0, 12.0]);
  }
  if (opts.eye) pose.eye = opts.eye.slice();
  if (opts.target) pose = poseLookingAt(pose.eye, opts.target);
  if (opts.yaw !== undefined) pose.yaw = opts.yaw;
  if (opts.pitch !== undefined) pose.pitch = opts.pitch;
  setPlayerPose(pose.eye, pose.yaw, pose.pitch);
  player.eye = pose.eye.slice();
  computeBasis();
  DIVE.hintAlpha = 0;
  const viewFov = { wreck: 74, cavemouth: 74, cave: 76, cavepool: 78, 'cave-discovery': 78 }[name] || 0;
  DIVE.debugFov = (opts.fov || viewFov) * PI / 180;
  if (opts.markFound) {
    for (const id of opts.markFound) {
      const poi = HUD.pois.find((p) => p.id === id);
      if (poi && !poi.found) {
        poi.found = true;
        poi.chip.classList.add('is-found');
        poi.marker.classList.add('is-found');
        poi.comp.classList.add('is-found');
      }
    }
  }
  // simulate a few fixed steps if requested so fish/shark settle
  const settle = opts.settle === undefined ? 0 : opts.settle;
  if (settle > 0) {
    const n = Math.max(1, Math.round(settle * 30));
    for (let i = 0; i < n; i++) { DIVE.time += settle / n; updateSim(settle / n, DIVE.time); }
  }
  render(0.016);
  if (!opts.banner) debugHideBanner();
  if (name === 'shark' && !opts.keepSharkPlace) {
    sh.s = prevSharkS;
    updateSharkTransform(0, 0);
  }
  return debugState();
}

function debugState() {
  return {
    time: DIVE.time,
    started: DIVE.started,
    frozen: DIVE.frozen,
    pos: player.pos.slice(),
    eye: player.eye.slice(),
    yaw: player.yaw, pitch: player.pitch,
    speed: Math.hypot(player.vel[0], player.vel[1], player.vel[2]),
    env: APP.env,
    pois: HUD.pois.map((p) => ({ id: p.id, found: p.found })),
    centroid: school.centroid.slice(),
    shark: { pos: SHARK.pos.slice(), fwd: SHARK.fwd.slice(), s: SHARK.s },
    worldTris: APP.worldMeshes.reduce((a, m) => a + ((m.mesh && m.mesh.tris) || 0), 0),
    worldMeshes: APP.worldMeshes.length,
    drawCalls: 9 + ATMO.rayCount * 0 + 1 + 1 + 1 + 1 + 1 + 1 + 4,
    lightCount: APP.lights.length,
    fishCount: school.count + reefFish.length,
    kelpCount: KELP.count,
    glowCount: ATMO.glowCount,
    bubbles: ATMO.bubbles.length,
    fps: APP.fps,
    frames: APP.frameCount,
    renderScale: POST.renderScale,
    res: POST.res ? { w: POST.res.w, h: POST.res.h, samples: POST.res.samples, useMSAA: POST.res.useMSAA } : null,
    zone: HUD.lastZone,
    bannerVisible: HUD.els.banner ? HUD.els.banner.classList.contains('show') : false,
    glError: APP.glError,
  };
}

function debugVerify() {
  // Shark route clearance inside the cave and general sanity checks
  const out = { caveMinClear: 1e9, caveMaxDist: 0, pathLength: SHARK.path ? SHARK.path.length : 0, allSamplesInside: 0, totalSamples: 0 };
  if (!SHARK.path) return out;
  for (let s = 0; s < SHARK.path.length; s += 0.5) {
    samplePath(SHARK.path, s, _sp);
    const ns = nearestCaveSample(_sp);
    if (ns && ns.sample.depth > 0.5 && ns.sample.depth < 22) {
      out.totalSamples++;
      if (ns.radialDist < ns.sample.r) out.allSamplesInside++;
      out.caveMaxDist = Math.max(out.caveMaxDist, ns.radialDist / ns.sample.r);
      out.caveMinClear = Math.min(out.caveMinClear, ns.sample.r - ns.radialDist);
    }
  }
  const c = HUD.pois;
  out.discovered = c.map((p) => p.id + ':' + (p.found ? 1 : 0)).join(' ');
  return out;
}

function debugCollisionCheck() {
  const savePos = player.pos.slice(), saveVel = player.vel.slice();
  const tests = [];
  const insideAnyShip = (margin) => {
    for (const c of SHIP.colliders) {
      const d = Math.hypot(player.pos[0] - c.c[0], player.pos[1] - c.c[1], player.pos[2] - c.c[2]);
      if (d < c.r + margin - 0.02) return true;
    }
    return false;
  };
  // seabed
  setPlayerPose([0, -8, 0], 0, 0); for (let i = 0; i < 8; i++) collideDiver(0.05);
  tests.push({ name: 'seabed', pass: player.pos[1] >= heightAt(player.pos[0], player.pos[2]) + 1.34, detail: player.pos[1].toFixed(2) });
  // cave corridor
  {
    const sm = CAVE.samples[Math.round((CAVE.samples.length - 1) * 0.42)];
    const p = [sm.pos[0] - sm.U[0] * sm.r * 0.84, sm.pos[1], sm.pos[2] - sm.U[2] * sm.r * 0.84];
    setPlayerPose(p, 0, 0); collideDiver(0.05);
    const ns = nearestCaveSample(player.pos);
    tests.push({ name: 'cave-corridor', pass: ns.radialDist <= ns.sample.r * 0.62 + 0.03, detail: (ns.radialDist / ns.sample.r).toFixed(2) + 'R' });
  }
  // ship hull: approach from open water and try to push into the hull
  {
    let worst = 0;
    for (const c of SHIP.colliders.slice(0, 13)) {
      const dx = c.c[0] - SHIP.origin[0], dz = c.c[2] - SHIP.origin[2];
      const l = Math.hypot(dx, dz) || 1;
      const dir = [dx / l, 0.25, dz / l];
      const dl = Math.hypot(dir[0], dir[1], dir[2]);
      const sx = c.c[0] + dir[0] / dl * (c.r + 0.9), sy = c.c[1] + dir[1] / dl * (c.r + 0.9), sz = c.c[2] + dir[2] / dl * (c.r + 0.9);
      setPlayerPose([sx, sy, sz], 0, 0);
      player.vel = [-dir[0] / dl * 6, -dir[1] / dl * 6, -dir[2] / dl * 6];
      for (let i = 0; i < 6; i++) collideDiver(0.05);
      for (const q of SHIP.colliders) {
        const d = Math.hypot(player.pos[0] - q.c[0], player.pos[1] - q.c[1], player.pos[2] - q.c[2]);
        worst = Math.max(worst, q.r + 0.6 - d);
      }
    }
    tests.push({ name: 'ship-hull', pass: worst < 0.08, detail: 'max penetration ' + worst.toFixed(3) + ' m' });
  }
  // water surface
  setPlayerPose([0, 40, 0], 0, 0); collideDiver(0.05);
  tests.push({ name: 'surface', pass: player.pos[1] <= SURFACE_Y - 4.19, detail: player.pos[1].toFixed(2) });
  // world bounds
  setPlayerPose([200, 8, 0], 0, 0); collideDiver(0.05);
  tests.push({ name: 'world-bounds', pass: Math.hypot(player.pos[0], player.pos[2]) <= WORLD_RADIUS + 0.01, detail: Math.hypot(player.pos[0], player.pos[2]).toFixed(1) });
  player.pos = savePos; player.vel = saveVel; player.eye = savePos.slice();
  return tests;
}

function debugSeekShark(target) {
  // Move the shark along its loop to the sampled point nearest a target position.
  let best = 1e9, bestI = 0;
  for (let i = 0; i < SHARK.path.pos.length; i++) {
    const q = SHARK.path.pos[i];
    const d = Math.hypot(q[0] - target[0], q[1] - target[1], q[2] - target[2]);
    if (d < best) { best = d; bestI = i; }
  }
  SHARK.s = SHARK.path.cum[bestI];
  updateSharkTransform(0, 0);
  return SHARK.pos.slice();
}

function boot() {
  const canvas = document.getElementById('gl');
  APP.canvas = canvas;
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  } catch (err) { gl = null; }
  if (!gl) {
    showError('This expedition needs WebGL2, which this browser or device does not provide. Try a recent Chrome, Edge, Firefox or Safari.');
    window.__dive = { error: 'no-webgl2' };
    return;
  }
  APP.gl = gl;
  try {
    initRenderer(gl);
    initHud();
    // World geometry
    const terrain = buildTerrain(gl);
    const decor = buildDecor(gl);
    const ship = buildShip(gl);
    const cave = buildCave(gl);
    APP.worldMeshes = [
      { mesh: terrain, zone: 0 }, { mesh: decor, zone: 0 }, { mesh: ship, zone: 0 },
      { mesh: cave.interior, zone: 1 }, { mesh: cave.exterior, zone: 0 },
    ];
    initAtmosphere(gl);
    initFish(gl);
    initKelp(gl);
    initShark(gl);
    initInput(canvas);
    setupControls();
    APP.lights = [{ pos: SHIP.lanternWorld, r: 14, color: [1.0, 0.7, 0.38], intensity: 0.42, phase: 0.5 }, ...CAVE.lights].slice(0, 12);
    resetPlayer();
    computeBasis();
    player.eye = player.pos.slice();
    player.eye[1] += 0;
    applySize();
    APP.startupOk = true;
    APP.lastT = performance.now();
    // Initial instance upload so the first frame is populated
    updateFishInstances(0);
    // Title background should already show the living scene.
    DIVE.time = 0;
    updateShark(0);
    drawBubblesInit();
    render(0.016);
    requestAnimationFrame((t) => { APP.lastT = t; requestAnimationFrame(frame); });
  } catch (err) {
    console.error('Boot failed', err);
    showError('Something went wrong while building the reef: ' + (err && err.message ? err.message : err));
    window.__dive = { error: String(err && err.message ? err.message : err) };
    return;
  }

  function drawBubblesInit() {
    // pre-warm a few bubbles so the vents are alive immediately
    for (const em of ATMO.emitters) {
      for (let i = 0; i < 2; i++) {
        emitBubble([em.p[0] + (Math.random() - 0.5) * em.spread, em.p[1] + Math.random() * 2.5, em.p[2] + (Math.random() - 0.5) * em.spread],
          [0, em.rise, 0], 0.04 + Math.random() * 0.08, 4 + Math.random() * 4);
      }
    }
  }

  window.__dive = {
    ready: true,
    start: () => startDive(true),
    setView: (name, opts) => debugSetView(name, opts),
    step: (seconds) => {
      const n = Math.max(1, Math.round((seconds || 0.1) * 30));
      const dt = (seconds || 0.1) / n;
      for (let i = 0; i < n; i++) { DIVE.time += dt; updateSim(dt, DIVE.time); }
      render(dt);
      return debugState();
    },
    teleport: (pos, yaw, pitch) => {
      DIVE.debug = true; DIVE.frozen = true;
      if (!DIVE.started) { DIVE.started = true; const t = document.getElementById('title'); if (t) { t.classList.add('is-leaving'); t.style.display = 'none'; } HUD.els.hud.style.transition = 'none'; HUD.els.hud.classList.remove('is-hidden'); }
      setPlayerPose(pos, yaw, pitch);
      player.eye = pos.slice();
      computeBasis();
      render(0.016);
      return debugState();
    },
    look: (dx, dy) => { input.lookDX += dx; input.lookDY += dy; input.keys.add('__look'); return true; },
    lookClear: () => { input.keys.delete('__look'); },
    state: () => debugState(),
    verify: () => debugVerify(),
    seekShark: (target) => debugSeekShark(target),
    checkCollisions: () => debugCollisionCheck(),
    colliders: () => ({ ship: SHIP.colliders, cave: CAVE.boulders.map((b) => ({ c: b.c, r: b.r })) }),
    freeze: (v) => { DIVE.frozen = !!v; DIVE.debug = true; return DIVE.frozen; },
    unfreeze: () => { DIVE.frozen = false; return true; },
    disableAdaptive: () => { POST.renderScale = 1.0; applySize(); APP.perfFrames = -1e9; return true; },
    setRenderScale: (s) => { POST.renderScale = clamp(s, 0.4, 1.5); applySize(); return POST.renderScale; },
    resetDiscoveries: () => { resetHudDiscoveries(); render(0.016); debugHideBanner(); return true; },
    startReal: () => { DIVE.frozen = false; DIVE.debug = false; startDive(false); return true; },
    gl: () => APP.gl,
    setEnvOverride: (o) => { APP.envOverride = o || null; render(0.016); return true; },
  };
  document.documentElement.dataset.ready = '1';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
