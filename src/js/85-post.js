// ---------------------------------------------------------------------------
// Programs, render targets and post-processing (bloom + underwater grade)
// ---------------------------------------------------------------------------
const POST = {
  quad: null,
  res: null,
  msaa: true,
  renderScale: 1.0,
  progs: {},
  gl: null,
};

function initRenderer(gl) {
  POST.gl = gl;
  POST.quad = makeFullscreenVAO(gl);
  POST.progs = {
    world: new GLProgram(gl, WORLD_VS, LIGHTING_FS, 'world'),
    fish: new GLProgram(gl, FISH_VS, LIGHTING_FS, 'fish'),
    kelp: new GLProgram(gl, KELP_VS, LIGHTING_FS, 'kelp'),
    shark: new GLProgram(gl, SHARK_VS, LIGHTING_FS, 'shark'),
    surface: new GLProgram(gl, SURFACE_VS, SURFACE_FS, 'surface'),
    glow: new GLProgram(gl, GLOW_VS, GLOW_FS, 'glow'),
    snow: new GLProgram(gl, SNOW_VS, SNOW_FS, 'snow'),
    bubble: new GLProgram(gl, BUBBLE_VS, BUBBLE_FS, 'bubble'),
    ray: new GLProgram(gl, RAY_VS, RAY_FS, 'ray'),
    bright: new GLProgram(gl, FS_TRI_VS, BRIGHT_FS, 'bright'),
    blur: new GLProgram(gl, FS_TRI_VS, BLUR_FS, 'blur'),
    composite: new GLProgram(gl, FS_TRI_VS, COMPOSITE_FS, 'composite'),
  };
  POST.maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
}

function freePostTargets(gl) {
  const r = POST.res;
  if (!r) return;
  for (const t of [r.msaa, r.scene, r.bloomA, r.bloomB]) {
    if (!t) continue;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.tex) gl.deleteTexture(t.tex);
    if (t.color) gl.deleteRenderbuffer(t.color);
    if (t.depth) gl.deleteRenderbuffer(t.depth);
  }
  POST.res = null;
}

function resizePost(gl, w, h) {
  w = Math.max(64, Math.floor(w)); h = Math.max(64, Math.floor(h));
  if (POST.res && POST.res.w === w && POST.res.h === h) return;
  freePostTargets(gl);
  const samples = POST.msaa ? POST.maxSamples : 0;
  const useMSAA = samples > 1;
  const r = { w, h, samples, useMSAA };
  try {
    if (useMSAA) r.msaa = makeMultisampleTarget(gl, w, h, samples);
    r.scene = makeTarget(gl, w, h, !useMSAA);
  } catch (err) {
    console.warn('MSAA target failed, falling back to single-sample', err);
    r.msaa = null; r.useMSAA = false;
    r.scene = makeTarget(gl, w, h, true);
  }
  const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
  r.bloomA = makeTarget(gl, bw, bh, false);
  r.bloomB = makeTarget(gl, bw, bh, false);
  POST.res = r;
}

function beginScene(gl, fogColor) {
  const r = POST.res;
  gl.bindFramebuffer(gl.FRAMEBUFFER, r.useMSAA ? r.msaa.fbo : r.scene.fbo);
  gl.viewport(0, 0, r.w, r.h);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
}

function resolveScene(gl) {
  const r = POST.res;
  if (!r.useMSAA) return;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r.msaa.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.scene.fbo);
  gl.blitFramebuffer(0, 0, r.w, r.h, 0, 0, r.w, r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

function runPost(gl, time, opts) {
  const r = POST.res, p = POST.progs;
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(POST.quad);
  const bw = r.bloomA.w, bh = r.bloomA.h;

  // Bright pass
  gl.bindFramebuffer(gl.FRAMEBUFFER, r.bloomA.fbo);
  gl.viewport(0, 0, bw, bh);
  p.bright.use();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, r.scene.tex);
  p.bright.i('uScene', 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // Blur: horizontal + vertical, twice with widening radius
  const blurPass = (src, dst, dx, dy) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, bw, bh);
    p.blur.use();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
    p.blur.i('uTex', 0);
    p.blur.v2('uDir', dx, dy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  blurPass(r.bloomA, r.bloomB, 1.0 / bw, 0);
  blurPass(r.bloomB, r.bloomA, 0, 1.0 / bh);
  blurPass(r.bloomA, r.bloomB, 1.7 / bw, 0);
  blurPass(r.bloomB, r.bloomA, 0, 1.7 / bh);

  // Composite to screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  p.composite.use();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, r.scene.tex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, r.bloomA.tex);
  p.composite.i('uScene', 0).i('uBloom', 1);
  p.composite.v2('uResolution', gl.drawingBufferWidth, gl.drawingBufferHeight);
  p.composite.f('uTime', time).f('uBloomStrength', opts.bloom).f('uCave', opts.cave).f('uExposure', opts.exposure);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
}
