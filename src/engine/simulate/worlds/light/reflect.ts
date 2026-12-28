import type { Body } from '../../../../universe/systems/record';
import type { Sphere } from '../scene';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { each } from '../../../../core/math/geometry/components';

export function sentAt(table: Table, um: number): number {
  const i = table.findIndex(p => p[0] >= um);
  if (i <= 0) return table[i < 0 ? table.length - 1 : 0]![1];
  const [a, b] = [table[i - 1]!, table[i]!];
  return a[1] + (b[1] - a[1]) * (um - a[0]) / (b[0] - a[0]);
}
export type Table = readonly (readonly [um: number, share: number])[];
// source: ESTIMATE, rough planetary/lunar reflectance spectra (from memory)
const REFLECT: Record<string, Table> = {
  cream: [[.3, .28], [.4, .35], [.5, .47], [.6, .55], [.7, .53], [.73, .38], [.76, .5], [.89, .12], [.94, .4], [1.2, .2], [1.6, .2], [2.2, .05], [5, .05]],
  blue: [[.3, .5], [.4, .56], [.48, .55], [.54, .44], [.58, .4], [.62, .22], [.66, .2], [.73, .06], [.89, .02], [1.2, .04], [1.6, .05], [2.2, .01], [5, .02]],
  white: [[.3, .7], [.45, .78], [.7, .78], [1, .72], [1.5, .4], [2, .2], [3, .05], [5, .04]],
  clear: [[.3, .22], [.4, .16], [.5, .09], [.59, .03], [.7, .03], [.77, .01], [1, .02], [5, .02]],
  sulphur: [[.3, .35], [.38, .48], [.45, .66], [.55, .78], [.7, .83], [1, .82], [1.5, .55], [2, .4], [3, .05], [5, .04]],
  sea: [[.3, .33], [.4, .32], [.48, .27], [.55, .24], [.65, .235], [.8, .27], [1, .27], [1.4, .1], [1.6, .16], [2.2, .1], [5, .03]],
  ice: [[.3, .5], [.4, .62], [.5, .69], [.7, .7], [.9, .68], [1.05, .6], [1.3, .55], [1.5, .15], [1.8, .3], [2, .08], [2.2, .15], [3, .02], [5, .03]],
  stained: [[.3, .16], [.4, .24], [.5, .33], [.6, .4], [.8, .44], [1.05, .42], [1.3, .4], [1.5, .2], [2, .15], [2.2, .2], [3, .03], [5, .04]],
  rock: [[.3, .06], [.4, .09], [.5, .12], [.6, .16], [.75, .19], [1, .2], [1.6, .24], [2.2, .23], [5, .06]],
  soot: [[.3, .032], [.5, .04], [.7, .05], [1, .06], [2.2, .08], [5, .04]],
};
export const colour = (b: Body): Table => REFLECT[b.make === 'giant' ? b.warmth < 170 ? 'cream' : b.warmth < 350 ? 'white' : 'clear' : b.make === 'neptune' ? b.warmth < 110 ? 'blue' : b.warmth < 350 ? 'white' : 'clear'
  : b.make === 'cloud' ? 'sulphur' : b.make === 'ice' ? b.kind === 'dwarf' || b.id.length % 2 ? 'stained' : 'ice' : b.make as 'rock' | 'sea' | 'soot'] ?? REFLECT.rock!;
export const bond = (t: Table) => { const w = [[.35, .1], [.45, .18], [.55, .18], [.65, .15], [.8, .18], [1.1, .12], [1.6, .06], [2.2, .03]] as const; return w.reduce((a, [um, k]) => a + k * sentAt(t, um), 0); };
export const whiteOf = (b: Body): readonly [number, number, number] => { const t = colour(b); return [sentAt(t, .61), sentAt(t, .55), sentAt(t, .465)]; };

export const sentIn = (table: NonNullable<Sphere['reflects']>, bands: Bands): Vector3 => each(c => {
  const all = bands.channels[c]!.reduce((a, [, w]) => a + w, 0);
  return all ? bands.channels[c]!.reduce((a, [um, w]) => a + w * sentAt(table, um / (1 + bands.z)), 0) / all : 0;
});
