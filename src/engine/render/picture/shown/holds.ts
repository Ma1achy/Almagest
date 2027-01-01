import type { FlatScene } from '../../debug-picture/scene';
import type { HostName } from '../../frame/hosts';
import type { LightScene } from '../contract';

const LAYING: readonly HostName[] = ['surface', 'water', 'solid'];
export interface ShownParts { readonly light?: LightScene; readonly flat?: FlatScene; laidRows(part: HostName): number; readonly carried: string }

// source: OURS, a thing of many pieces that come and go with their distance is one thing by the first word of its address; all else is told apart by the whole of it
const named = (address: string) => /^[a-z][a-z-]*(?=\/)/.exec(address)?.[0] ?? address;

export function holdsOf({ light, flat, laidRows, carried }: ShownParts): readonly string[] {
  const kinds = new Set([...flat?.solids.items.keys() ?? []].map(key => key.split('|').at(-2) ?? key));
  return [...new Set([
    ...[...light?.customVolumes ?? [], ...light?.volumes ?? []].map(({ address }) => 'volume ' + named(address)),
    ...(light?.surfaces ?? []).map(({ address }) => 'surface ' + address),
    ...(light?.far ?? []).map(({ address }) => 'far light ' + address),
    ...light?.framePointBatches.some(({ count }) => count > 0) ? ['stars'] : [],
    ...light?.webLight?.count ? ['galaxies of the web'] : [],
    ...carried.split('').flatMap((there, i) => there === '1' ? ['hits of host ' + i] : []),
    ...LAYING.flatMap(part => laidRows(part) ? ['laid ' + part] : []),
    ...flat?.soil.count ? ['ground'] : [], ...flat?.water.count ? ['water'] : [],
    ...[...kinds].map(kind => 'thing ' + kind),
  ])].sort();
}

// source: OURS, an eye that looks within this much of where it looked at the start sees the same things
const SAME_WAY = 1 - 1e-4;
export interface Lacked { readonly what: string; readonly frames: number; readonly first: number; readonly last: number }
export class HoldsWatch {
  private readonly lacked = new Map<string, Lacked>();
  private frames = 0;
  constructor(private readonly holds: readonly string[], private readonly looked: ArrayLike<number>) {}

  see(holds: readonly string[], lacks: readonly string[], looks: ArrayLike<number>): void {
    const same = [0, 3, 6].every(row => [0, 1, 2].reduce((sum, i) => sum + looks[row + i]! * this.looked[row + i]!, 0) > SAME_WAY);
    if (!same) return;
    const frame = ++this.frames, there = new Set(holds);
    for (const what of [...this.holds.filter(one => !there.has(one)), ...lacks]) {
      const before = this.lacked.get(what);
      this.lacked.set(what, { what, frames: (before?.frames ?? 0) + 1, first: before?.first ?? frame, last: frame });
    }
  }

  get told() { return { holds: this.holds, frames: this.frames, lacked: [...this.lacked.values()] }; }
}
