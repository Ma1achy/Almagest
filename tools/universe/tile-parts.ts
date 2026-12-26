// Where the time of one tile of the web goes: the steps of field.ts `region` and web.ts `make`, one by one, with the page's own kernels (WebAssembly, four 32-bit lanes).
//   npx esbuild tools/universe/tile-parts.ts --bundle --platform=node --format=esm --outfile=/tmp/parts.mjs && node /tmp/parts.mjs
import { fastLength, clear, addField, kernels, mark, back, noise, release, room, waveRoom, wavesOf } from '../../src/universe/kernels';
import { REACH, region, secondOrder, spacing, TIDE, tileBox, parentBox } from '../../src/universe/field';
import { findPeaks } from '../../src/universe/peaks';
import { Web } from '../../src/universe/web';
import type { Vec3 } from '../../src/universe/interface';

const ROUNDS = Number(process.env.ROUNDS ?? 12), spent = new Map<string, number[]>();
const time = <T>(what: string, f: () => T): T => { const t = performance.now(), out = f(); (spent.get(what) ?? spent.set(what, []).get(what)!).push(performance.now() - t); return out; };
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
// A fixed set of neighbouring tiles of the finest level, whose parents are held.
const web = new Web(1, 4e8), cells: Vec3[] = Array.from({ length: ROUNDS }, (_, i) => [40 + (i & 1), 112 + (i >> 1 & 1), 40 + (i >> 2)]);
for (const c of cells) web.knot(8, c.map(v => v >> 1) as Vec3);
for (const c of cells) {
  const level = 9, box = tileBox(level, c), n = box.n, N = fastLength(n + 2 * REACH), at = Math.floor((N - n) / 2), m = Math.floor(1.12 * Math.PI / 2 * N / (2 * Math.PI)), parent = web.knot(8, c.map(v => v >> 1) as Vec3).total;
  clear();
  const re = room(waveRoom(m)), im = room(waveRoom(m)), keep = mark(), w = room(N ** 3), k = kernels();
  time('noise', () => noise(w, box.lo[0] - at, box.lo[1] - at, box.lo[2] - at, N, level, 1));
  const waves = time('to waves', () => wavesOf(w, N, m, re, im)); back(keep);
  const gain = new Float64Array(Math.ceil((1.12 * N / 4) ** 2)).fill(1), out = room(n ** 3);
  time('back, eight fields', () => { for (let f = 0; f < 8; f++) addField(waves, gain, f < 3 ? f : -1, at, n, out); });
  time('parent refined, eight fields', () => { const pn = parent.n, from = room(pn ** 3), t1 = room(pn * pn * n), t2 = room(pn * n * n); for (let f = 0; f < 8; f++) k.refine(from, ...parent.lo, pn, ...box.lo, n, out, t1, t2); });
  const r = time('all of `region`', () => region(1, level, box.lo, n, parent, true));
  time('peaks', () => findPeaks(r, level, c, 1));
  const fresh = new Web(1, 4e8) as unknown as { held: unknown; knot(l: number, c: Vec3): unknown }; fresh.held = new Map((web as unknown as { held: Map<string, unknown> }).held);
  time('whole tile, parents held', () => fresh.knot(level, c));
}
{ const c = [20, 56, 20].map(v => v >> 1) as Vec3, b = tileBox(TIDE, c), p = parentBox(b.lo, b.n); void p; const r = region(1, TIDE, b.lo, b.n, web.knot(6, c.map(v => v >> 1) as Vec3).total, true); for (let i = 0; i < 3; i++) time('second order, levels 6 and 7 only', () => { const keep = mark(); secondOrder(r, TIDE); back(keep); }); }
const box = tileBox(9, [0, 0, 0]); console.log('cells a side', box.n, 'transform', fastLength(box.n + 2 * REACH), 'finest cell Mpc', spacing(9), 'of the noise, used by this tile alone', ((64 / fastLength(box.n + 2 * REACH)) ** 3).toFixed(3));
for (const [what, ms] of spent) console.log(what.padEnd(34), middle(ms).toFixed(1).padStart(8), 'ms,', 'first', ms[0]!.toFixed(1));
release();
