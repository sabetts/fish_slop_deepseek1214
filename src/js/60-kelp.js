// ---------------------------------------------------------------------------
// Kelp Cathedral: instanced kelp ribbons animated entirely on the GPU
// ---------------------------------------------------------------------------
const KELP = { count: 0, mesh: null, instBuf: null, gl: null, stride: 48 };

function buildKelpBaseMesh(gl) {
  const mb = new MeshBuilder();
  const segs = 12;
  const prm = P(0.0, 0.0, 0.0, 0.0);
  for (const frond of [0, -1, 1, 2]) {
    const rows = [];
    for (let j = 0; j <= segs; j++) {
      const v = j / segs;
      rows.push([
        mb.addRaw([-1, v, frond], [0, 0, 1], [1, 1, 1], prm),
        mb.addRaw([1, v, frond], [0, 0, 1], [1, 1, 1], prm),
      ]);
    }
    for (let j = 0; j < segs; j++) mb.quad(rows[j][0], rows[j][1], rows[j + 1][1], rows[j + 1][0]);
  }
  return mb.build(gl);
}

function kelpLaneX(z) {
  return -38 + Math.sin(z * 0.16) * 2.5;
}

function initKelp(gl) {
  const rng = mulberry32(31337);
  const list = [];
  const tints = [
    [0.36, 0.42, 0.16], [0.3, 0.38, 0.15], [0.44, 0.44, 0.18], [0.34, 0.4, 0.17],
    [0.5, 0.46, 0.2], [0.27, 0.36, 0.16], [0.42, 0.38, 0.14], [0.4, 0.45, 0.22],
  ];
  const add = (x, z, hMin, hMax, bendX, bendZ) => {
    const t = tints[(rng() * tints.length) | 0];
    list.push({
      base: [x, heightAt(x, z) - 0.28, z],
      height: lerp(hMin, hMax, rng()),
      width: 0.22 + rng() * 0.24,
      phase: rng() * TAU,
      yaw: rng() * TAU,
      tint: cjitter(t, rng, 0.14),
      bend: [(bendX === undefined ? (rng() - 0.5) * 0.1 : bendX), (bendZ === undefined ? (rng() - 0.5) * 0.1 : bendZ)],
    });
  };

  // Main forest: an elliptical grove centred at (-38, 8)
  let guard = 0;
  while (list.length < 352 && guard++ < 9000) {
    const a = rng() * TAU, rr = Math.sqrt(rng());
    const x = -38 + Math.cos(a) * rr * 19.5, z = 8 + Math.sin(a) * rr * 16.5;
    // keep a loose meandering clearing so a diver can weave through
    const lane = Math.abs(x - kelpLaneX(z));
    if (lane < 4.9) continue;
    if (cavePathDist2D(x, z) < 6) continue;
    const edge = rr;
    add(x, z, lerp(7.5, 13.8, edge), lerp(11.0, 16.5, edge), undefined, undefined);
  }
  // Outlying clusters toward the wreck and along the shelf
  for (let i = 0; i < 20; i++) {
    const x = -25 + (rng() - 0.5) * 13, z = 13 + (rng() - 0.5) * 13;
    add(x, z, 6.5, 12.5, undefined, undefined);
  }
  for (let i = 0; i < 16; i++) {
    const x = -27 + (rng() - 0.5) * 11, z = -4 + (rng() - 0.5) * 10;
    add(x, z, 6.0, 11.5, undefined, undefined);
  }
  KELP.count = list.length;
  const data = new Float32Array(list.length * 12);
  list.forEach((k, i) => {
    const o = i * 12;
    data[o] = k.base[0]; data[o + 1] = k.base[1]; data[o + 2] = k.base[2];
    data[o + 3] = k.height; data[o + 4] = k.width; data[o + 5] = k.phase; data[o + 6] = k.yaw;
    data[o + 7] = k.tint[0]; data[o + 8] = k.tint[1]; data[o + 9] = k.tint[2];
    data[o + 10] = k.bend[0]; data[o + 11] = k.bend[1];
  });
  KELP.mesh = buildKelpBaseMesh(gl);
  KELP.gl = gl;
  KELP.instBuf = gl.createBuffer();
  gl.bindVertexArray(KELP.mesh.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, KELP.instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = KELP.stride;
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 12); gl.vertexAttribDivisor(5, 1);
  gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, stride, 28); gl.vertexAttribDivisor(6, 1);
  gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 2, gl.FLOAT, false, stride, 40); gl.vertexAttribDivisor(7, 1);
  gl.bindVertexArray(null);
}

function drawKelp(gl, prog, proj, view, time) {
  gl.useProgram(prog.prog);
  prog.m4('uProj', proj).m4('uView', view).f('uTime', time);
  gl.bindVertexArray(KELP.mesh.vao);
  gl.drawElementsInstanced(gl.TRIANGLES, KELP.mesh.count, gl.UNSIGNED_INT, 0, KELP.count);
  gl.bindVertexArray(null);
}
