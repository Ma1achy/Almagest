// npx vite-node tools/build/tables/tree-sprays.ts [species...]: for the trees that are not in the table, or for those named, how flat the leaves of each tree lie, how large its sprays must be to hide as much as the grown tree at four ages, and how far each step is off
import { readFileSync, writeFileSync } from 'node:fs';
import { TREES } from '../../../src/makers/life/flora/trees/all';
import { beside } from '../../../src/engine/simulate/surface/bunches';
import { boughs } from '../../../src/engine/simulate/life/tree/boughs';
import { SPRAY_STEPS } from '../../../src/engine/simulate/life/tree/sprays';
import { limbSurface, spraySurface } from '../../../src/engine/simulate/life/tree/drawn';
import { formOf, STANDS, standingLeaves, timber } from '../../../src/engine/simulate/life/tree/form';
import { partsOf } from '../../../src/engine/simulate/life/tree/parts';

const FILE = 'src/engine/simulate/life/tree/sprays.json', some = process.argv.slice(2).filter(id => id in TREES), rows = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, { lies: number; onLeaves?: true; size: number[][]; off: number[] }>;
const short = (x: number) => Number(x.toPrecision(3)), NEAR_WOOD = 5, ROUNDS = 3, AT = 2400, LYING = [0, 0.5, 1, 2, 4, 8];
// source: OURS, a crown that its marks tell worse than this, in radii, is tried along its grown leaves
const BADLY = 0.08, MOST = 4;
function measured(species: string, onLeaves: boolean) {
  const trees = STANDS.map((_, stand) => {
    const key = { species, stand, g: 10 }, told = boughs(key, undefined, onLeaves), { crown } = partsOf(key), { reachM, S: { leaf: { L: leafM } } } = formOf(key), limbs = limbSurface(told), near = beside(standingLeaves(key), timber(key, NEAR_WOOD), reachM, leafM);
    return { crown, see: (sprays: ReturnType<typeof spraySurface>, size: number) => near([sprays.held(size), limbs]), sprays: (n: number, lies: number) => spraySurface(told, crown, n, lies) };
  });
  const held = ({ see }: (typeof trees)[number], sprays: ReturnType<typeof spraySurface>) => {
    let size = 1, seen = see(sprays, 1);
    for (let round = 0; round < ROUNDS && Math.abs(seen.sides - 1) > 0.01; round++) { size = Math.min(MOST, Math.max(1 / MOST, size / Math.sqrt(seen.sides))); seen = see(sprays, size); }
    return { size, seen };
  };
  const tried = LYING.map(lies => ({ lies, top: trees.slice(0, 2).map(tree => held(tree, tree.sprays(AT, lies)).seen.top).reduce((a, b) => a + b) / 2 })), { lies } = tried.reduce((a, b) => Math.abs(b.top - 1) < Math.abs(a.top - 1) ? b : a);
  const all = trees.map(tree => SPRAY_STEPS.map(n => held(tree, tree.sprays(n, lies)))), off = SPRAY_STEPS.map((_, i) => Math.max(...all.map((one, stand) => Math.max(one[i]!.seen.projectedM, one[i]!.seen.appearanceM) / Math.max(0.1, trees[stand]!.crown[0]))));
  return { trees, tried, lies, all, off, onLeaves };
}
// source: OURS, a run takes so long at the most and the next goes on where it ended, for others wait on the same Mac
const LONGEST_MS = 480_000, began = performance.now();
for (const species of some.length ? some : Object.keys(TREES).filter(id => !(id in rows)).sort()) {
  if (performance.now() - began > LONGEST_MS) { console.log('not through yet: run it again'); break; }
  const from = performance.now(), byMarks = measured(species, false), along = byMarks.off[2]! > BADLY ? measured(species, true) : undefined, { trees, tried, lies, all, off, onLeaves } = along && along.off[2]! < byMarks.off[2]! ? along : byMarks;
  rows[species] = { lies, ...onLeaves && { onLeaves: true as const }, size: all.map(one => one.map(({ size }) => short(size))), off: off.map(short) };
  console.log(species, onLeaves ? 'on leaves' : '', 'lies', lies, 'top', tried.map(x => x.top.toFixed(2)).join(' '), '| size at 600 and 9600', all.map(one => `${one[1]!.size.toFixed(2)} ${one[3]!.size.toFixed(2)}`).join(', '), '| off, radii', off.map(x => x.toFixed(3)).join(' '), '| m', off.map(x => (x * trees[0]!.crown[0]).toFixed(2)).join(' '), Math.round(performance.now() - from), 'ms');
  writeFileSync(FILE, '{\n' + Object.entries(rows).sort(([a], [b]) => a < b ? -1 : 1).map(([id, one]) => `  ${JSON.stringify(id)}: ${JSON.stringify(one)}`).join(',\n') + '\n}\n');
}
