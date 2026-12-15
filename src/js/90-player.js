// ---------------------------------------------------------------------------
// Free-swim diver: input, smooth inertial movement and soft collisions
// ---------------------------------------------------------------------------
const DIVE = { started: false, frozen: false, isTouch: false, time: 0, hintAlpha: 1 };

const player = {
  pos: SPAWN.pos.slice(),
  yaw: SPAWN.yaw,
  pitch: SPAWN.pitch,
  vel: [0, 0, 0],
  roll: 0,
  eye: [0, 0, 0],
  forward: [0, 0, -1],
  right: [1, 0, 0],
  up: [0, 1, 0],
  speed: 5.4,
  boostMult: 2.15,
  movedDist: 0,
  hintLife: 0,
  boostTimer: 0,
  breathTimer: 0,
  lastMoveInput: 0,
  strafeSmoothed: 0,
  foreSmoothed: 0,
};

const input = {
  keys: new Set(),
  lookDX: 0,
  lookDY: 0,
  joyX: 0,
  joyY: 0,
  touchUp: false,
  touchDown: false,
  mouseDown: false,
  lastX: 0,
  lastY: 0,
  pointerLocked: false,
  resetRequested: false,
};

function resetPlayer() {
  player.pos = SPAWN.pos.slice();
  player.yaw = SPAWN.yaw;
  player.pitch = SPAWN.pitch;
  player.vel = [0, 0, 0];
  player.roll = 0;
  player.movedDist = 0;
  player.hintLife = 0;
  player.boostTimer = 0;
  player.breathTimer = 0;
  input.keys.clear();
  input.lookDX = 0; input.lookDY = 0; input.joyX = 0; input.joyY = 0;
}

function setPlayerPose(pos, yaw, pitch) {
  player.pos = pos.slice();
  player.vel = [0, 0, 0];
  if (yaw !== undefined) player.yaw = yaw;
  if (pitch !== undefined) player.pitch = pitch;
}

function computeBasis() {
  const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
  const cy = Math.cos(player.yaw), sy = Math.sin(player.yaw);
  player.forward = [-sy * cp, sp, -cy * cp];
  player.right = [cy, 0, -sy];
  player.up = vcross(player.right, player.forward);
}

function updatePlayer(dt, time) {
  // Look
  const sens = DIVE.isTouch ? 0.0034 : 0.0022;
  player.yaw -= input.lookDX * sens;
  player.pitch -= input.lookDY * sens;
  input.lookDX = 0; input.lookDY = 0;
  player.pitch = clamp(player.pitch, -1.35, 1.35);
  player.yaw = wrapAngle(player.yaw);

  const k = input.keys;
  let fwdIn = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.joyY;
  let strIn = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.joyX;
  let upIn = (k.has('Space') || input.touchUp ? 1 : 0) - (k.has('KeyC') || k.has('KeyQ') || k.has('ControlLeft') || input.touchDown ? 1 : 0);
  const mag = Math.hypot(fwdIn, strIn, upIn);
  if (mag > 1) { fwdIn /= mag; strIn /= mag; upIn /= mag; }
  const boosting = (k.has('ShiftLeft') || k.has('ShiftRight')) && mag > 0.1;
  const maxSpeed = player.speed * (boosting ? player.boostMult : 1);
  computeBasis();
  const f = player.forward, r = player.right;
  const tvx = (f[0] * fwdIn + r[0] * strIn) * maxSpeed;
  const tvy = (f[1] * fwdIn + upIn) * maxSpeed;
  const tvz = (f[2] * fwdIn + r[2] * strIn) * maxSpeed;
  const accel = mag > 0.05 ? 3.6 : 2.4;
  player.vel[0] = damp(player.vel[0], tvx, accel, dt);
  player.vel[1] = damp(player.vel[1], tvy, accel, dt);
  player.vel[2] = damp(player.vel[2], tvz, accel, dt);

  const before = [player.pos[0], player.pos[1], player.pos[2]];
  player.pos[0] += player.vel[0] * dt;
  player.pos[1] += player.vel[1] * dt;
  player.pos[2] += player.vel[2] * dt;
  player.movedDist += Math.hypot(player.pos[0] - before[0], player.pos[1] - before[1], player.pos[2] - before[2]);

  collideDiver(dt);

  // Head bob and bank
  player.strafeSmoothed = damp(player.strafeSmoothed, strIn, 3.0, dt);
  player.foreSmoothed = damp(player.foreSmoothed, fwdIn, 3.0, dt);
  player.roll = damp(player.roll, -player.strafeSmoothed * 0.032 - input.joyX * 0.02, 3.0, dt);
  const bob = Math.sin(time * 1.1) * 0.045 + Math.sin(time * 0.53 + 1.0) * 0.03;
  player.eye = [player.pos[0], player.pos[1] + bob, player.pos[2]];

  // Regulator bubbles and boost trails
  player.boostTimer -= dt;
  player.breathTimer -= dt;
  const speed = Math.hypot(player.vel[0], player.vel[1], player.vel[2]);
  if (boosting && player.boostTimer <= 0) {
    player.boostTimer = 0.09;
    for (let i = 0; i < 2; i++) {
      emitBubble(
        [player.pos[0] - f[0] * 0.7 + (Math.random() - 0.5) * 0.35, player.pos[1] - f[1] * 0.7 + (Math.random() - 0.5) * 0.35, player.pos[2] - f[2] * 0.7 + (Math.random() - 0.5) * 0.35],
        [-f[0] * 1.5 + (Math.random() - 0.5) * 0.5, -f[1] * 0.8 + Math.random() * 0.4, -f[2] * 1.5 + (Math.random() - 0.5) * 0.5],
        0.035 + Math.random() * 0.055, 0.9 + Math.random() * 1.1,
      );
    }
  }
  if (player.breathTimer <= 0) {
    player.breathTimer = 4.6;
    for (let i = 0; i < 3; i++) {
      emitBubble(
        [player.pos[0] + f[0] * 0.55 + (Math.random() - 0.5) * 0.18, player.pos[1] + 0.35 + Math.random() * 0.1, player.pos[2] + f[2] * 0.55 + (Math.random() - 0.5) * 0.18],
        [(Math.random() - 0.5) * 0.2, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.2],
        0.03 + Math.random() * 0.05, 2.2 + Math.random() * 1.5,
      );
    }
  }
  if (mag > 0.1) {
    player.hintLife += dt;
    if (player.hintLife > 7.5) DIVE.hintAlpha = Math.max(0, DIVE.hintAlpha - dt * 0.5);
  }
  player.lastMoveInput = mag;
  player.speedNow = speed;
  player.boosting = boosting;
  return boosting;
}

