// ---------------------------------------------------------------------------
// The Meridian: a broken wooden galleon, built procedurally from hull curves.
// Local frame: bow at -Z, stern at +Z, +Y up, length 22 m.
// ---------------------------------------------------------------------------
function shipHalfBeam(z) {
  const t = Math.abs((z - 0.6) / 11.4);
  let hb = 3.35 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.8)), 0.5) + 0.05;
  hb = lerp(hb, 1.85, smoothstep(8.0, 11.2, z));
  return hb;
}
function shipKeel(z) {
  return -2.6 + 1.45 * (1 - smoothstep(-11.0, -6.5, z)) + 0.65 * smoothstep(5.0, 11.0, z);
}
function shipGun(z) {
  return 1.95 + 0.95 * (1 - smoothstep(-11.0, -6.0, z)) + 1.35 * smoothstep(3.5, 10.8, z);
}
function shipDeckY(z) {
  return 1.42 + 0.5 * smoothstep(4.5, 10.5, z) + 0.55 * (1 - smoothstep(-10.3, -6.2, z));
}
function shipHullPoint(u, z) {
  const hb = shipHalfBeam(z);
  const s = Math.pow(Math.abs(u), 1.72);
  return [u * hb, lerp(shipKeel(z), shipGun(z), s), z];
}

function shipTransomZ(x) {
  const t = clamp(x / 1.85, -1, 1);
  return 11.22 + 0.34 * Math.cos(t * PI * 0.5) + 0.1;
}

const SHIP_SCALE = 1.28;
const SHIP = {
  pos: [-3.5, 0.0, -10.0],
  yaw: 0.62,
  roll: 0.4,
  pitch: -0.085,
  matrix: null,
  colliders: [],
  lanternWorld: [0, 0, 0],
  portholes: [],
  name: 'The Meridian',
};

const WOOD_DARK = [0.24, 0.16, 0.10];
const WOOD_MID = [0.40, 0.28, 0.17];
const WOOD_LIGHT = [0.52, 0.38, 0.24];
const SAIL_CLOTH = [0.75, 0.7, 0.57];
const ALGAE_GREEN = [0.30, 0.40, 0.26];

function addSail(mb, cx, topY, z, width, heights, seed, swayAmt, billow = 0.4, holes = [], moss = 0.75) {
  const cols = heights.length;
  const rows = [0.0, 0.11, 0.22, 0.33, 0.38, 0.44, 0.56, 0.62, 0.72, 0.85, 1.0];
  const rng = mulberry32(seed);
  const grid = [];
  const stripeLo = 5, stripeHi = 6;
  for (let i = 0; i < cols; i++) {
    const u = i / (cols - 1);
    const row = [];
    for (let j = 0; j < rows.length; j++) {
      const fr = rows[j];
      const y = topY - fr * heights[i] + Math.sin(u * 9 + seed) * 0.05 * fr;
      const x = cx + (u - 0.5) * width * (1 - 0.07 * fr * fr) + Math.sin(fr * 5 + seed + i) * 0.04 * fr;
      const zz = z - Math.sin(u * PI) * billow * (0.3 + 0.7 * fr) - Math.sin(fr * PI * 1.2 + i * 0.9) * 0.14 * fr - Math.sin(u * PI * 3.0 + fr * 2.4 + seed) * 0.2 * fr;
      let col = cmix(SAIL_CLOTH, [0.82, 0.77, 0.64], 1 - fr);
      col = cmix(col, [0.44, 0.5, 0.39], smoothstep(0.3, 1.0, fr) * moss);
      if (j === stripeLo || j === stripeHi) col = cmix(col, [0.48, 0.29, 0.21], 0.6);
      // grime patches
      col = cscale(col, (0.88 + rng() * 0.12) * (0.9 + 0.14 * Math.sin(u * PI * 4.0 + fr * 2.0 + seed)));
      const fold = Math.cos(fr * 8.0 + i * 1.35 + seed) * (0.2 + 0.6 * fr);
      const n = vnorm([(0.5 - u) * 0.85 + Math.sin(u * 8.0 + seed) * 0.18, 0.22 + 0.32 * fold, 1.0]);
      const sway = 0.025 + swayAmt * Math.pow(fr, 1.8);
      row.push(mb.addRaw([x, y, zz], n, col, P(0.07, 0.25, 0.04, sway)));
    }
    grid.push(row);
  }
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows.length - 1; j++) {
      let torn = false;
      for (const [ci, fromRow] of holes) { if (ci === i && j >= fromRow) { torn = true; break; } }
      if (torn) continue;
      mb.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
    }
  }
}

