/** Grows every animal of every cast once and writes src/makers/fauna/cast/sizes.ts: node tools/fauna/run.mjs tools/fauna/sizes.ts [cast ...]. What is known already is kept; it stops by itself after eight minutes. */
import { writeFileSync } from 'node:fs';
import { bodiesOf, grown, textOf } from '../../src/makers/fauna/cast/index';
import { CASTS } from '../../src/makers/fauna/cast/casts';
import { SIZES, VIEWS, type Size } from '../../src/makers/fauna/cast/sizes';

const ORDER = ['hell-creek', 'jurassic-plain', 'jehol-lake', 'fern-coast', 'inland-sea', 'flier', 'herd', 'nest', 'nest-film', 'walk', 'run', 'glide', 'scale', 'w34-spanneck', 'w34-tallwalker', 'w34-twintail', 'w34-reedhorn', 'w30-kilnback', 'ossar-town', 'ossar-hall', 'scale-elsewhere', 'last-day', 'old-rock', 'wolf', 'wolves', 'wolf-walk', 'wolf-face', 'horse', 'horses', 'horse-trot', 'horse-face', ...Object.keys(CASTS).filter(c => c.startsWith('near-'))];
const want = process.argv.slice(2), sizes: Record<string, Size> = { ...SIZES }, views: Record<string, readonly [readonly number[], readonly number[]]> = { ...VIEWS }, t0 = Date.now(), GOAL = 1.1e6, r = (v: number, k = 1e4) => Math.round(v * k) / k;
/** Pull of the worlds elsewhere, m/s2 (dinosaurs/finals.txt). */
const pullOf = (c: string) => CASTS[c] ? CASTS[c].pull : c.startsWith('w34') || c.startsWith('ossar') || c === 'scale-elsewhere' ? 5.6 : c.startsWith('w30') ? 7 : 9.81;
const cuts = new Map<string, [px: number, triangles: number]>();
const write = () => writeFileSync('src/makers/fauna/cast/sizes.ts', `/** Of each animal of each cast: its room, m; the finest cut of its skin, m, that leaves it about a million triangles; triangles at that cut; mean colour. Made by tools/fauna/sizes.ts. */
export interface Size { lo: readonly [number, number, number]; hi: readonly [number, number, number]; px: number; triangles: number; mean: readonly [number, number, number]; kg: number; /** At its finest here. */ hairs?: number }
export const SIZES: Readonly<Record<string, Size>> = ${JSON.stringify(sizes).replaceAll('},', '},\n  ')};
/** Cameras of the casts that aim at one of their animals: from and to. */
export const VIEWS: Readonly<Record<string, readonly [readonly number[], readonly number[]]>> = ${JSON.stringify(views)};
`);
for (const c of want.length ? want : ORDER) for (const l of bodiesOf(CASTS[c]?.text ?? textOf(`${c}.cast`) ?? '')) {
  if (sizes[`${c} ${l.name}`] || Date.now() - t0 > 480e3) continue;
  const t = Date.now();
  try {
    if (CASTS[c]?.pelts) {
      const g = grown({ file: c, name: l.name }, { px: 1e-5, hairs: 0.4 }), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], sum = [0, 0, 0]; let n = 0, nt = 0;
      for (const m of g.scene.mesh) { nt += m.nt; for (let i = 0; i < m.nv; i++) { n++; for (let k = 0; k < 3; k++) { const v = m.p.a[3 * i + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); sum[k]! += m.c.a[3 * i + k]!; } } }
      const pad = 0.05 * Math.max(...hi.map((v, k) => v - lo[k]!));
      sizes[`${c} ${l.name}`] = { lo: lo.map(v => r(v - pad)) as never, hi: hi.map(v => r(v + pad)) as never, px: 0.008, triangles: nt, mean: sum.map(v => r(v / n)) as never, kg: 0, hairs: g.scene.rods.reduce((s, x) => s + x.n, 0) };
      if (g.seen) views[c] = g.seen.map(v => v.map(x => r(x))) as never;
      console.log(c, l.name, JSON.stringify(sizes[`${c} ${l.name}`]), `${Math.round((Date.now() - t) / 1000)} s`); write(); continue;
    }
    const ask = { file: c, name: l.name, pull: pullOf(c) }, count = (g: ReturnType<typeof grown>) => g.scene.mesh.reduce((s, m) => s + m.nt, 0), bare = grown(ask, { px: 1 }), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], sum = [0, 0, 0]; let n = 0;
    for (const m of bare.scene.mesh) for (let i = 0; i < m.nv; i++) { n++; for (let k = 0; k < 3; k++) { const v = m.p.a[3 * i + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); sum[k]! += m.c.a[3 * i + k]! * 0.3; } }
    const long = Math.max(...hi.map((v, k) => v - lo[k]!)), first = count(bare); let px = long / 400, now = first;
    // Its skin grows finer as the square: one look between the bare net and the goal is enough, and one for all of a kind at one size. A body whose bare net is over the goal stays bare.
    const like = JSON.stringify([l.opt.kind ?? l.name, l.opt.size, l.opt.age, l.opt.fine, l.opt.coarse, l.opt.bones, l.kind]);
    if (cuts.has(like)) [px, now] = cuts.get(like)!; else if (first < GOAL) { now = count(grown(ask, { px })); px = Math.max(px * Math.sqrt(now / GOAL), long / 4000); now = Math.max(first, Math.min(1.15 * GOAL, 1.15 * now * (long / 400 / px) ** 2)); }
    cuts.set(like, [px, now]);
    sizes[`${c} ${l.name}`] = { lo: lo.map(v => r(v - 0.02 * long)) as never, hi: hi.map(v => r(v + 0.02 * long)) as never, px: r(px, 1e6), triangles: Math.round(now), mean: sum.map(v => r(v / n)) as never, kg: r(bare.mass, 10) };
    if (bare.seen) views[c] = bare.seen.map(v => v.map(x => r(x))) as never;
    console.log(c, l.name, JSON.stringify(sizes[`${c} ${l.name}`]), first, `${Math.round((Date.now() - t) / 1000)} s`); write();
  } catch (e) { console.log(c, l.name, String((e as Error).stack).slice(0, 300)); }
}
