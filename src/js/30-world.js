// ---------------------------------------------------------------------------
// World layout, seabed terrain and scattered reef decor
// ---------------------------------------------------------------------------
const SURFACE_Y = 22.0;
const WORLD_RADIUS = 70;
const SPAWN = { pos: [1.0, 10.2, 24.0], yaw: 0.05, pitch: -0.155 };

const POIS = [
  { id: 'wreck', num: '01', name: 'The Meridian', sub: 'Wreck of a lost galleon', center: [-3.5, 6.4, -10.0], radius: 21, markerY: 9.0 },
  { id: 'kelp', num: '02', name: 'Kelp Cathedral', sub: 'A forest in the tide', center: [-38.0, 6.0, 8.0], radius: 18, markerY: 7.5 },
  { id: 'cave', num: '03', name: 'Luminous Grotto', sub: 'A cave lit from within', center: [35.5, 5.4, -35.5], radius: 12, markerY: 5.8 },
];

// 2D footprint of the cave passage, used by terrain decor to keep the approach clear.
const CAVE_PATH_2D = [[21.0, -12.0], [25.0, -17.0], [28.5, -22.0], [31.0, -27.0], [33.5, -32.0], [35.5, -36.0], [35.5, -40.5]];
function cavePathDist2D(x, z) {
  let best = 1e9;
  for (let i = 0; i < CAVE_PATH_2D.length - 1; i++) {
    const a = CAVE_PATH_2D[i], b = CAVE_PATH_2D[i + 1];
    const d = pointSegDist2D(x, z, a[0], a[1], b[0], b[1]).d;
    if (d < best) best = d;
  }
  return best;
}

function heightAt(x, z) {
  let h = 0.25 + 1.05 * Math.sin(x * 0.065 + 0.4) * Math.cos(z * 0.058 - 0.3)
    + 0.45 * Math.sin(x * 0.14 + z * 0.11 + 1.7) + 0.22 * Math.cos(x * 0.26 - z * 0.19);
  h += 1.7 * Math.exp(-(((x + 38) ** 2 + (z - 8) ** 2) / (2 * 18 * 18)));
  const dw = Math.hypot(x + 3.5, z + 10);
  h = lerp(h, 0.28, Math.exp(-(dw * dw) / (2 * 15 * 15)) * 0.92);
  // soft corridor between spawn and wreck, and between wreck and cave mouth
  const ds = Math.hypot(x, z - 14);
  h = lerp(h, 0.3, Math.exp(-(ds * ds) / (2 * 9 * 9)) * 0.6);
  const r = Math.hypot(x, z);
  h += smoothstep(66, 96, r) * 1.4;
  return h;
}

const SAND_A = [0.68, 0.62, 0.47];
const SAND_B = [0.53, 0.49, 0.39];
const ROCK_A = [0.34, 0.38, 0.40];
const ROCK_B = [0.21, 0.25, 0.29];

function terrainColor(x, z, y, slope, rng) {
  const n = fbm2(x * 0.08 + 3.1, z * 0.08 - 1.7, 3);
  const ripple = Math.sin(x * 1.3 + z * 0.4 + n * 7.0) * 0.5 + 0.5;
  let c = cmix(SAND_A, SAND_B, clamp(n * 0.75 + ripple * 0.2, 0, 1));
  c = cscale(c, 0.96 + ripple * 0.07);
  // darker, cooler sand near the cave approach and below the kelp canopy
  const dc = cavePathDist2D(x, z);
  c = cmix(c, [0.12, 0.13, 0.15], (1 - smoothstep(2.5, 9.0, dc)) * 0.9);
  const dk = Math.hypot(x + 38, z - 8);
  c = cmix(c, [0.56, 0.58, 0.45], (1 - smoothstep(4, 22, dk)) * 0.45);
  const rockMix = clamp(smoothstep(0.22, 0.55, slope) + smoothstep(2.6, 5.0, y) * 0.7, 0, 1);
  c = cmix(c, cmix(ROCK_A, ROCK_B, fbm2(x * 0.2, z * 0.2, 2)), rockMix);
  return c;
}

function buildTerrain(gl) {
  const mb = new MeshBuilder();
  const N = 132, HALF = 102;
  const eps = 0.65;
  const prm = P(0, 1.0, 0.05);
  const grid = [];
  for (let iz = 0; iz <= N; iz++) {
    const row = [];
    for (let ix = 0; ix <= N; ix++) {
      const x = -HALF + (ix / N) * HALF * 2;
      const z = -HALF + (iz / N) * HALF * 2;
      const y = heightAt(x, z);
      const dx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (2 * eps);
      const dz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (2 * eps);
      const n = vnorm([-dx, 1, -dz]);
      const slope = Math.hypot(dx, dz);
      const col = terrainColor(x, z, y, slope, null);
      row.push(mb.addRaw([x, y, z], n, col, prm));
    }
    grid.push(row);
  }
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      mb.quad(grid[iz][ix], grid[iz + 1][ix], grid[iz + 1][ix + 1], grid[iz][ix + 1]);
    }
  }
  return mb.build(gl);
}

