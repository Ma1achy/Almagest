// npx vite-node tools/build/tables/tree-sprays.ts [species...]: for the trees that are not in the table, or for those named, how large its sprays must be to hide as much as the grown tree at four ages, how far each step is off, and what each keeps of the grown tree; with --slice 3/20 only every twentieth of them, from the third on, and with --join DIR it lays the two files of every slice in DIR into the table
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Vector3 } from '../../../src/core/physics/matter/types';
import type { Skel } from '../../../src/makers/life/flora/grow';
import { TREES } from '../../../src/makers/life/flora/trees/all';
import { boughs, sprays } from '../../../src/engine/simulate/life/tree/boughs';
import { halfSide, SPRAY_STEPS, type SpraySize } from '../../../src/engine/simulate/life/tree/sprays';
import { limbSurface, spraySurface } from '../../../src/engine/simulate/life/tree/drawn';
import { formOf, STANDS, standingLeaves, timber } from '../../../src/engine/simulate/life/tree/form';
import { partsOf } from '../../../src/engine/simulate/life/tree/parts';
import { blossomSeen, coverBeside, keeps, overLimit, ofBunches, ofSprays, ofTimber, ofWood, offFrom, seenBySize, seenFrom, widths, type Look, type Seen, type Shows } from '../../measure/trees/shows';