function collideDiver(dt) {
  const p = player.pos;
  // world bounds
  const rr = Math.hypot(p[0], p[2]);
  if (rr > WORLD_RADIUS) {
    const s = WORLD_RADIUS / rr;
    p[0] *= s; p[2] *= s;
    const vr = (player.vel[0] * p[0] + player.vel[2] * p[2]) / WORLD_RADIUS;
    if (vr > 0) { player.vel[0] -= (p[0] / WORLD_RADIUS) * vr; player.vel[2] -= (p[2] / WORLD_RADIUS) * vr; }
  }
  if (p[1] > SURFACE_Y - 4.2) { p[1] = SURFACE_Y - 4.2; if (player.vel[1] > 0) player.vel[1] = 0; }

  // cave corridor / boulders
  const ns = nearestCaveSample(p);
  let engaged = false;
  if (ns && ns.sample.depth > 0.15 && ns.radialDist < ns.sample.r * 0.86) {
    engaged = true;
    const lim = ns.sample.r * 0.68;
    if (ns.radialDist > lim) {
      const s = lim / (ns.radialDist || 1e-5);
      const nx = ns.rx * s, ny = ns.ry * s, nz = ns.rz * s;
      p[0] = ns.sample.pos[0] + nx; p[1] = ns.sample.pos[1] + ny; p[2] = ns.sample.pos[2] + nz;
      const nxv = nx / lim, nyv = ny / lim, nzv = nz / lim;
      const vn = player.vel[0] * nxv + player.vel[1] * nyv + player.vel[2] * nzv;
      if (vn > 0) { player.vel[0] -= nxv * vn; player.vel[1] -= nyv * vn; player.vel[2] -= nzv * vn; }
    }
  }
  if (!engaged) {
    for (let i = 0; i < CAVE.boulders.length; i++) {
      const b = CAVE.boulders[i];
      const dx = p[0] - b.c[0], dy = p[1] - b.c[1], dz = p[2] - b.c[2];
      const d = Math.hypot(dx, dy, dz);
      const minD = b.r + 0.65;
      if (d < minD && d > 1e-4) {
        const s = minD / d;
        p[0] = b.c[0] + dx * s; p[1] = b.c[1] + dy * s; p[2] = b.c[2] + dz * s;
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const vn = player.vel[0] * nx + player.vel[1] * ny + player.vel[2] * nz;
        if (vn < 0) { player.vel[0] -= nx * vn; player.vel[1] -= ny * vn; player.vel[2] -= nz * vn; }
      }
    }
  }

  // ship hull and masts (iterate, because overlapping spheres push in sequence)
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < SHIP.colliders.length; i++) {
      const c = SHIP.colliders[i];
      const dx = p[0] - c.c[0], dy = p[1] - c.c[1], dz = p[2] - c.c[2];
      const d = Math.hypot(dx, dy, dz);
      const minD = c.r + 0.6;
      if (d < minD && d > 1e-4) {
        const s = minD / d;
        p[0] = c.c[0] + dx * s; p[1] = c.c[1] + dy * s; p[2] = c.c[2] + dz * s;
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const vn = player.vel[0] * nx + player.vel[1] * ny + player.vel[2] * nz;
        if (vn < 0) { player.vel[0] -= nx * vn; player.vel[1] -= ny * vn; player.vel[2] -= nz * vn; }
      }
    }
  }

  // seabed
  const floor = heightAt(p[0], p[2]) + 1.35;
  if (p[1] < floor) { p[1] = floor; if (player.vel[1] < 0) player.vel[1] = 0; }
}