function rockColorFn(seed) {
  return (dir, n1) => {
    let c = cmix(ROCK_B, ROCK_A, clamp(n1 * 1.3 - 0.1, 0, 1));
    const moss = smoothstep(0.25, 0.85, dir[1] * 0.5 + 0.5) * (0.35 + 0.4 * hash3(dir[0] * 3 + seed, dir[1] * 3, dir[2] * 3));
    c = cmix(c, [0.25, 0.36, 0.3], moss * 0.55);
    return c;
  };
}

function isClearOfPOIs(x, z, pad) {
  if (Math.hypot(x - SPAWN.pos[0], z - SPAWN.pos[2]) < pad + 2) return false;
  if (Math.hypot(x + 3.5, z + 10) < 15 + pad) return false;
  if (cavePathDist2D(x, z) < 7.5 + pad) return false;
  return true;
}

function addCoralCluster(mb, base, height, radius, color, seed, branches = 4) {
  const rng = mulberry32(seed);
  const y0 = heightAt(base[0], base[2]) - 0.15;
  addBlob(mb, [base[0], y0 + radius * 0.3, base[2]], radius * 1.7, [0.32, 0.34, 0.35], P(0, 0.8, 0.05), seed + 3, {
    segsU: 9, segsV: 6, scale: [1, 0.55, 1], rough: 0.3, freq: 1.8, colorFn: rockColorFn(seed),
  });
  for (let b = 0; b < branches; b++) {
    const ang = (b / branches) * TAU + rng() * 0.9;
    const lean = 0.45 + rng() * 0.7;
    const h = height * (0.55 + rng() * 0.55);
    const segs = 6;
    const pts = [], rad = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const curve = Math.sin(t * PI * 0.75) * lean * h;
      pts.push([base[0] + Math.cos(ang) * curve + Math.sin(t * 5 + b) * 0.08,
                y0 + t * h,
                base[2] + Math.sin(ang) * curve + Math.cos(t * 4 + b) * 0.08]);
      rad.push(lerp(0.2, 0.05, t) * (radius / 0.9) * (0.85 + rng() * 0.25));
    }
    mb.setTransform(null);
    addTube(mb, pts, rad, 5, color, P(0, 0.7, 0.08), {
      colorB: cmix(color, [0.98, 0.92, 0.86], 0.5), pB: P(0.32, 0.7, 0.1, 0),
    });
    const tipP = pts[segs];
    addSphere(mb, tipP, 0.12 * (radius / 0.9) * (0.85 + rng() * 0.3), cmix(color, [1, 0.96, 0.9], 0.45), P(0.35, 0.6, 0.12, 0), { segsU: 7, segsV: 5 });
    // side twigs
    const twigs = 2 + ((rng() * 2) | 0);
    for (let w = 0; w < twigs; w++) {
      const at = 0.35 + rng() * 0.45;
      const ang2 = ang + (rng() - 0.5) * 2.4;
      const len = h * (0.2 + rng() * 0.22);
      const p0 = [base[0] + Math.cos(ang) * Math.sin(at * PI * 0.75) * lean * h, y0 + at * h, base[2] + Math.sin(ang) * Math.sin(at * PI * 0.75) * lean * h];
      const p1 = [p0[0] + Math.cos(ang2) * len * 0.55, p0[1] + len * 0.65, p0[2] + Math.sin(ang2) * len * 0.55];
      const p2 = [p0[0] + Math.cos(ang2) * len, p0[1] + len, p0[2] + Math.sin(ang2) * len];
      addTube(mb, [p0, p1, p2], [0.085 * radius / 0.9, 0.065 * radius / 0.9, 0.03], 4, color, P(0, 0.6, 0.08), {
        colorB: cmix(color, [0.98, 0.9, 0.84], 0.6), pB: P(0.35, 0.6, 0.1, 0),
      });
      addSphere(mb, p2, 0.085 * (radius / 0.9), cmix(color, [1, 0.95, 0.88], 0.5), P(0.3, 0.55, 0.12, 0), { segsU: 6, segsV: 4 });
    }
  }
}

