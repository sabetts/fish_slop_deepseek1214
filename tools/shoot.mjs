// Capture review screenshots and run functional smoke tests against dist/index.html.
// Usage: node tools/shoot.mjs [--quick]
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'shots');
mkdirSync(outDir, { recursive: true });
const url = pathToFileURL(join(root, 'dist', 'index.html')).href;
const quick = process.argv.includes('--quick');

const issued = { errors: [], warnings: [], external: [], failed: [] };
const attachLogs = (page, label) => {
  page.on('console', (m) => {
    const t = m.type(), s = m.text();
    if (t === 'error') issued.errors.push(`[${label}] ${s}`);
    else if (t === 'warning' && !/GPU stall due to ReadPixels/.test(s)) issued.warnings.push(`[${label}] ${s}`);
  });
  page.on('pageerror', (e) => issued.errors.push(`[${label}] PAGEERROR ${e.message}`));
  page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) issued.external.push(u); });
  page.on('requestfailed', (r) => issued.failed.push(`${r.url()} ${r.failure()?.errorText || ''}`));
};

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'],
});

const report = { title: 'The Drowned Light — capture & smoke report', when: new Date().toISOString(), views: {}, checks: {}, issued };

async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' || (window.__dive && window.__dive.error), null, { timeout: 90000 });
  const boot = await page.evaluate(() => ({ ready: document.documentElement.dataset.ready === '1', error: (window.__dive && window.__dive.error) || null }));
  if (!boot.ready) throw new Error('Boot failed: ' + boot.error);
}

const shot = async (page, name, opts, viewName) => {
  if (opts.fresh) await page.evaluate(() => window.__dive.resetDiscoveries());
  const st = await page.evaluate(([n, o]) => window.__dive.setView(n, o), [viewName || name, opts]);
  await page.waitForTimeout(260);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  report.views[name] = {
    pos: st.pos.map((v) => +v.toFixed(2)), time: +st.time.toFixed(2), dark: +st.env.dark.toFixed(2),
    zone: st.zone, pois: st.pois, markersHidden: true,
  };
  console.log('shot', name);
};

// ───────────────────────── Desktop captures ─────────────────────────
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
attachLogs(page, 'desktop');
await page.goto(url, { waitUntil: 'load' });
await waitReady(page);
await page.evaluate(() => { window.__dive.freeze(true); window.__dive.disableAdaptive(); });
await page.waitForTimeout(500);
await page.screenshot({ path: join(outDir, 'title.png') });
console.log('shot title');

const VIEWS = [
  ['spawn', { markFound: [] }],
  ['wreck', { markFound: ['wreck'] }],
  ['fish', { markFound: ['wreck'] }],
  ['kelp', { markFound: ['wreck', 'kelp'] }],
  ['shark', { markFound: ['wreck', 'kelp'] }],
  ['cavemouth', { markFound: ['wreck', 'kelp'] }],
  ['cave', { markFound: ['wreck', 'kelp', 'cave'] }],
  ['cavepool', { markFound: ['wreck', 'kelp'] }],
  ['overview', { markFound: [], fresh: true }],
  ['surface', { markFound: ['wreck', 'kelp'] }],
];
for (const [name, opts] of VIEWS) {
  if (quick && !['spawn', 'wreck', 'kelp', 'cave'].includes(name)) continue;
  await shot(page, name, opts);
}
// Discovery banner state
await page.evaluate(() => { window.__dive.resetDiscoveries(); });
await shot(page, 'cave-discovery', { banner: true, markFound: ['wreck', 'kelp'] }, 'cavepool');
await page.evaluate(() => { window.__dive.resetDiscoveries(); window.__dive.setView('spawn', { markFound: ['wreck'] }); });

report.checks.collisions = await page.evaluate(() => window.__dive.checkCollisions());
report.checks.sharkRoute = await page.evaluate(() => window.__dive.verify());
const ds = await page.evaluate(() => window.__dive.state());
report.stats = {
  worldTris: ds.worldTris, worldMeshes: ds.worldMeshes, fish: ds.fishCount, kelp: ds.kelpCount,
  glows: ds.glowCount, lights: ds.lightCount, bubbles: ds.bubbles, res: ds.res, glError: ds.glError,
};
delete report.checks.sharkRoute.discovered;
console.log('collisions', JSON.stringify(report.checks.collisions));
console.log('sharkRoute', JSON.stringify(report.checks.sharkRoute));

// ───────────────────────── Mobile captures ─────────────────────────
if (!quick) {
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  attachLogs(mp, 'mobile');
  await mp.goto(url, { waitUntil: 'load' });
  await waitReady(mp);
  await mp.evaluate(() => { window.__dive.freeze(true); window.__dive.disableAdaptive(); });
  await mp.waitForTimeout(500);
  await mp.screenshot({ path: join(outDir, 'mobile-title.png') });
  console.log('shot mobile-title');
  const mst = await mp.evaluate(() => window.__dive.setView('spawn', { markFound: [] }));
  await mp.waitForTimeout(260);
  await mp.screenshot({ path: join(outDir, 'mobile-spawn.png') });
  report.views['mobile-spawn'] = { pos: mst.pos, zone: mst.zone, touch: mst.touchUI };
  console.log('shot mobile-spawn');
  await mctx.close();
}