function addMast(mb, base, height, lean, rBase, rTop, broken, seed, color) {
  const rng = mulberry32(seed);
  const top = [base[0] + lean[0] * height, base[1] + height, base[2] + lean[1] * height];
  const pts = [], rad = [];
  const segs = 6;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const wob = Math.sin(t * 3.1 + seed) * 0.05 * t;
    pts.push([lerp(base[0], top[0], t) + wob, lerp(base[1], top[1], t), lerp(base[2], top[2], t)]);
    rad.push(lerp(rBase, rTop, t));
  }
  addTube(mb, pts, rad, 8, color || WOOD_MID, P(0, 0.65, 0.06), { colorB: cmix(color || WOOD_MID, WOOD_LIGHT, 0.3) });
  if (broken) {
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU, l = 0.35 + rng() * 0.75;
      const p0 = [top[0] + Math.cos(a) * 0.08, top[1] - 0.15, top[2] + Math.sin(a) * 0.08];
      const p1 = [p0[0] + Math.cos(a) * 0.12 * l + lean[0] * l, p0[1] + l, p0[2] + Math.sin(a) * 0.12 * l + lean[1] * l];
      addCylinder(mb, p0, p1, 0.085, 0.01, 5, WOOD_LIGHT, P(0, 0.65, 0.06), { caps: false });
    }
  } else {
    addSphere(mb, top, 0.2, WOOD_LIGHT, P(0, 0.6, 0.08), { segsU: 8, segsV: 6 });
  }
  return { base, top };
}

function addRope(mb, a, b, sag = 0.4, radius = 0.035) {
  const pts = [], rad = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * PI) * sag, lerp(a[2], b[2], t)]);
    rad.push(radius);
  }
  addTube(mb, pts, rad, 4, [0.13, 0.11, 0.09], P(0, 0.3, 0.05));
}