function initInput(canvas) {
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  DIVE.isTouch = coarse;
  if (coarse) document.body.classList.add('is-touch');

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    if (e.code === 'KeyM') toggleAudio();
    if ((e.code === 'Escape' || e.code === 'KeyL') && document.pointerLockElement) document.exitPointerLock();
    if (e.code === 'KeyR') input.resetRequested = true;
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('click', () => {
    if (!DIVE.started || DIVE.isTouch) return;
    if (!document.pointerLockElement && canvas.requestPointerLock) {
      try { const pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) { /* ignore */ }
    }
  });
  document.addEventListener('pointerlockchange', () => {
    input.pointerLocked = document.pointerLockElement === canvas;
  });
  document.addEventListener('mousemove', (e) => {
    if (!DIVE.started || DIVE.isTouch) return;
    if (input.pointerLocked) { input.lookDX += e.movementX; input.lookDY += e.movementY; }
    else if (input.mouseDown) {
      const dx = e.clientX - input.lastX, dy = e.clientY - input.lastY;
      input.lastX = e.clientX; input.lastY = e.clientY;
      input.lookDX += dx * 1.6; input.lookDY += dy * 1.6;
    }
  });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || DIVE.isTouch) return;
    input.mouseDown = true; input.lastX = e.clientX; input.lastY = e.clientY;
  });
  window.addEventListener('mouseup', () => { input.mouseDown = false; });

  // Touch look on the canvas
  let touchLookId = null, tlx = 0, tly = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !DIVE.started) return;
    touchLookId = e.pointerId; tlx = e.clientX; tly = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || e.pointerId !== touchLookId) return;
    input.lookDX += (e.clientX - tlx) * 1.5; input.lookDY += (e.clientY - tly) * 1.5;
    tlx = e.clientX; tly = e.clientY;
  });
  const endTouchLook = (e) => { if (e.pointerId === touchLookId) touchLookId = null; };
  canvas.addEventListener('pointerup', endTouchLook);
  canvas.addEventListener('pointercancel', endTouchLook);

  // Virtual joystick
  const joy = document.getElementById('joy'), knob = document.getElementById('joy-knob');
  if (joy) {
    let joyId = null;
    const moveJoy = (e) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const maxR = rect.width * 0.32;
      const len = Math.hypot(dx, dy);
      if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
      input.joyX = dx / maxR; input.joyY = dy / maxR;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    joy.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      joyId = e.pointerId;
      try { joy.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      moveJoy(e);
    });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) { e.preventDefault(); moveJoy(e); } });
    const endJoy = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null; input.joyX = 0; input.joyY = 0; knob.style.transform = 'translate(0px, 0px)';
    };
    joy.addEventListener('pointerup', endJoy);
    joy.addEventListener('pointercancel', endJoy);
  }
  const bindHold = (id, setter) => {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (e) => { e.preventDefault(); e.stopPropagation(); setter(true); };
    const off = (e) => { e.preventDefault(); setter(false); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  };
  bindHold('btn-up', (v) => { input.touchUp = v; });
  bindHold('btn-down', (v) => { input.touchDown = v; });

  document.addEventListener('visibilitychange', () => { if (document.hidden) input.keys.clear(); });
}

function viewMatrix() {
  computeBasis();
  const upR = vnorm([
    player.up[0] * Math.cos(player.roll) + player.right[0] * Math.sin(player.roll),
    player.up[1] * Math.cos(player.roll) + player.right[1] * Math.sin(player.roll),
    player.up[2] * Math.cos(player.roll) + player.right[2] * Math.sin(player.roll),
  ]);
  const target = [player.eye[0] + player.forward[0], player.eye[1] + player.forward[1], player.eye[2] + player.forward[2]];
  return m4lookAt(player.eye, target, upR);
}