const FILE = 'src/engine/simulate/life/tree/sprays.json', CHECK = 'tests/unit/engine/simulate/life/tree/shows.json', some = process.argv.slice(2).filter(id => id in TREES), said = (flag: string) => { const at = process.argv.indexOf(flag); return at < 0 ? undefined : process.argv[at + 1]; };
const [slice = 1, slices = 1] = said('--slice')?.split('/').map(Number) ?? [], JOIN = said('--join');
const read = <T>(file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) as Record<string, T>, rows = read<{ size: (readonly SpraySize[])[]; off: number[]; unfit?: number[]; first: SpraySize; share: number; lit: number[]; blossom?: number }>(FILE), checks = read<{ steps: Shows[]; trunk: number }>(CHECK);
const short = (x: number) => Number(x.toPrecision(3)), FULL = 6, ROUNDS = 6, COARSE = 600, SHARES = [0.5, 0.35, 0.25], EVEN = 1.1, AT = 2400, SIDE = 600;
const MOST = 4, STEPS = SPRAY_STEPS.slice(0, 4);
// source: OURS, heights up a trunk, as shares of what is bare of it, or of one and a half of its thickness when its crown begins lower
const HEIGHTS = [0.05, 0.1, 0.2, 0.4];
/** Where the middle of a trunk stands at a height. */
function trunkAt(K: Skel, h: number): Vector3 {
  for (let i = 1; i < K.n; i++) { const u = K.up[i]!; if (K.ord[i] === 0 && u >= 0 && K.P[i]![2] >= h && K.P[u]![2] <= h) { const a = K.P[u]!, b = K.P[i]!, t = (h - a[2]) / Math.max(1e-6, b[2] - a[2]); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), h]; } }
  return [0, 0, h];
}
// source: OURS, a bush is as wide as all its stems together
function stemsReachM(K: Skel, highM: number): number {
  const stems = K.ord.filter((ord, i) => ord === 0 && K.up[i]! < 0).length;
  return stems > 1 ? K.P.reduce((most, p, i) => K.ord[i] === 0 && p[2] <= highM ? Math.max(most, Math.hypot(p[0], p[1])) : most, 0) : 0;
}
function measured(species: string) {
  const trees = STANDS.map((_, stand) => {
    const key = { species, stand, g: 10 }, told = sprays(key, false), { crown } = partsOf(key), { reachM, K } = formOf(key), limbs = ofWood(limbSurface(told)), wood = ofTimber(timber(key, FULL)), full = seenFrom([ofBunches(standingLeaves(key, FULL)), wood], reachM, SIDE);
    const looks = (sprays: ReturnType<typeof spraySurface>, share: number) => (size: number): Look[] => [ofSprays(sprays, size, share), show => show(limbs)], cover = (sprays: ReturnType<typeof spraySurface>, size: SpraySize, share: number) => coverBeside(full, looks(sprays, share), size, reachM);
    const see = (sprays: ReturnType<typeof spraySurface>, size: SpraySize, share: number) => { const seen = seenBySize(looks(sprays, share), size, reachM, SIDE); return { seen, ...offFrom(full, seen, reachM) }; };
    return { crown, reachM, full, see, cover, before: () => spraySurface(boughs(key, false), crown, AT), lay: (n: number) => spraySurface(told, crown, n), trunk: () => { const at = HEIGHTS.map(t => trunkAt(K, t * Math.max(K.base, 1.5 * K.D))), acrossM = 3 * K.D + 2 * stemsReachM(K, at.at(-1)![2]), [was, is] = [wood, ((show) => show(limbs)) as Look].map(look => widths(look, at, acrossM)); return was!.reduce((far, w, i) => w > 0 && Math.abs(is![i]! / w - 1) > Math.abs(far) ? is![i]! / w - 1 : far, 0); } };
  });
  const held = ({ see, cover }: (typeof trees)[number], sprays: ReturnType<typeof spraySurface>, share: number) => {
    // source: OURS, sprays hide each other, so their cover grows more slowly than their area
    const nearer = (size: number, share: number) => Math.min(MOST, Math.max(1 / MOST, size * Math.max(1e-3, share) ** -0.7));
    let size: SpraySize = [share ** -0.5, share ** -0.5];
    for (let round = 0; round < ROUNDS; round++) { const [side, above] = cover(sprays, size, share); if (Math.max(Math.abs(side - 1), Math.abs(above - 1)) < 0.01) break; size = [nearer(size[0], side), nearer(size[1], above)]; }
    return { size, ...see(sprays, size, share) };
  };
  // source: levels.ts, a step is shown from where it is off by a pixel, so many of which lie across the picture there
  const [whole] = trees as [(typeof trees)[number]], acrossPx = (n: number, offM: number) => 2 * whole.reachM / Math.hypot(halfSide(n) * whole.crown[0], offM), meanLight = (seen: readonly Seen[]) => seen.map(({ covered, light }) => { let sum = 0, count = 0; for (let i = 0; i < covered.length; i++) if (covered[i]) { sum += light[i]!; count++; } return sum / Math.max(1, count); });
  // source: OURS, a coarse crown sends as much light as the grown one in the mean of its sides
  const litOf = (one: ReturnType<typeof held>) => { const was = meanLight(whole.full), is = meanLight(one.seen); return was.reduce((sum, x, i) => sum + x / Math.max(1e-6, is[i]!), 0) / was.length; }, brighter = (seen: readonly Seen[], times: number): Seen[] => seen.map(one => ({ ...one, light: one.light.map(x => times * x) }));
  const kept = (n: number, one: ReturnType<typeof held>) => keeps(whole.full, brighter(one.seen, litOf(one)), acrossPx(n, one.offM));
  // source: OURS, sprays cover the largest share of their place at which the crown is as even as the grown one; less than the last would only blur it
  const share = SHARES.find(one => kept(COARSE, held(whole, whole.lay(COARSE), one)).grain <= EVEN) ?? SHARES.at(-1)!;
  const all = trees.map(tree => STEPS.map(n => held(tree, tree.lay(n), share))), off = STEPS.map((_, i) => Math.max(...all.map((one, stand) => one[i]!.offM / Math.max(0.1, trees[stand]!.crown[0]))));
  const first = held(whole, whole.before(), share).size;
  return { first, share, blossom: blossomSeen(standingLeaves({ species, stand: 0, g: 10 }, FULL), whole.reachM, SIDE), lit: all[0]!.map(litOf), all, off, steps: all[0]!.map((one, i) => kept(STEPS[i]!, one)), trunk: trees[0]!.trunk() };
}
const save = (file: string, all: Record<string, unknown>) => writeFileSync(file, '{\n' + Object.entries(all).sort(([a], [b]) => a < b ? -1 : 1).map(([id, one]) => `  ${JSON.stringify(id)}: ${JSON.stringify(one, (_, x: unknown) => typeof x === 'number' ? short(x) : x)}`).join(',\n') + '\n}\n');
// source: OURS, a run takes so long at the most and the next goes on where it ended, for others wait on the same Mac
const LONGEST_MS = slices > 1 ? Infinity : 420_000, began = performance.now();
if (JOIN) {
  for (const name of readdirSync(JOIN, { recursive: true }).map(String)) if (name.endsWith('sprays.json')) Object.assign(rows, read(`${JOIN}/${name}`)); else if (name.endsWith('shows.json')) Object.assign(checks, read(`${JOIN}/${name}`));
  save(FILE, rows); save(CHECK, checks);
}
const waiting = Object.keys(TREES).filter(id => !(id in rows && id in checks)).sort().filter((_, i) => i % slices === slice - 1);
if (JOIN) console.log(Object.keys(rows).length, 'kinds in the table,', waiting.length, 'without a row');
for (const species of JOIN ? [] : some.length ? some : waiting) {
  if (performance.now() - began > LONGEST_MS) { console.log('not through yet: run it again'); break; }
  const from = performance.now(), { first, share, blossom, lit, all, off, steps, trunk } = measured(species);
  const unfit = STEPS.filter((_, i) => overLimit(JSON.parse(JSON.stringify(steps[i], (_, x: unknown) => typeof x === 'number' ? short(x) : x)) as Shows, i).length);
  rows[species] = { size: all.map(one => one.map(({ size: [side, above] }): SpraySize => [short(side), short(above)])), off: off.map(short), ...unfit.length && { unfit }, first: [short(first[0]), short(first[1])], share, lit: lit.map(short), ...blossom > 0 && { blossom: short(blossom) } };
  checks[species] = { steps, trunk };
  console.log(species, '| off', off.map(x => x.toFixed(3)).join(' '), '| share', share, '| blossom', blossom.toFixed(3), '| lit', lit.map(x => x.toFixed(2)).join(' '), '| first', first.map(x => x.toFixed(2)).join(' '), ...unfit.length ? ['| UNFIT', unfit.join()] : [], '| trunk', (100 * trunk).toFixed(0), '|', steps.map(s => `grain ${s.grain.toFixed(2)} outline ${s.outline.toFixed(2)} sky ${s.sky.toFixed(2)} cover ${(100 * s.cover).toFixed(0)} light ${(100 * s.light).toFixed(0)} wood ${(100 * s.wood).toFixed(0)}`).join(' | '), Math.round(performance.now() - from), 'ms');
  save(FILE, rows); save(CHECK, checks);
}