function buildShip(gl) {
  const mb = new MeshBuilder();
  const rng = mulberry32(4242);

  // World placement
  const sandY = heightAt(SHIP.pos[0], SHIP.pos[2]);
  const origin = [SHIP.pos[0], sandY + 2.62, SHIP.pos[2]];
  const M = m4mul(m4translate(origin[0], origin[1], origin[2]),
    m4mul(m4rotY(SHIP.yaw), m4mul(m4rotZ(SHIP.roll), m4mul(m4rotX(SHIP.pitch), m4scale(SHIP_SCALE, SHIP_SCALE, SHIP_SCALE)))));
  SHIP.matrix = M;
  SHIP.origin = origin;
  mb.setTransform(M);

  // ---- Hull planking --------------------------------------------------------
  const NB = 12, NZ = 26;
  const zMin = -11.2, zMax = 11.2;
  const woodPalette = [WOOD_DARK, WOOD_MID, WOOD_LIGHT, [0.34, 0.23, 0.14], [0.46, 0.33, 0.2]];
  const hullGrid = [];
  for (let ib = 0; ib <= NB; ib++) {
    const u = -1 + (ib / NB) * 2;
    const row = [];
    const bandBase = cmix(woodPalette[(ib * 3 + 1) % woodPalette.length], woodPalette[(ib + 2) % woodPalette.length], 0.5);
    const heightFrac = Math.abs(u);
    for (let iz = 0; iz <= NZ; iz++) {
      const z = lerp(zMin, zMax, iz / NZ);
      const p = shipHullPoint(u, z);
      const e = 0.012, ez = 0.16;
      const du = vsub(shipHullPoint(Math.min(1, u + e), z), shipHullPoint(Math.max(-1, u - e), z));
      const dz = vsub(shipHullPoint(u, Math.min(zMax, z + ez)), shipHullPoint(u, Math.max(zMin, z - ez)));
      let n = vnorm(vcross(dz, du));
      const ref = [p[0], p[1] - (shipKeel(z) + shipGun(z)) * 0.5, 0];
      if (vdot(n, ref) < 0) n = vscale(n, -1);
      const bandMul = [0.84, 1.02, 0.9, 1.1, 0.88, 1.0, 0.8, 1.06, 0.93, 0.84, 1.03, 0.9, 0.96][ib];
      let col = cscale(bandBase, bandMul * (0.93 + 0.12 * hash2(ib * 7.1 + 1.3, iz * 3.7 + 2.1)));
      const moss = clamp((fbm2(z * 0.25 + ib * 1.3, ib * 0.9) - 0.35) * 1.8, 0, 1) * (0.25 + 0.55 * heightFrac);
      col = cmix(col, ALGAE_GREEN, moss * 0.62);
      col = cscale(col, 0.88 + 0.14 * heightFrac);
      row.push(mb.addRaw(p, n, col, P(0, 0.78, 0.07)));
    }
    hullGrid.push(row);
  }
  for (let ib = 0; ib < NB; ib++) {
    for (let iz = 0; iz < NZ; iz++) {
      mb.quad(hullGrid[ib][iz], hullGrid[ib][iz + 1], hullGrid[ib + 1][iz + 1], hullGrid[ib + 1][iz]);
    }
  }

  // Wale strips and gunwale rails follow the hull curve
  for (const side of [-1, 1]) {
    for (const u of [0.94, 0.74, 0.5]) {
      const pts = [], rad = [];
      for (let i = 0; i <= 20; i++) {
        const z = lerp(-10.9, 11.0, i / 20);
        const p = shipHullPoint(side * u, z);
        pts.push([p[0] + side * 0.07, p[1], p[2]]);
        rad.push(u > 0.9 ? 0.15 : 0.1);
      }
      addTube(mb, pts, rad, 5, u > 0.9 ? WOOD_LIGHT : WOOD_DARK, P(0, 0.7, 0.07));
    }
  }

  // Planking seams: thin dark lines following the hull between strakes
  for (const side of [-1, 1]) {
    for (const u of [0.1, 0.27, 0.4, 0.6, 0.86]) {
      const pts = [], rad = [];
      for (let i = 0; i <= 16; i++) {
        const z = lerp(-10.5, 10.7, i / 16);
        const p = shipHullPoint(side * u, z);
        pts.push([p[0] + side * 0.025, p[1], p[2]]);
        rad.push(0.03);
      }
      addTube(mb, pts, rad, 4, [0.13, 0.09, 0.06], P(0, 0.35, 0.04));
    }
  }

  // Transom: curved stern with planking, moldings, pilasters and glowing cabin windows
  {
    const zT = 11.22;
    const hb = 1.85;
    const kY = shipKeel(zT), gY = shipGun(zT);
    const cols = 10, rowsN = 8;
    const g = [];
    const taper = (y) => 0.62 + 0.38 * clamp((y - kY) / (gY + 0.15 - kY), 0, 1);
    for (let i = 0; i <= cols; i++) {
      const xTop = lerp(-hb, hb, i / cols);
      const row = [];
      for (let j = 0; j <= rowsN; j++) {
        const v = j / rowsN;
        const y = lerp(kY, gY + 0.15, v);
        const x = xTop * taper(y);
        const z = shipTransomZ(x) + 0.025 * Math.sin(v * 7 + i * 1.3);
        let col = cmix(j % 2 ? [0.31, 0.22, 0.14] : [0.37, 0.26, 0.16], WOOD_DARK, 0.15 + 0.25 * (1 - v));
        col = cmix(col, ALGAE_GREEN, clamp(0.2 + 0.45 * fbm2(x * 1.1 + i, y * 0.9), 0, 1) * 0.45);
        col = cjitter(col, rng, 0.08);
        row.push(mb.addRaw([x, y, z], [x * 0.18, 0.05, 1], col, P(0, 0.55, 0.07)));
      }
      g.push(row);
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rowsN; j++) mb.quad(g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]);
    // curved moldings
    for (const [yy, rad, colr] of [[gY + 0.2, 0.13, WOOD_LIGHT], [2.34, 0.085, WOOD_LIGHT], [1.48, 0.075, WOOD_DARK], [0.55, 0.075, WOOD_DARK], [-0.35, 0.085, WOOD_DARK]]) {
      const pts = [];
      const halfW = (hb + 0.04) * taper(yy);
      for (let i = 0; i <= 12; i++) { const x = lerp(-halfW, halfW, i / 12); pts.push([x, yy, shipTransomZ(x) + 0.06]); }
      addTube(mb, pts, pts.map(() => rad), 5, colr, P(0, 0.6, 0.07));
    }
    // corner pilasters
    for (const sx of [-1, 1]) {
      const xt = sx * (hb - 0.16), xb = xt * taper(kY + 0.12);
      addCylinder(mb, [xb, kY + 0.1, shipTransomZ(xb) + 0.16], [xt, gY + 0.22, shipTransomZ(xt) + 0.16], 0.11, 0.1, 6, WOOD_LIGHT, P(0, 0.55, 0.07));
    }
    // plaque
    addBox(mb, [0, 2.0, shipTransomZ(0) + 0.09], [0.62, 0.24, 0.05], [0.16, 0.12, 0.08], P(0, 0.4, 0.2));
    addBox(mb, [0, 2.0, shipTransomZ(0) + 0.13], [0.52, 0.15, 0.025], [0.34, 0.28, 0.18], P(0, 0.4, 0.2));
    // glowing stern windows
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.08;
      const zz = shipTransomZ(x) + 0.07;
      addBox(mb, [x, 3.06, zz], [0.37, 0.42, 0.07], [0.09, 0.07, 0.05], P(0, 0.2, 0.4));
      addBox(mb, [x, 3.06, zz + 0.06], [0.27, 0.31, 0.04], [1.0, 0.7, 0.36], P(0.8, 0.0, 0.2));
      addBox(mb, [x, 3.06, zz + 0.1], [0.022, 0.31, 0.02], [0.12, 0.09, 0.06], P(0, 0.1, 0.2));
    }
  }

  // Bow stem
  {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      pts.push([0, lerp(-1.15, 3.15, t), -11.2 - Math.sin(t * PI) * 0.55 - 0.15 * t]);
    }
    addTube(mb, pts, pts.map((_, i) => lerp(0.17, 0.1, i / 6)), 6, WOOD_DARK, P(0, 0.65, 0.06));
  }

  // ---- Deck -----------------------------------------------------------------
  {
    const DB = 9, DZ = 20;
    const g = [];
    for (let ib = 0; ib <= DB; ib++) {
      const row = [];
      const uc = -0.9 + (ib / DB) * 1.8;
      const plankCol = cjitter(ib % 2 ? [0.36, 0.26, 0.17] : [0.43, 0.31, 0.19], rng, 0.08);
      for (let iz = 0; iz <= DZ; iz++) {
        const z = lerp(-10.35, 10.3, iz / DZ);
        const x = uc * shipHalfBeam(z);
        const y = shipDeckY(z) + 0.02 * Math.sin(iz * 1.3 + ib);
        let col = cjitter(plankCol, rng, 0.08);
        col = cmix(col, ALGAE_GREEN, 0.12 + 0.2 * fbm2(x * 0.3, z * 0.3, 2));
        row.push(mb.addRaw([x, y, z], [0, 1, 0], col, P(0, 0.82, 0.06)));
      }
      g.push(row);
    }
    for (let ib = 0; ib < DB; ib++) for (let iz = 0; iz < DZ; iz++) mb.quad(g[ib][iz], g[ib][iz + 1], g[ib + 1][iz + 1], g[ib + 1][iz]);
    // deck hatch
    addBox(mb, [0.1, shipDeckY(0.8) + 0.28, 0.9], [0.95, 0.22, 1.15], [0.2, 0.14, 0.09], P(0, 0.6, 0.06));
    for (let i = -2; i <= 2; i++) {
      addBox(mb, [0.1 + i * 0.34, shipDeckY(0.8) + 0.51, 0.9], [0.035, 0.035, 1.1], [0.44, 0.32, 0.2], P(0, 0.6, 0.08));
    }
    // capstan
    addCylinder(mb, [0, shipDeckY(-5.2), -5.2], [0, shipDeckY(-5.2) + 0.8, -5.2], 0.28, 0.2, 8, [0.34, 0.24, 0.15], P(0, 0.65, 0.07));
    addCylinder(mb, [0, shipDeckY(-5.2) + 0.72, -5.2], [0, shipDeckY(-5.2) + 1.0, -5.2], 0.46, 0.42, 8, [0.4, 0.28, 0.17], P(0, 0.65, 0.07));
  }

  // ---- Stern cabin ----------------------------------------------------------
  {
    addBox(mb, [0, 3.05, 8.9], [2.05, 1.05, 2.55], [0.34, 0.24, 0.15], P(0, 0.55, 0.07));
    addBox(mb, [0, 4.3, 8.9], [2.3, 0.14, 2.75], [0.23, 0.16, 0.1], P(0, 0.6, 0.07), [0, 0, 0.025]);
    // roof rails
    addBox(mb, [0, 4.58, 11.4], [2.25, 0.18, 0.12], WOOD_LIGHT, P(0, 0.55, 0.07));
    addBox(mb, [0, 4.52, 6.3], [2.25, 0.13, 0.1], WOOD_MID, P(0, 0.55, 0.07));
    for (const side of [-1, 1]) {
      for (const zc of [7.15, 8.4, 9.65]) {
        addBox(mb, [side * 2.08, 3.12, zc], [0.05, 0.34, 0.28], [0.06, 0.1, 0.11], P(0, 0.2, 0.7));
        addBox(mb, [side * 2.11, 3.12, zc], [0.04, 0.24, 0.19], [1.0, 0.68, 0.34], P(0.65, 0.0, 0.2));
      }
    }
    // rail along the raised poop
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const z = lerp(5.0, 10.8, i / 8);
        const p = shipHullPoint(side, z);
        pts.push([p[0] * 0.98, p[1] + 0.92, p[2]]);
      }
      addTube(mb, pts, pts.map(() => 0.055), 5, WOOD_LIGHT, P(0, 0.6, 0.07));
      for (let i = 0; i <= 8; i += 2) {
        const p = shipHullPoint(side, lerp(5.0, 10.8, i / 8));
        addCylinder(mb, [p[0] * 0.98, p[1] - 0.05, p[2]], [p[0] * 0.98, p[1] + 0.95, p[2]], 0.06, 0.05, 5, WOOD_MID, P(0, 0.6, 0.07));
      }
    }
  }

  // ---- Portholes ------------------------------------------------------------
  for (const side of [-1, 1]) {
    for (const z of [-3.6, -1.2, 1.2, 3.6]) {
      const hb = shipHalfBeam(z);
      const u = 0.8;
      const x = side * hb * u;
      const y = lerp(shipKeel(z), shipGun(z), Math.pow(u, 1.72));
      addBox(mb, [x + side * 0.03, y, z], [0.07, 0.36, 0.4], [0.08, 0.09, 0.09], P(0, 0.2, 0.6));
      addBox(mb, [x + side * 0.09, y, z], [0.035, 0.25, 0.28], [1.0, 0.7, 0.36], P(0.95, 0, 0.2));
      SHIP.portholes.push(m4transformPoint(M, [x + side * 0.16, y, z]));
    }
  }

  // ---- Masts, yards, sails --------------------------------------------------
  const mainBase = [0, 1.3, 0.0];
  const main = addMast(mb, mainBase, 9.6, [0.038, 0.012], 0.34, 0.19, true, 11);
  const foreBase = [0, 1.85, -6.3];
  const fore = addMast(mb, foreBase, 5.1, [0.06, -0.06], 0.3, 0.21, true, 21);
  const mizzenBase = [0, 1.95, 6.5];
  const mizzen = addMast(mb, mizzenBase, 9.2, [-0.035, 0.08], 0.26, 0.15, false, 31);

  // Main yard + crow's nest
  const yardMainY = main.base[1] + 6.9;
  addCylinder(mb, [-3.6, yardMainY, 0.08], [3.6, yardMainY + 0.28, 0.08], 0.14, 0.11, 7, WOOD_MID, P(0, 0.6, 0.07));
  const nestY = main.base[1] + 8.15;
  addCylinder(mb, [0, nestY, 0], [0, nestY + 0.22, 0], 1.05, 1.0, 10, WOOD_DARK, P(0, 0.55, 0.06));
  for (const s of [0, 1, 2, 3, 4, 5]) {
    const a = (s / 6) * TAU;
    addCylinder(mb, [Math.cos(a) * 0.95, nestY + 0.12, Math.sin(a) * 0.95], [Math.cos(a) * 0.88, nestY + 0.85, Math.sin(a) * 0.88], 0.045, 0.035, 4, WOOD_MID, P(0, 0.55, 0.06));
  }
  {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * TAU;
      pts.push([Math.cos(a) * 0.9, nestY + 0.85, Math.sin(a) * 0.9]);
    }
    addTube(mb, pts, pts.map(() => 0.055), 5, WOOD_LIGHT, P(0, 0.55, 0.07));
  }

  // Fore yard
  const yardForeY = fore.base[1] + 3.45;
  addCylinder(mb, [-2.5, yardForeY, -6.36], [2.7, yardForeY + 0.32, -6.42], 0.12, 0.09, 7, WOOD_MID, P(0, 0.6, 0.07));
  // Mizzen yard
  const yardMizY = mizzen.base[1] + 4.7;
  addCylinder(mb, [-2.1, yardMizY, 6.52], [2.2, yardMizY + 0.35, 6.46], 0.11, 0.08, 7, WOOD_MID, P(0, 0.6, 0.07));

  // Sails (jagged, torn, gently moving)
  addSail(mb, 0, yardMainY - 0.05, -0.22, 6.9, [4.8, 4.1, 5.7, 5.0, 3.2, 5.5, 4.4, 2.9, 3.9, 1.8], 101, 0.46, 0.72, [[2, 3], [5, 4], [7, 1]], 0.95);
  addSail(mb, 0.1, yardForeY - 0.03, -6.62, 5.0, [2.2, 2.5, 1.2, 2.3, 1.5, 0.9, 2.0, 1.3, 2.2, 0.85], 202, 0.32, 0.44, [[1, 2], [4, 3], [7, 2]], 0.85);
  addSail(mb, 0.05, yardMizY - 0.03, 6.28, 4.0, [3.1, 2.7, 3.4, 2.8, 1.9, 2.8, 1.5, 2.2, 1.1], 303, 0.32, 0.36, [[2, 2], [5, 3]], 0.72);

  // Faded pennant on the mizzen
  {
    const top = mizzen.top;
    const ptsX = [], rows = [[0, 0], [0.6, 0.28], [1.1, 0.4], [1.7, 0.2], [2.1, 0.02]];
    const g = [];
    for (let i = 0; i < rows.length; i++) {
      const [dx, drop] = rows[i];
      const hh = 0.55 * (1 - i / rows.length * 0.6);
      const col = cmix([0.62, 0.2, 0.2], [0.42, 0.3, 0.28], i / (rows.length - 1));
      const a = mb.addRaw([top[0] + dx, top[1] + 0.35 - drop, top[2] - 0.05], [0, 0, 1], col, P(0, 0.3, 0.05, 0.05 + 0.28 * i / rows.length));
      const b = mb.addRaw([top[0] + dx, top[1] + 0.35 - drop - hh, top[2] - 0.05], [0, 0, 1], col, P(0, 0.3, 0.05, 0.05 + 0.3 * i / rows.length));
      g.push([a, b]);
    }
    for (let i = 0; i < g.length - 1; i++) mb.quad(g[i][0], g[i][1], g[i + 1][1], g[i + 1][0]);
  }

  // ---- Bowsprit -------------------------------------------------------------
  const bowspritBase = [0, 2.75, -10.0], bowspritTip = [0, 4.85, -17.4];
  addCylinder(mb, bowspritBase, bowspritTip, 0.25, 0.06, 8, WOOD_MID, P(0, 0.6, 0.07));
  addSphere(mb, bowspritTip, 0.12, WOOD_LIGHT, P(0, 0.6, 0.08), { segsU: 7, segsV: 5 });

  // ---- Rigging --------------------------------------------------------------
  const foreTop = fore.top, mainTop = main.top, mizTop = mizzen.top;
  addRope(mb, [mainTop[0], mainTop[1] - 0.7, mainTop[2]], [bowspritTip[0], bowspritTip[1] + 0.1, bowspritTip[2] + 0.8], 1.0, 0.04);
  addRope(mb, [foreTop[0], foreTop[1], foreTop[2]], [bowspritTip[0], bowspritTip[1] + 0.1, bowspritTip[2] + 0.5], 0.4, 0.035);
  addRope(mb, [mainTop[0], mainTop[1] - 0.5, mainTop[2]], [mizTop[0] + 0.2, mizTop[1] + 0.4, mizTop[2] + 0.5], 0.7, 0.04);
  addRope(mb, [mizTop[0], mizTop[1] - 0.3, mizTop[2]], [0, 4.55, 10.4], 0.4, 0.035);
  addRope(mb, [mainTop[0], mainTop[1] - 1.0, mainTop[2]], [0, 4.3, -10.6], 0.8, 0.035);
  for (const side of [-1, 1]) {
    for (const dz of [-1.05, 0, 1.0]) {
      const gz = 1.4 + dz;
      const gp = shipHullPoint(side, gz);
      addRope(mb, [mainTop[0] + side * 0.2, mainTop[1] - 2.0, mainTop[2]], [gp[0] + side * 0.12, gp[1] + 0.1, gp[2]], 0.12, 0.032);
      const fz = -6.3 + dz * 0.8;
      const fp = shipHullPoint(side, fz);
      addRope(mb, [foreTop[0] + side * 0.16, foreTop[1] - 1.2, foreTop[2]], [fp[0] + side * 0.1, fp[1] + 0.1, fp[2]], 0.1, 0.03);
    }
  }

  // ---- Stern lantern --------------------------------------------------------
  const lanternLocal = [0, 5.05, 11.1];
  addCylinder(mb, [0, 4.2, 10.9], [0, 4.72, 11.1], 0.09, 0.07, 6, WOOD_DARK, P(0, 0.5, 0.08));
  addBox(mb, lanternLocal, [0.2, 0.27, 0.2], [1.0, 0.72, 0.36], P(1.65, 0, 0.1));
  addBox(mb, [lanternLocal[0], lanternLocal[1] + 0.33, lanternLocal[2]], [0.28, 0.07, 0.28], WOOD_DARK, P(0, 0.4, 0.1));
  addBox(mb, [lanternLocal[0], lanternLocal[1] - 0.32, lanternLocal[2]], [0.27, 0.07, 0.27], WOOD_DARK, P(0, 0.4, 0.1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addCylinder(mb, [lanternLocal[0] + sx * 0.2, lanternLocal[1] - 0.3, lanternLocal[2] + sz * 0.2],
      [lanternLocal[0] + sx * 0.2, lanternLocal[1] + 0.3, lanternLocal[2] + sz * 0.2], 0.03, 0.03, 4, WOOD_DARK, P(0, 0.4, 0.1));
  }
  SHIP.lanternWorld = m4transformPoint(M, lanternLocal);

  // Collision spheres in world space for free-swim
  for (let z = -9.6; z <= 9.8; z += 1.4) {
    const hb = shipHalfBeam(z);
    const cy = lerp(shipKeel(z), shipGun(z), 0.72);
    SHIP.colliders.push({ c: m4transformPoint(M, [0, cy - 0.5, z]), r: Math.max(1.0, hb * 0.86 + 0.2) * SHIP_SCALE });
  }
  for (const z of [6.8, 8.2, 9.6]) SHIP.colliders.push({ c: m4transformPoint(M, [0, 3.3, z]), r: 2.3 * SHIP_SCALE });
  for (let k = 0; k < 4; k++) {
    const y = 2 + k * 2.2;
    SHIP.colliders.push({ c: m4transformPoint(M, [mainBase[0] + 0.038 * (y - 1.3), y, 0]), r: 0.62 * SHIP_SCALE });
  }
  SHIP.colliders.push({ c: m4transformPoint(M, [foreTop[0], foreTop[1] - 1.2, foreTop[2]]), r: 0.7 * SHIP_SCALE });

  // ---- Debris field (world space) -------------------------------------------
  mb.setTransform(null);
  const plankSpots = [
    [7.6, -4.6, 0.7, 2.2, 0.65, [0.7, 0.12, 0.2]],
    [9.4, -6.2, -0.9, 1.7, 0.8, [-0.1, 0.35, 0.12]],
    [-16.2, -13.0, -0.3, 2.5, 0.75, [0.18, 0.55, -0.25]],
    [11.8, -14.8, 0.3, 1.9, 0.6, [-0.15, 0.9, 0.2]],
    [-11.6, -6.8, 1.0, 1.5, 0.9, [0.35, 0.15, -0.1]],
  ];
  for (const [x, z, yaw, len, pitch, rot] of plankSpots) {
    const y = heightAt(x, z) + 0.16 + Math.abs(Math.sin(pitch)) * 0.3;
    const col = cjitter(cmix(WOOD_MID, ALGAE_GREEN, 0.25 + rng() * 0.3), rng, 0.15);
    addBox(mb, [x, y, z], [len * 0.5, 0.07, 0.19], col, P(0, 0.8, 0.07), [rot[0], yaw, rot[2]]);
  }
  // barrels
  for (const [x, z, yaw] of [[6.4, -2.6, 0.5], [7.3, -2.1, -0.3]]) {
    const y = heightAt(x, z) + 0.42;
    const M2 = m4mul(m4translate(x, y, z), m4mul(m4rotY(yaw), m4rotZ(PI / 2)));
    mb.setTransform(M2);
    addCylinder(mb, [0, -0.55, 0], [0, 0.55, 0], 0.4, 0.36, 10, [0.36, 0.25, 0.15], P(0, 0.75, 0.07));
    addCylinder(mb, [0, -0.5, 0], [0, -0.4, 0], 0.425, 0.425, 10, [0.17, 0.18, 0.19], P(0, 0.6, 0.2), { caps: false });
    addCylinder(mb, [0, 0.4, 0], [0, 0.5, 0], 0.405, 0.405, 10, [0.17, 0.18, 0.19], P(0, 0.6, 0.2), { caps: false });
    mb.setTransform(null);
  }
  // anchor
  {
    const ax = 9.2, az = -4.6;
    mb.setTransform(m4mul(m4translate(ax, heightAt(ax, az) + 0.36, az), m4mul(m4rotY(-0.75), m4rotX(0.1))));
    const iron = [0.19, 0.23, 0.26];
    const pArm = P(0, 0.5, 0.38);
    // ring
    {
      const pts = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * TAU; pts.push([0.1 + Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3]); }
      addTube(mb, pts, pts.map(() => 0.065), 5, iron, pArm);
    }
    addCylinder(mb, [0.35, 0.1, 0], [2.7, 0.16, 0], 0.1, 0.13, 7, iron, pArm);
    addCylinder(mb, [0.7, 0.22, -0.85], [0.7, 0.22, 0.85], 0.075, 0.075, 6, iron, pArm);
    addSphere(mb, [0.7, 0.22, -0.92], 0.13, iron, pArm, { segsU: 7, segsV: 5 });
    addSphere(mb, [0.7, 0.22, 0.92], 0.13, iron, pArm, { segsU: 7, segsV: 5 });
    for (const s of [-1, 1]) {
      const pts = [
        [2.7, 0.16, 0], [2.82, 0.24, s * 0.5], [2.65, 0.45, s * 0.95], [2.25, 0.72, s * 1.25], [1.9, 0.95, s * 1.38],
      ];
      addTube(mb, pts, [0.13, 0.125, 0.12, 0.1, 0.07], 6, iron, pArm);
      addDiamond(mb, [1.86, 1.02, s * 1.4], 0.32, 0.3, 0.09, iron, pArm);
    }
    mb.setTransform(null);
  }

  return mb.build(gl);
}
