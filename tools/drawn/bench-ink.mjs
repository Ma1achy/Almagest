// Ink and chalk on the start view of the spiral, face on and inclined, moved and at rest, then on a barred galaxy and a merger, each with the photograph it was drawn from.
//   [OPENED=1] node tools/drawn/bench-ink.mjs OUT [ROOT]
// OPENED: only the 20 scenes that are opened as drawings, by the first engine's own pages.
// ROOT: the checkout that is drawn (this one unless given). It needs the graphics chip and keeps to the rules of tools/gpu-safe: a stop file, pieces, a wait after each.
// Each drawing is followed by one more full frame and by the photograph at the same rest. A drawing that changes there was made from an unfinished picture.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STOPPED, buildId, guardPage, mayStart } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { chipBrowser } from '../soft-browser.mjs';
import { freePort } from '../free-port.mjs';

const OPENED = !!process.env.OPENED, [out, given] = process.argv.slice(2), root = resolve(given ?? join(dirname(fileURLToPath(import.meta.url)), '../..'));
if (!out) { console.error('usage: node tools/drawn/bench-ink.mjs OUT [ROOT]'); process.exit(2); }
mayStart(); mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'console.txt'), '');
const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), envFile: false, plugins: [handMarch()], logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-ink-${process.pid}`), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen();
const browser = await chipBrowser(chromium), close = async () => { await browser.close().catch(() => {}); await server.close(); }, began = Date.now(), say = (...a) => console.log(`[${((Date.now() - began) / 1000).toFixed(1)}]`, ...a);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => void close().finally(() => process.exit(143)));
let bad = 0; const rows = [];
try {
  // Pixel ratio 2 comes in a turn of its own (RATIO2=1), once 1 has been drawn: the marks must keep their share of the page.
  for (const [w, h, ratio] of [[756, 472, 1], ...(process.env.RATIO2 ? [[756, 472, 2]] : [])]) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: ratio }), page = await context.newPage(), tag = `${w}x${h}@${ratio}`; page.setDefaultTimeout(0);
    page.on('console', m => { appendFileSync(join(out, 'console.txt'), `${tag} ${m.type()}: ${m.text()}\n`); if (/drawn (page|anchors)|Drawn (page|modes)/.test(m.text())) { bad++; say('DRAWN FAULT', m.text().slice(0, 300)); } }); page.on('pageerror', e => { bad++; say('PAGE ERROR', String(e).slice(0, 900)); });
    const guard = await guardPage(page, { job: `ink and chalk ${tag}`, build: buildId(join(root, 'src')), probing: .25, end: () => { void close().finally(() => process.exit(STOPPED)); } });
    const did = (f, x) => page.evaluate(f, x), frames = () => did(() => window.__interface.digicam.engine.session.renderer.gpu.frames);
    await page.goto(server.resolvedUrls.local[0] + '?menu=0'); await page.waitForFunction(() => window.__interface?.digicam.engine && window.__interface.digicam.opening === null);
    /** At rest: for three seconds nothing is wanted, on its way or sent. */
    const rest = async (from = -1) => { const ok = await did(async from => { const e = window.__interface.digicam.engine, s = e.session; let n = -1, k = 0; for (const end = performance.now() + 900000; performance.now() < end && k < 6;) { await new Promise(r => setTimeout(r, 500)); await paced.idle(); const now = s.renderer.gpu.frames, t = s.lastTelemetry; k = !e.trip && !s.isRefining && !s.wantsFrame(performance.now()) && !t?.held && !t?.dustAccumulating && now === n && now > from ? k + 1 : 0; n = now; } return k >= 6; }, from); if (!ok) { bad++; say('NEVER AT REST', tag); } };
    const again = async () => { const n = await frames(); await did(() => { const s = window.__interface.digicam.engine.session, r = s.renderer.resources; if (r) r.opticalFrame = null; s.markDirty(); }); await rest(n); };
    const drawn = async d => { const n = await frames(); await did(d => { const e = window.__interface.digicam.engine; e.session.setObs({ drawn: d ?? undefined }); e.changed(); e.session.markDirty(); }, d); await rest(n); };
    const save = async name => { const r = await did(async () => { const c = document.getElementById('galaxy-canvas'), px = await paced.pixels(c), W = c.width, H = c.height, size = Math.round(H / 40), s = window.__interface.digicam.engine.session; let mean = 0, inked = 0, solid = 0; const y = new Float32Array(W * H); for (let i = 0; i < y.length; i++) { y[i] = (px[4 * i] + px[4 * i + 1] + px[4 * i + 2]) / 3; mean += y[i] / y.length; }
        // Dark ink on paper: how full are squares of a fortieth of the height?
        for (let j = 0; j + size <= H; j += size) for (let i = 0; i + size <= W; i += size) { let q = 0; for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) q += Math.min(1, Math.max(0, (215 - y[(j + v) * W + i + u]) / 185)); q /= size * size; if (q > .04) inked++; if (q > .85) solid++; }
        const o = new OffscreenCanvas(W, H); o.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0); const b = new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768));
        return { png: btoa(t), W, H, mean: +mean.toFixed(2), inked, solid, camera: { incl: s.camera.inclDeg, az: s.camera.azDeg, zoom: s.camera.zoom }, refused: s.renderer.gpu.faults.refused, out: [...s.renderer.gpu.faults.passesOut] }; });
      writeFileSync(join(out, `${tag}-${name}.png`), Buffer.from(r.png, 'base64')); delete r.png; rows.push({ tag, name, ...r }); say('SAVED', tag, name, JSON.stringify(r)); return r; };
    await rest(); await did(() => window.__interface.digicam.engine.loadScene('spiral')); await rest();
    const views = [['start', null], ['face', { inclDeg: 0 }], ['inclined', { inclDeg: 62 }], ['moved', 'look']], looks = [['ink', { mode: 'ink' }], ['chalk', { mode: 'chalk' }], ['ink-grown', { mode: 'ink', lines: 'grown' }]];
    for (const [view, to] of OPENED ? [] : ratio === 1 ? views : views.slice(0, 1)) {
      if (to) { await did(async to => { const e = window.__interface.digicam.engine; if (to === 'look') { e.session.camera.inclDeg = 26; for (let i = 0; i < 3; i++) { e.look(50, 20); e.changed(); await new Promise(r => setTimeout(r, 400)); } } else Object.assign(e.session.camera, to); e.changed(); e.session.markDirty(); }, to); await rest(); }
      for (const [name, d] of looks) { await drawn(d); const a = await save(`${view}-${name}`); await again(); const b = await save(`${view}-${name}-again`); if (Math.abs(a.mean - b.mean) > .5) { bad++; say('CHANGED AT REST', view, name, a.mean, b.mean); } }
      // Turned while it is drawn, as a hand would, then left alone.
      if (view === 'moved') { await drawn({ mode: 'ink' }); for (let i = 0; i < 3; i++) { await did(() => { const e = window.__interface.digicam.engine; e.look(50, 20); e.changed(); }); await rest(); } await save('turned-in-ink'); }
      // The owner's whole drawings on the galaxy, and the slipped plates.
      if (view === 'inclined') for (const [name, d] of [['ink-drawn-arms', { mode: 'ink', sketch: 'arms' }], ['ink-whole', { mode: 'ink', sketch: 'whole' }], ['ink-envelope', { mode: 'ink', sketch: 'envelope' }], ['ink-slip', { mode: 'ink', slip: true }]]) { await drawn(d); await save(`${view}-${name}`); }
      await drawn(null); await save(`${view}-photograph`); if (view === 'moved') { await again(); await save(`${view}-photograph-again`); }
    }
    // Other scenes at their own opening view: a bar, two galaxies whose lines go with the tide, shells, dwarf satellites, a satellite's trail, cosmic rays, a bright star, a ghost, the deep field, a disc on edge; the last look in the first engine's dots.
    if (ratio === 1 && !OPENED) for (const scene of ['barred', 'antennae_merger', 'tidal_shells', 'plates_slipped', 'layered_barred_trail', 'artefact_cosmic', 'star_bright', 'layered_ring_ghost', 'deep_field', 'edge_on']) { await did(id => window.__interface.digicam.engine.loadScene(id), scene); await rest(); for (const [name, d] of [['ink', { mode: 'ink' }], ['chalk', { mode: 'chalk' }], ['ink-first-dots', { mode: 'ink', dots: 'first' }]]) { await drawn(d); await save(`${scene}-${name}`); } await drawn(null); await save(`${scene}-photograph`); }
    // Scenes opened as drawings: the first engine's own page of each, at its framing. The photograph after them must keep it too, for a change of look moves nobody.
    if (ratio === 1) for (const scene of ['spiral', 'barred', 'hand_drawn_arms', 'edge_on', 'stellar_populations', 'tidal_shells', 'plates_slipped', 'layered_star_beside', 'star_bright', 'antennae_merger', 'merger_three_arm', 'sketches_torn_apart', 'einstein_lens', 'lens_einstein_cross', 'lens_double_ring', 'lens_quad', 'lens_giant_arc', 'lens_cluster', 'sketch_lensed', 'layered_lensed_merger']) { await drawn({ mode: 'ink' }); await did(id => window.__interface.digicam.engine.loadScene(id), scene); await rest(); await save(`${scene}-opened-ink`); await did(() => { const s = window.__interface.digicam.engine.session; s.setObs({ drawn: { ...s.obs.drawn, mode: 'chalk' } }); s.markDirty(); }); await rest(); await save(`${scene}-opened-chalk`); await drawn(null); await save(`${scene}-opened-photograph`); }
    await guard.finish(); await context.close();
  }
} catch (e) { bad++; say('FAILED', String(e.stack ?? e).slice(0, 1500)); } finally { await close(); }
writeFileSync(join(out, 'rows.json'), JSON.stringify(rows, null, 1)); console.log(bad ? 'FAILED' : 'ok'); process.exit(bad ? 1 : 0);
