import type { Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { mixed } from '../patterns/light';
import type { WorldKind } from './globe';

// source: planet-lava globe.ts, what each of its colours is on Io; its melts and crusts are basalt
export const LAVA_SOILS: Record<WorldKind, readonly Mixture[]> = {
  io: ['yellow sulphur', 'orange sulphur', 'olive sulphur', 'fresh sulphur dioxide frost', 'fresh plume fallout', 'black lava crust'],
  magma: ['black lava crust', 'hot basalt'],
  young: ['black lava crust', 'hot basalt'],
};

type Colour = readonly number[];
const solve = (rows: readonly Colour[], colour: Colour): number[] | undefined => {
  const n = rows.length, m = rows.map((a, i) => [...rows.map((b, j) => a.reduce((sum, x, c) => sum + x * b[c]!, i === j ? 1e-9 : 0)), a.reduce((sum, x, c) => sum + x * colour[c]!, 0)]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const k = m[j]![i]! / m[i]![i]!;
    for (let c = i; c <= n; c++) m[j]![c]! -= k * m[i]![c]!;
  }
  const part = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) part[i] = (m[i]![n]! - part.reduce((sum, x, j) => j > i ? sum + x * m[i]![j]! : sum, 0)) / m[i]![i]!;
  return part.every(x => x >= 0) ? part : undefined;
};

export function unmixed(colour: Colour, soils: readonly Mixture[]): readonly number[] {
  const sent = soils.map(name => mixed(name));
  let best: { off: number; parts: number[] } | undefined;
  for (let set = 1; set < 1 << soils.length; set++) {
    const some = sent.flatMap((_, i) => set >> i & 1 ? [i] : []);
    // source: Lawson and Hanson 1974, a non-negative least squares answer in three bands needs three soils at most
    if (some.length > 3) continue;
    // source: the shares of an area are its whole at most; what they do not fill is the shade between
    let part = solve(some.map(i => sent[i]!), colour);
    if (!part || part.reduce((a, b) => a + b, 0) > 1) {
      const last = sent[some.at(-1)!]!, others = solve(some.slice(0, -1).map(i => sent[i]!.map((x, c) => x - last[c]!)), colour.map((x, c) => x - last[c]!));
      const left = 1 - (others ?? [2]).reduce((a, b) => a + b, 0);
      part = others && left >= 0 ? [...others, left] : undefined;
    }
    if (!part) continue;
    const off = colour.reduce((sum, x, c) => sum + (x - some.reduce((all, i, j) => all + part[j]! * sent[i]![c]!, 0)) ** 2, 0);
    if (best && best.off <= off + 1e-12) continue;
    const parts = soils.map(() => 0);
    some.forEach((i, j) => { parts[i] = part[j]!; });
    best = { off, parts };
  }
  return best!.parts;
}

const known = new Map<WorldKind, Map<string, readonly number[]>>();
export function soilsOfColour(kind: WorldKind, colour: Colour): readonly number[] {
  const held = known.get(kind) ?? new Map<string, readonly number[]>(), key = colour.join();
  known.set(kind, held);
  const parts = held.get(key) ?? unmixed(colour, LAVA_SOILS[kind]);
  held.set(key, parts);
  return parts;
}
