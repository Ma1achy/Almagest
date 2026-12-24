// The light of a view taken apart, as linear floats:
//   node tools/spectrum/parts.mjs OUTPUT_DIR jobs.json
// A job: {id, root, preset, params?, bands?: [{um, width?} x3], cameras: {name: camera}, parts?, width, height,
// faintest? (r magnitude of the faintest star drawn as a point, in place of the picture's own limit)}. Writes ID-CAMERA-PART.f32 (planar bands,
// or one plane of tau_V to the far side) and prints each picture's size. Parts: points (what is drawn star by star), old, young,
// scattered (each of these three holds the points too), all, tau; and the disc's
// populations: thin (over 1 Gyr), thick, recent (.1 to 1 Gyr), skirt (10 to 100 Myr), knots (younger), bulge, bar, halo.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { freePort } from '../free-port.mjs';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: parts.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const FN = (name, args, ret, first) => [new RegExp(`fn ${name}\\(${args}\\) -> ${ret} \\{`), (m) => `${m} if (${first} > -1e30) { return l_zero(); }`];
const NONE = [/return j \+ spectrum\(1u\) \* halo_density\(p, voxel\);/, () => 'j += spectrum(1u) * halo_density(p, voxel); return j * 0.0;'];
const DARK = [FN('dv_dust_light', 't: f32', 'Light', 't'), FN('dv_froxel', 't: f32', 'Light', 't')];
const NEB = [FN('dv_gas_light', 'neb: vec3f', 'Light', 'neb.x'), [/ms\.neb\.x \* gas_hii \+ ms\.neb\.y \* gas_dig/, () => 'l_zero()'], [/vt_col\.hii \* gas_hii \+ vt_col\.dig \* gas_dig/, () => 'l_zero()']];
const YOUNG_ONLY = [[/spectrum\(3u\)\*disc\.old/, () => 'l_zero()'], [/var j = spectrum\(4u\) \* disc\.(thick|x);/, () => 'var j = l_zero();'], [/spectrum\(3u\)\*part\.x/, () => 'l_zero()'],
  [/j \+= spectrum\(0u\) \* bulge_density\(p, voxel, dz\);/, () => ''], [/j \+= spectrum\(2u\) \* bar;/, () => ''], [/return j \+ spectrum\(1u\) \* halo_density\(p, voxel\);/, () => 'return j;']];
const OLD_ONLY = [[/spectrum\(5u\)\*disc\.young\.x \+ spectrum\(7u\)\*disc\.young\.y \+ left_of\(1u, spectrum\(6u\)\*disc\.young\.z\)/, () => 'l_zero()'],
  [/\+ spectrum\(6u\)\*part\.y/, () => ''], [/\+ \(spectrum\(5u\)\*part\.x \+ spectrum\(7u\)\*part\.y\)\*disc\.z/, () => '']];
