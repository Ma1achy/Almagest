// Draws lands: node draw.ts name[,name] [--scale 1] [--spp 4] [--out out] [--n 2048]. One worker a core; tiles and picture are shared memory.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { writePng } from '../planet-surfaces/png.ts';
import { glare } from '../landforms/camera.ts';
import { print, whiteCard } from '../terrain/exposure.ts';
import { COST } from './lib.ts'; import { sky } from './light.ts'; import { type Tiles, bake, makeTiles } from './tiles.ts'; import { type Fog, type Land, Renderer, fogGrid, fogSlab, fogSun } from './render.ts'; 
/** The book of scenes: --book path/to/file.ts, which gives LANDS; else the lands of this folder. */
const book = isMainThread ? (process.argv.includes('--book') ? pathToFileURL(resolve(process.argv[process.argv.indexOf('--book') + 1]!)).href : new URL('./scenes.ts', import.meta.url).href) : (workerData as { book: string }).book, { LANDS } = (await import(book)) as typeof import('./scenes.ts');
const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1]! : d; };
interface Task { near: number; name: string; T: Tiles; ctr: Int32Array; img: Float32Array; W: number; H: number; spp: number; th: number; maps?: unknown; fog?: Fog }
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
if (isMainThread) {
  const dir = arg('out', 'out'), k = +arg('scale', '1'), th = +arg('threads', '4'); mkdirSync(dir, { recursive: true }); const names = process.argv[2] === 'all' ? Object.keys(LANDS) : process.argv[2]!.split(',');
  for (const name of names) {
    if (!LANDS[name]) { console.log('no land', name, 'of', Object.keys(LANDS).join(' ')); process.exit(1); } if (arg('skip', '') && existsSync(`${dir}/${name}.png`)) continue;
    const t0 = performance.now(), E = LANDS[name], maps = E.maps?.(), L: Land = E.make(maps), W = Math.round((L.W ?? 1600) * k), H = Math.round((L.H ?? 900) * k), n = +arg('n', k < 0.7 ? '1024' : '2048'), spp = Math.max(+arg('spp', '4'), +arg('spp', '4') > 2 ? L.spp ?? 0 : 0), c = L.cam, y = c.yaw * Math.PI / 180, px = 2 * Math.tan(c.fov * Math.PI / 360) / W, tm = performance.now();
    const low = Math.min(1.5, Math.max(0.05, Math.atan(Math.tan(c.fov * Math.PI / 360) * H / W) - c.pitch * Math.PI / 180)), near = c.up / Math.tan(low), c0 = L.c0 ?? Math.max(c.up / Math.sin(low) * px * 1.1, 1e-4), far = L.K ? 0 : Math.min(9e4, Math.max(2.5e4, 60 * c.up)), K = L.K ?? Math.ceil(Math.log2(far * 2 / (c0 * n))) + 1;
    const T = makeTiles(n, Math.max(2, K), c0, c.x, c.y, Math.cos(y), Math.sin(y), c.pitch < -50 ? 0 : 0.55, !!L.water && L.water.flat === undefined), ctr = new Int32Array(new SharedArrayBuffer(4 * 64)), img = new Float32Array(new SharedArrayBuffer(W * H * 12)), task: Task & { book: string } = { book, near: L.solid ? 0 : near, name, T, ctr, img, W, H, spp, th, maps, ...(L.steam ? { fog: fogGrid(L.steam) } : {}) }, sum: Record<string, number> = {}; let bakeMs: number[] = [];
    await Promise.all(Array.from({ length: th }, () => new Promise<void>((ok, bad) => { const w = new Worker(new URL(import.meta.url), { workerData: task }); w.on('error', e => { console.error(e); process.exit(1); }); w.on('message', m => { for (const q in m.cost) sum[q] = (sum[q] ?? 0) + m.cost[q]; bakeMs = m.times; ok(); void w.terminate(); }); void bad; })));
    const S = sky(L.sky, L.sun[0], L.sun[1], L.R ?? 6371e3), card = whiteCard(lum(S.sun), S.sunDir[2], lum(S.amb)), ex = (L.exposure ?? 1) / card, png = new Uint8Array(W * H * 3); glare(img, W, H, 0.03); for (let i = 0; i < W * H * 3; i += 3) print(img[i]! * ex, img[i + 1]! * ex, img[i + 2]! * ex, (Math.imul(i, 2654435761) >>> 24) / 256, png, i);
    writePng(`${dir}/${name}.png`, W, H, png); if (arg('linear', '')) writeFileSync(`${dir}/${name}.f32`, Buffer.from(img.buffer)); const s = (q: number) => +(q / 1000).toFixed(1), rays = W * H * spp;
    console.log(JSON.stringify({ name, s: s(performance.now() - t0), maps: s(tm - t0), bake: s(bakeMs.reduce((a, b) => a + b, 0)), K: T.K, c0: +c0.toPrecision(2), steps: +(sum.steps! / sum.rays!).toFixed(0), noise: +((sum.noise! - sum.bakeNoise!) / rays).toFixed(0), cells: +(sum.cell! / rays).toFixed(1) }));
  }
} else if (workerData?.T) {
  const d = workerData as Task, L = LANDS[d.name]!.make(d.maps as never), c = L.cam, y = c.yaw * Math.PI / 180, hf = c.fov * Math.PI / 360, S = sky(L.sky, L.sun[0], L.sun[1], L.R ?? 6371e3), cone = c.pitch < -35 ? 6 : Math.tan(Math.min(1.35, hf + 0.12));
  const F = d.fog, s = L.steam, sync = (f: (k: number) => void, p: number) => { for (let k; (k = Atomics.add(d.ctr, p, 1)) < F!.m;) f(k); Atomics.add(d.ctr, p + 1, 1); Atomics.notify(d.ctr, p + 1); for (let c; (c = Atomics.load(d.ctr, p + 1)) < d.th;) Atomics.wait(d.ctr, p + 1, c, 1000); };
  const times = bake({ T: d.T, L, x: c.x, y: c.y, ax: Math.cos(y), ay: Math.sin(y), cone, ctr: d.ctr, workers: d.th, tall: L.tall ?? 0, near: d.near, ...(L.water ? { level: L.water.level } : {}) }), bakeNoise = COST.noise; if (F) { sync(k => fogSlab(s!, F, k), 50); sync(k => fogSun(s!, F, k, S.sunDir), 52); } const R = new Renderer(L, d.T, S, d.W, d.H, F); for (let j; (j = Atomics.add(d.ctr, 60, 1)) < d.H;) R.row(j, d.spp, d.img); parentPort!.postMessage({ cost: { ...COST, bakeNoise }, times });
}
