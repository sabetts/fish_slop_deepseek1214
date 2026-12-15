// ---------------------------------------------------------------------------
// HUD: compass, POI chips, discovery banner, waypoint markers
// ---------------------------------------------------------------------------
const HUD = {
  els: {},
  pois: [],
  ticks: [],
  cards: [],
  bannerTimer: 0,
  span: 1.25,
  zone: 'Open Water',
  lastZone: '',
  vp: null,
};

const POI_SHORT = { wreck: '01 Meridian', kelp: '02 Kelp', cave: '03 Grotto' };

function initHud() {
  HUD.els = {
    hud: document.getElementById('hud'),
    depth: document.getElementById('depth'),
    zone: document.getElementById('zone'),
    compass: document.getElementById('compass-strip'),
    poiList: document.getElementById('poi-list'),
    markers: document.getElementById('markers'),
    banner: document.getElementById('banner'),
    bannerTitle: document.getElementById('banner-title'),
    bannerSub: document.getElementById('banner-sub'),
    hint: document.getElementById('hint'),
    lockHint: document.getElementById('lock-hint'),
  };
  HUD.els.poiList.innerHTML = '';
  HUD.els.markers.innerHTML = '';
  HUD.els.compass.innerHTML = '';
  HUD.pois = [];
  HUD.ticks = [];
  HUD.cards = [];

  for (const poi of POIS) {
    const chip = document.createElement('div');
    chip.className = 'poi-chip';
    chip.innerHTML = `<span class="num">${poi.num}</span><span class="name">${poi.name}</span><span class="dist">0 m</span><span class="sub">${poi.sub}</span>`;
    HUD.els.poiList.appendChild(chip);
    const marker = document.createElement('div');
    marker.className = 'marker';
    marker.innerHTML = '<div class="marker-diamond"></div><div class="marker-label"></div>';
    HUD.els.markers.appendChild(marker);
    const comp = document.createElement('div');
    comp.className = 'compass-poi';
    comp.textContent = POI_SHORT[poi.id];
    HUD.els.compass.appendChild(comp);
    HUD.pois.push({
      ...poi, found: false, chip, marker, comp,
      distEl: chip.querySelector('.dist'), markerLabel: marker.querySelector('.marker-label'),
    });
  }

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * PI) / 180;
    const tick = document.createElement('div');
    tick.className = 'compass-tick' + (deg % 45 === 0 ? ' major' : '');
    HUD.els.compass.appendChild(tick);
    HUD.ticks.push({ el: tick, rad });
    if (deg % 45 === 0) {
      const card = document.createElement('div');
      card.className = 'compass-card' + (deg % 90 === 0 ? ' major' : '');
      card.textContent = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][deg / 45];
      HUD.els.compass.appendChild(card);
      HUD.cards.push({ el: card, rad });
    }
  }
}

function resetHudDiscoveries() {
  for (const p of HUD.pois) {
    p.found = false;
    p.chip.classList.remove('is-found');
    p.marker.classList.remove('is-found', 'is-near', 'is-offscreen');
    p.comp.classList.remove('is-found');
  }
  HUD.bannerTimer = 0;
  if (HUD.els.banner) HUD.els.banner.classList.remove('show');
}

function showBanner(title, sub, kicker) {
  const e = HUD.els;
  if (!e.banner) return;
  const k = e.banner.querySelector('.banner-kicker');
  if (k) k.textContent = kicker || 'Point of interest';
  e.bannerTitle.textContent = title;
  e.bannerSub.textContent = sub;
  e.banner.style.display = '';
  e.banner.classList.add('show');
  HUD.bannerTimer = 5.4;
}

