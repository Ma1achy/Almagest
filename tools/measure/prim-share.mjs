// node tools/measure/prim-share.mjs [--every 37]: see prim-share.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
const i = process.argv.indexOf('--every'), every = i < 0 ? 37 : Number(process.argv[i + 1]), dir = mkdtempSync(join(tmpdir(), 'prim-share-'));
const server = await createServer({ root: resolve(import.meta.dirname, '../..'), configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const sun = { mode: 'fly', flyPos: [1.7346153846153847, .01537221527611949, .0044], fovYDeg: 40, nearClip: .015, flyBankRad: 0, sensorShortMm: 9.45, deviceId: 'ideal_space', focalLength_mm: 12.981830806923092, framingCrop: 1, digitalZoom: 1 };
const views = [{ name: 'sun26', camera: { ...sun, flyQuat: [.5, -.5, .5, .5] } }, { name: 'disc60', camera: { mode: 'orbit', inclDeg: 60, azDeg: 90, zoom: 2.5 } }];
try {
  const { primShare } = await server.ssrLoadModule('/tools/measure/prim-share.ts');
  const r = process.argv.indexOf('--rows');
  if (r > 0) await primShare('milky_way', null, [views[0]], 756, 472, every, process.argv[r + 1].split('-').map(Number));
  else for (const seed of [null, 1201, 77003]) await primShare('milky_way', seed, views, 1512, 945, every);
} finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(0);
