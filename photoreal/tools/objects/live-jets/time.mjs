// Times stored flows on a real GPU, in the real engine: see README.md.
//   node tools/objects/live-jets/time.mjs [--size 3024x1890] [--frames 60] [--software]
// For each view it alternates the scene without its jets and with them, moves the camera a hair every frame so that
// every frame marches, and reports the median GPU time of the march (timestamp queries) and the difference.
import { look, open } from './shoot.mjs';

const arg = (name, or) => { const i = process.argv.indexOf('--' + name); return i < 0 ? or : process.argv[i + 1]; };
const [width, height] = arg('size', '3024x1890').split('x').map(Number), frames = Number(arg('frames', 60));
const software = process.argv.includes('--software');
const FOV = 40, focal = height / 2 / Math.tan(FOV * Math.PI / 360);
const s = await open({ gpu: !software, width, height, page: 'headless.html?closure=0' }); // no pages for a distant camera: every frame marches
const info = await s.page.evaluate(async () => { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); return { ...Object.fromEntries(['vendor', 'architecture', 'device', 'description'].map(k => [k, a?.info?.[k]])), timestamps: a?.features.has('timestamp-query') }; });
console.log('adapter', JSON.stringify(info), 'canvas', `${width}x${height}`);
if (!info.timestamps) { console.error('This adapter has no timestamp queries (in Chrome: chrome://flags/#enable-webgpu-developer-features). Nothing to time.'); await s.close(); process.exit(2); }

// Scene units a pc, from the engine's own scale; the jet stands in the disc, 8 kpc out.
const kpc = await s.page.evaluate(() => window.__galaxySession.state().params.kpcPerUnit ?? 0) || 4.2;
const centre = [8 / kpc, 0.4, 0.02], pc = 1e-3 / kpc, jet = (seed, at, lengthPc = 0.6) => ({ piece: 'young-star', centre: at, seed, axis: [0.05, 0.98, 0.17], lengthPc, lumLsun: 0.05 });
const back = px => 0.6 * pc * focal / px, eye = d => [centre[0] + d, centre[1], centre[2]];
const views = [
  ['jet filling the view', [jet(1, centre)], eye(back(width * 0.95))],
  ['jet 300 px long', [jet(1, centre)], eye(back(300))],
  ['thirty jets of 100 px', Array.from({ length: 30 }, (_, i) => jet(i, [centre[0], centre[1] + ((i % 6) - 2.5) * 0.6 * pc * 4.2, centre[2] + (Math.floor(i / 6) - 2) * 0.6 * pc * 3])), eye(back(100))],
  ['no jet in view', [jet(1, [centre[0] + 1, centre[1], centre[2]])], eye(back(300))],
];
const median = a => a.sort((x, y) => x - y)[a.length >> 1];
async function run(flows, from, n) {
  return s.page.evaluate(async ({ flows, cam, n, step, wait }) => {
    const g = window.__galaxySession, out = [];
    g.setScene({ params: { flows } });
    g.setCameraMode('fly');
    const frame = () => new Promise(r => requestAnimationFrame(r));
    let last = null;
    const end = performance.now() + wait;
    for (let i = 0; out.length < n && performance.now() < end; i++) {
      g.setCamera({ ...cam, flyPos: cam.flyPos.map((x, k) => x + (k === 0 ? step * (i % 4) : 0)) });
      await frame();
      const p = g.telemetry()?.gpuPasses;
      // The first frames build the tree, the piece and the kernels.
      if (p && p !== last && i > n && p.subpasses.dustVolumeMs > 0) out.push([p.subpasses.dustVolumeMs ?? 0, p.subpasses.cullCountMs + p.subpasses.rasterTilesMs, p.gpuSpanMs]);
      last = p;
    }
    return out;
  }, { flows, cam: { ...look({ from, at: centre, fov: FOV }), width, height }, n, step: 2.5e-7, wait: software ? 240000 : 30000 }); // the least that single precision at 8 kpc can tell apart
}
const only = arg('view', ''); // --view 300: just the views whose name holds this
for (const [name, flows, from] of views.filter(v => v[0].includes(only))) {
  const off = [], on = [];
  for (let k = 0; k < 3; k++) { off.push(...await run([], from, frames / 3)); on.push(...await run(flows, from, frames / 3)); }
  const m = i => [median(off.map(r => r[i])), median(on.map(r => r[i]))], show = ([a, b]) => `${a.toFixed(3)} -> ${b.toFixed(3)} ms (+${(b - a).toFixed(3)})`;
  if (!on.length || !off.length) { console.log(name.padEnd(24), 'no timings arrived'); continue; }
  console.log(name.padEnd(24), 'march', show(m(0)).padEnd(34), 'points', show(m(1)).padEnd(34), 'whole frame', show(m(2)), `(${on.length} frames)`);
}
if (s.log.length) console.log(s.log.join('\n'));
await s.close();