function updateHud(dt, time, cave) {
  const e = HUD.els;
  if (!e.hud) return;
  computeBasis();
  const cam = player.eye;
  const depth = Math.max(0, SURFACE_Y - cam[1]);
  e.depth.textContent = depth.toFixed(1) + ' m';

  // Zone label
  let zone = 'Open Water';
  const dc = caveDarkness(cam);
  if (dc > 0.12 || (cam[0] > 21 && cam[2] < -11 && cam[1] < 12) || cavePathDist2D(cam[0], cam[2]) < 15.5) zone = 'Luminous Grotto';
  else if (Math.hypot(cam[0] + 38, cam[2] - 8) < 22) zone = 'Kelp Cathedral';
  else if (Math.hypot(cam[0], cam[2] + 10) < 21) zone = 'The Meridian';
  if (zone !== HUD.lastZone) { e.zone.textContent = zone; HUD.lastZone = zone; }

  // Banner
  if (HUD.bannerTimer > 0) {
    HUD.bannerTimer -= dt;
    if (HUD.bannerTimer <= 0) e.banner.classList.remove('show');
  }

  // Compass
  const heading = -player.yaw;
  const span = HUD.span;
  const placeDeg = (rad) => {
    const rel = wrapAngle(rad - heading);
    return { rel, x: 50 + (rel / span) * 50, visible: Math.abs(rel) < span * 1.08, fade: 1 - smoothstep(span * 0.72, span * 1.05, Math.abs(rel)) };
  };
  for (const t of HUD.ticks) {
    const p = placeDeg(t.rad);
    t.el.style.left = p.x.toFixed(2) + '%';
    t.el.style.opacity = (p.visible ? p.fade : 0).toFixed(2);
  }
  for (const c of HUD.cards) {
    const p = placeDeg(c.rad);
    c.el.style.left = p.x.toFixed(2) + '%';
    c.el.style.opacity = (p.visible ? p.fade : 0).toFixed(2);
  }

  const W = window.innerWidth, H = window.innerHeight;
  const vp = m4mul(projMatrixCached, viewMatrixCached);
  HUD.vp = vp;
  const compItems = [];
  const markerItems = [];

  for (const poi of HUD.pois) {
    const dx = poi.center[0] - cam[0], dy = poi.center[1] - cam[1], dz = poi.center[2] - cam[2];
    const dist = Math.hypot(dx, dy, dz);
    poi.distEl.textContent = Math.max(0, Math.round(dist)) + ' m';

    if (!poi.found && dist < poi.radius) {
      poi.found = true;
      poi.chip.classList.add('is-found');
      poi.marker.classList.add('is-found');
      poi.comp.classList.add('is-found');
      showBanner(poi.name, poi.sub);
      audioChime();
    }

    // compass marker
    const bearing = Math.atan2(dx, -dz);
    const rel = wrapAngle(bearing - heading);
    const relClamped = clamp(rel, -span * 0.8, span * 0.8);
    const compPct = 50 + (relClamped / span) * 50;
    poi.comp.style.left = compPct.toFixed(2) + '%';
    poi.comp.style.display = poi.found ? 'none' : 'flex';
    if (!poi.found) compItems.push({ el: poi.comp, pct: compPct });

    // world marker
    if (poi.found) { poi.marker.style.display = 'none'; continue; }
    poi.marker.style.display = 'flex';
    const wx = poi.center[0], wy = poi.markerY, wz = poi.center[2];
    const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
    const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
    const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
    const ndcX = cw !== 0 ? cx / cw : 0, ndcY = cw !== 0 ? cy / cw : 0;
    const fwdDot = dx * player.forward[0] + dy * player.forward[1] + dz * player.forward[2];
    const offscreen = cw <= 0.001 || fwdDot < 0 || Math.abs(ndcX) > 0.9 || Math.abs(ndcY) > 0.82;
    let sx, sy;
    if (offscreen) {
      let ux, uy;
      if (fwdDot < 0) {
        ux = dx * player.right[0] + dz * player.right[2];
        uy = dy * player.up[1] + dx * player.up[0] + dz * player.up[2];
        if (Math.hypot(ux, uy) < 0.15) uy = -1;
      } else {
        ux = clamp(ndcX, -2, 2); uy = clamp(ndcY, -2, 2);
      }
      const m = Math.max(Math.abs(ux) / 0.86, Math.abs(uy) / 0.78, 1e-4);
      const k = m > 1 ? 1 / m : 1;
      ux *= k; uy *= k;
      sx = (ux * 0.5 + 0.5) * W;
      sy = (0.5 - uy * 0.5) * H;
    } else {
      sx = (ndcX * 0.5 + 0.5) * W;
      sy = (0.5 - ndcY * 0.5) * H;
    }
    poi.markerLabel.innerHTML = `${poi.name}<span class="marker-arrow"></span>${Math.max(0, Math.round(dist))} m`;
    markerItems.push({ poi, sx, sy, offscreen });
  }

  // Compass labels that would collide collapse to just their diamond.
  compItems.sort((a, b) => a.pct - b.pct);
  const compW = Math.max(240, e.compass.parentElement.clientWidth || 440);
  let lastCompX = -1e9;
  for (const it of compItems) {
    const xpx = (it.pct / 100) * compW;
    const tight = xpx - lastCompX < 86;
    it.el.classList.toggle('is-tight', tight);
    if (!tight) lastCompX = xpx;
  }

  // Waypoint markers: keep clear of the POI list, compass, reticle and each other.
  const uiLeftBlock = W > 900;
  for (const it of markerItems) {
    const inList = uiLeftBlock && it.sx < 292 && it.sy > H * 0.34 && it.sy < H * 0.68;
    const nearReticle = !it.offscreen && Math.hypot(it.sx - W / 2, it.sy - H / 2) < 110;
    const inTopUi = it.sy < 150 && it.sx > W * 0.22 && it.sx < W * 0.78;
    it.hidden = nearReticle || inList || inTopUi || W < 700 || !it.offscreen;
    it.poi.marker.style.display = it.hidden ? 'none' : 'flex';
    it.poi.marker.classList.toggle('is-offscreen', it.offscreen);
    it.poi.marker.classList.toggle('is-near', false);
    it.poi.marker.classList.toggle('is-tight', false);
    it.poi.marker.style.transform = `translate(${it.sx.toFixed(1)}px, ${it.sy.toFixed(1)}px) translate(-50%, -50%)`;
  }
  const visibleMarkers = markerItems.filter((it) => !it.hidden).sort((a, b) => a.sy - b.sy);
  for (let i = 0; i < visibleMarkers.length; i++) {
    const a = visibleMarkers[i];
    // On-screen waypoints show only a diamond; labels are reserved for edge markers.
    if (!a.offscreen) a.poi.marker.classList.add('is-tight');
    for (let j = 0; j < i; j++) {
      const b = visibleMarkers[j];
      if (Math.abs(a.sx - b.sx) < 200 && Math.abs(a.sy - b.sy) < 26) { a.poi.marker.classList.add('is-tight'); break; }
    }
  }

  // Hint & lock hint
  if (e.hint) {
    e.hint.classList.toggle('is-faded', DIVE.hintAlpha < 0.03);
    e.hint.style.display = DIVE.debug ? 'none' : '';
  }
  if (e.lockHint) {
    const show = DIVE.started && !DIVE.isTouch && !input.pointerLocked && !DIVE.debug && !DIVE.lockHintDismissed;
    e.lockHint.classList.toggle('show', show);
  }
  const th = document.getElementById('touch-hint');
  if (th) th.classList.toggle('is-faded', DIVE.hintAlpha < 0.03);
  const ret = document.querySelector('.reticle');
  if (ret) ret.style.display = DIVE.debug ? 'none' : '';
}

let projMatrixCached = null;
let viewMatrixCached = null;