const PARTS = { all: [], tau: [], points: [NONE, ...DARK, ...NEB], old: [...OLD_ONLY, ...DARK, ...NEB], young: [...YOUNG_ONLY, ...DARK], scattered: [NONE, ...NEB] };
// One population alone, before any scattering: its place in the band table of stellar-spectra.wgsl.
const KIND = { bulge: 0, halo: 1, bar: 2, thin: 3, thick: 4, knots: 5, recent: 6, skirt: 7 };
for (const [name, k] of Object.entries(KIND)) PARTS[name] = [[/fn spectrum\((\w+): u32\) -> Light \{/, (m, i) => `${m} if (${i} != ${k}u) { return l_zero(); }`], ...DARK, ...NEB];
// tau_V up to a depth (scene units) instead of the far side: part "tau<depth>".
const upTo = (part) => [[/let accum_tau_v = dv_pixel\.x;/, () => `let accum_tau_v = dv_tau(${Number(part.slice(3)).toFixed(6)});`]];
// "young@0.2": that part's light from within a distance (scene units) of the first camera only; the dust in front stays.
const within = (d, eye) => [[/fn stellar_emissivity\([^)]*\) -> Light \{/, (m) => `${m} if (distance(p, vec3f(${eye.map(x => Number(x).toFixed(6)).join(', ')})) > ${Number(d).toFixed(6)}) { return l_zero(); }`],
  [/fn dv_dust_light\(t: f32\) -> Light \{/, (m) => `${m} if (t * length(m_dir) > ${Number(d).toFixed(6)}) { return l_zero(); }`]];
const rulesOf = (part, eye) => { const [name, d] = part.split('@'); return [...(PARTS[name] ?? upTo(name)), ...(d ? within(d, eye) : [])]; };
const patched = (rules, faintest) => ({ name: 'parts', enforce: 'pre', load(id) {
  const [path, query] = id.split('?');
  if (faintest != null && path.endsWith('near-groups.ts')) {
    const text = readFileSync(path, 'utf8'), to = text.replace(/export const pictureLimit = .*;/, `export const pictureLimit = (_pixel: number, _detected: number) => ${Number(faintest)};`);
    if (to === text) throw Error('near-groups.ts: pictureLimit not found');
    return to;
  }
  if (query !== 'raw' || !/(stellar-field|dust-volume-march|tile-radiative-raster)\.wgsl$/.test(path)) return null;
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of rules) text = text.replace(new RegExp(from, 'g'), to);
  return `export default ${JSON.stringify(text)}`;
} });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
let n = 0;
for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
  const width = job.width ?? 1512, height = job.height ?? 945;
  const wanted = job.parts ?? ['all', 'tau', 'points', 'old', 'young', 'scattered'], first = wanted.filter(p => p === 'all' || p === 'tau');
  for (const p of wanted) if (!PARTS[p.split('@')[0]] && !/^tau[\d.]+$/.test(p)) throw Error(`${job.id}: no part ${p}`);
  const groups = [first, ...wanted.filter(p => !first.includes(p)).map(p => [p])].filter(g => g.length);
  for (const group of groups) {
    const server = await createServer({ root: job.root, configFile: false, envFile: false, plugins: [patched(rulesOf(group[0], Object.values(job.cameras)[0].flyPos), job.faintest)], cacheDir: join(out, '.vite', String(n++)),
      define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, fs: { strict: false } }, logLevel: 'error' });
    await server.listen();
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error(job.id, group[0], e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error(job.id, group[0], m.text().slice(0, 400)); });
    try {
      await page.goto(server.resolvedUrls.local[0] + 'headless.html');
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      await page.evaluate(([j]) => { const s = window.__galaxySession; s.setScene({ preset: j.preset, params: j.params }); s.setInstrument({ obs: { freezeDetectorNoise: true } }); if (j.bands) s.observeBands(j.bands); s.setCamera(Object.values(j.cameras)[0]); }, [job]);
      await page.waitForFunction(() => { const ready = globalThis.__vtReady === true && globalThis.__dustFieldReady === true, now = performance.now();
        if (!ready) globalThis.__since = 0; else globalThis.__since ||= now; return ready && now - globalThis.__since > 2500; }, null, { timeout: 200000, polling: 250 });
      for (const [name, camera] of Object.entries(job.cameras)) {
        await page.evaluate((c) => window.__galaxySession.setCamera(c), camera);
        // A picture asks for the star list of its own view, and a worker makes it.
        await page.evaluate(([o]) => window.__galaxySession.readback(o), [{ width, height, stage: 'raster' }]);
        await page.waitForTimeout(job.settle ?? 8000);
        for (const part of group) {
          const r = await page.evaluate(([o]) => window.__galaxySession.readback(o), [{ width, height, stage: part.startsWith('tau') ? 'tauVColumn' : 'raster' }]);
          writeFileSync(join(out, `${job.id}-${name}-${part}.f32`), Buffer.from(r.b64, 'base64'));
          console.log(job.id, name, part, r.shape.join('x'), r.fluxUnit);
        }
      }
    } catch (e) { console.error(job.id, group[0], 'FAILED', String(e).slice(0, 250)); }
    await page.close(); await server.close();
  }
}
await browser.close();