// ───────────────────────── Functional smoke tests ─────────────────────────
const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const tp = await tctx.newPage();
attachLogs(tp, 'smoke');
await tp.goto(url, { waitUntil: 'load' });
await waitReady(tp);
const checks = report.checks;
// real start flow
await tp.click('#btn-start');
await tp.waitForTimeout(250);
checks.startFlow = await tp.evaluate(() => {
  const titleLeaving = document.getElementById('title').classList.contains('is-leaving');
  const hudVisible = !document.getElementById('hud').classList.contains('is-hidden');
  const started = window.__dive.state().started;
  return { pass: titleLeaving && hudVisible && started, titleLeaving, hudVisible, audioLabel: document.getElementById('btn-audio').textContent, started };
});
await tp.evaluate(() => { window.__dive.freeze(true); window.__dive.setRenderScale(0.5); });
const s0 = await tp.evaluate(() => window.__dive.state());
await tp.keyboard.down('KeyW');
await tp.evaluate(() => window.__dive.step(1.2));
await tp.keyboard.up('KeyW');
const s1 = await tp.evaluate(() => window.__dive.state());
checks.swimForward = { pass: Math.hypot(s1.pos[0] - s0.pos[0], s1.pos[2] - s0.pos[2]) > 3.0, moved: +Math.hypot(s1.pos[0] - s0.pos[0], s1.pos[2] - s0.pos[2]).toFixed(2), y: +s1.pos[1].toFixed(2) };
await tp.keyboard.down('Space');
await tp.evaluate(() => window.__dive.step(0.6));
await tp.keyboard.up('Space');
const s2 = await tp.evaluate(() => window.__dive.state());
checks.rise = { pass: s2.pos[1] - s1.pos[1] > 0.7, dy: +(s2.pos[1] - s1.pos[1]).toFixed(2) };
const sl = await tp.evaluate(() => { window.__dive.look(420, 60); return window.__dive.step(0.15); });
checks.look = { pass: Math.abs(sl.yaw - s2.yaw) > 0.3 && sl.pitch < s2.pitch, dyaw: +(sl.yaw - s2.yaw).toFixed(3), dpitch: +(sl.pitch - s2.pitch).toFixed(3) };
// reset button
await tp.evaluate(() => document.getElementById('btn-reset').click());
const sr = await tp.evaluate(() => window.__dive.step(0.05));
checks.reset = { pass: Math.hypot(sr.pos[0] - 1, sr.pos[2] - 24) < 0.3 && Math.abs(sr.pos[1] - 10.2) < 0.4, pos: sr.pos.map((v) => +v.toFixed(2)) };
// audio toggle
checks.audioToggle = await tp.evaluate(() => {
  const b = document.getElementById('btn-audio');
  const before = b.textContent; b.click(); const off = b.textContent; b.click(); const on = b.textContent;
  return { pass: before === 'Sound on' && off === 'Sound off' && on === 'Sound on', before, off, on };
});
// visit all POIs by teleport (discovery logic)
const discovered = [];
for (const [pos, name] of [[[-5.5, 5.5, -3], 'wreck'], [[-36, 6.0, 12], 'kelp'], [[33.0, 5.2, -31.0], 'cave']]) {
  const st = await tp.evaluate((p) => { window.__dive.teleport(p, 0, 0); return window.__dive.step(0.1); }, pos);
  discovered.push({ name, found: st.pois.find((p) => p.id === name).found, banner: st.bannerVisible, zone: st.zone });
}
checks.poiDiscovery = { pass: discovered.every((d) => d.found), discovered };
// boost bubbles & movement with Shift
const sb0 = await tp.evaluate(() => { window.__dive.teleport([0, 8.6, 18.5], 0.04, -0.2); return window.__dive.step(0.05); });
await tp.keyboard.down('ShiftLeft'); await tp.keyboard.down('KeyW');
const sb1 = await tp.evaluate(() => window.__dive.step(1.0));
await tp.keyboard.up('KeyW'); await tp.keyboard.up('ShiftLeft');
checks.boost = { pass: Math.hypot(sb1.pos[0] - sb0.pos[0], sb1.pos[2] - sb0.pos[2]) > 6.5, moved: +Math.hypot(sb1.pos[0] - sb0.pos[0], sb1.pos[2] - sb0.pos[2]).toFixed(2), bubbles: sb1.bubbles };
checks.glError = await tp.evaluate(() => window.__dive.gl().getError());
await tctx.close();

// ───────────────────────── Verdict ─────────────────────────
report.checks.collisionsAllPass = checks.collisions.every((c) => c.pass);
report.checks.sharkRouteAllInside = checks.sharkRoute.totalSamples > 0 && checks.sharkRoute.allSamplesInside === checks.sharkRoute.totalSamples && checks.sharkRoute.caveMaxDist < 0.6;
const passList = ['startFlow', 'swimForward', 'rise', 'look', 'reset', 'audioToggle', 'poiDiscovery', 'boost'];
report.checks.functionalPass = passList.every((k) => checks[k] && checks[k].pass) && checks.collisionsAllPass && checks.sharkRouteAllInside && checks.glError === 0;
report.verdict = {
  errors: issued.errors.length, externalRequests: issued.external.length, failedRequests: issued.failed.length,
  warnings: issued.warnings.length, functionalPass: report.checks.functionalPass,
};
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log('VERDICT', JSON.stringify(report.verdict));
if (issued.errors.length) console.log('ERRORS:\n' + issued.errors.join('\n'));
if (issued.external.length) console.log('EXTERNAL:\n' + issued.external.join('\n'));
await browser.close();
process.exit(report.verdict.functionalPass && issued.errors.length === 0 && issued.external.length === 0 ? 0 : 1);