function buildDecor(gl) {
  const mb = new MeshBuilder();
  const rng = mulberry32(90210);

  // Rocks scattered over the shelf
  let placed = 0, tries = 0;
  while (placed < 125 && tries < 900) {
    tries++;
    const ang = rng() * TAU, rad = 8 + Math.sqrt(rng()) * 62;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    const big = rng() < 0.25;
    const r = big ? 1.4 + rng() * 1.4 : 0.35 + rng() * 0.9;
    if (!isClearOfPOIs(x, z, r + 0.5)) continue;
    if (Math.hypot(x - 35.5, z + 35) < 15) continue;
    const y = heightAt(x, z);
    addBlob(mb, [x, y + r * 0.22, z], r, [0.4, 0.43, 0.45], P(0, 0.85, 0.06), rng() * 100 + 1, {
      segsU: big ? 14 : 10, segsV: big ? 10 : 7, scale: [1 + rng() * 0.4, 0.55 + rng() * 0.35, 1 + rng() * 0.3],
      rough: 0.42, freq: 1.6 + rng(), colorFn: rockColorFn(rng() * 50),
    });
    placed++;
  }

  // Coral gardens: mostly a ring around the wreck and the mouth of the cave
  const coralCols = [[0.88, 0.36, 0.48], [0.92, 0.45, 0.28], [0.58, 0.38, 0.82], [0.22, 0.68, 0.64], [0.82, 0.3, 0.52], [0.86, 0.5, 0.34]];
  const coralSpots = [
    [10.5, -3.5], [-9.5, -15], [8.5, -18.5], [-12.5, -5.5], [3.5, -21.5], [12, 2.5], [-6.5, 1.5],
    [17.5, -9.5], [15.5, -16], [25.5, -8.5], [20.5, -5.5],
    [-24, 14], [-28, 2], [-45, 22], [-52, 6], [-34, -4.5], [-48, -4],
    [-18, 22], [14, 18], [26, 6], [-21, -12], [32, 3],
  ];
  const inShipFootprint = (x, z, margin) => {
    const dx = x - SHIP.pos[0], dz = z - SHIP.pos[2];
    const c = Math.cos(SHIP.yaw), sn = Math.sin(SHIP.yaw);
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    return Math.abs(lx) < 4.8 + margin && lz > -15.8 - margin && lz < 15.5 + margin;
  };
  for (let i = 0; i < coralSpots.length; i++) {
    const [x, z] = coralSpots[i];
    if (inShipFootprint(x, z, 0.8)) continue;
    const col = coralCols[i % coralCols.length];
    addCoralCluster(mb, [x, 0, z], 1.3 + rng() * 1.5, 0.75 + rng() * 0.45, col, 500 + i * 17, 3 + ((rng() * 3) | 0));
  }

  // Fan worms / anemone patches: tiny clusters of bright tube tips near coral spots
  for (let i = 0; i < 26; i++) {
    const [cx, cz] = coralSpots[i % coralSpots.length];
    const ang = rng() * TAU, rr = 1.6 + rng() * 2.6;
    const x = cx + Math.cos(ang) * rr, z = cz + Math.sin(ang) * rr;
    if (inShipFootprint(x, z, 0.2)) continue;
    const y = heightAt(x, z);
    const col = cmix(coralCols[(i * 3) % coralCols.length], [1, 1, 0.9], 0.25);
    const n = 3 + ((rng() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const a = rng() * TAU, h = 0.25 + rng() * 0.45;
      const bx = x + Math.cos(a) * rng() * 0.35, bz = z + Math.sin(a) * rng() * 0.35;
      addTube(mb, [[bx, y - 0.05, bz], [bx + Math.cos(a) * 0.12, y + h * 0.6, bz + Math.sin(a) * 0.12], [bx + Math.cos(a) * 0.2, y + h, bz + Math.sin(a) * 0.2]],
        [0.055, 0.05, 0.075], 5, col, P(0.08, 0.6, 0.1), { colorB: cmix(col, [1, 0.98, 0.9], 0.6), pB: P(0.55, 0.6, 0.1, 0) });
    }
  }

  // Pebbles and shell fragments
  for (let i = 0; i < 180; i++) {
    const ang = rng() * TAU, rad = 4 + Math.sqrt(rng()) * 58;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    if (cavePathDist2D(x, z) < 4.5) continue;
    const y = heightAt(x, z);
    const r = 0.08 + rng() * 0.2;
    const col = rng() < 0.25 ? [0.88, 0.82, 0.72] : cmix([0.45, 0.47, 0.47], [0.66, 0.6, 0.5], rng());
    addBlob(mb, [x, y + r * 0.25, z], r, col, P(0, 0.9, 0.08), rng() * 100, {
      segsU: 7, segsV: 5, scale: [1.2, 0.55, 1], rough: 0.25, freq: 2.2,
    });
  }

  return mb.build(gl);
}
