import { astronomicalUnitM } from '../../../../core/physics/constants';
import { HUNTER_DESIGNS, HUNTER_PARTS, HUNTER_RANGES, placed, type HunterRecord, type PlacedHunter } from '../../../life/star-life/cell/hunter';
import { SHELL_DESIGNS, SHELL_PARTS, SHELL_RANGES, whole, type Mesh, type ShellRecord } from '../../../life/star-life/cell/shell';
import { ANCESTOR_DESIGNS, ANCESTOR_PARTS, ANCESTOR_RANGES, evaluateThermalVoyage, growAncestorHelix, SHELLED_PARTS, SHELLED_RANGES, THERMAL_DRIFTER_DESIGN, TWO_CORE_CARRIER_DESIGN, type Measured, type NumberRange } from '../../../life/star-life/designs';
import { DRUM_ENGINE_DESIGN, DRUM_PARTS, DRUM_RANGES, evaluateDrumEngine } from '../../../life/star-life/flight/drum';
import type { Family } from '../family';
import type { Cause, Original, RecordKind, Span } from '../form';
import { drumSketch, helixSketch, hunterSketch, shellSketch } from '../sketch/star-life';
import { lentNumbers, measuredHandles, type Bounds } from './measured';

type Causes = Readonly<Partial<Record<Cause, Span>>>;
type Parts = Readonly<Record<string, readonly string[]>>;
const boundsOf = (ranges: Readonly<Record<string, NumberRange>>): Record<string, Bounds> => Object.fromEntries(Object.entries(ranges).map(([key, { min, max, unit }]) => [key, { least: min, most: max, unit }]));
const plainBounds = (ranges: Readonly<Record<string, readonly number[]>>): Record<string, Bounds> => Object.fromEntries(Object.entries(ranges).map(([key, [least = 0, most = 0]]) => [key, { least, most, unit: '' }]));

interface Kind<D extends Measured, Built> {
  readonly name: string;
  readonly kind: RecordKind;
  readonly designs: readonly D[];
  readonly ranges: Readonly<Record<string, NumberRange>>;
  readonly parts: Parts;
  readonly of: Pick<Original, 'where'> & { readonly causes: Causes };
  build(design: D): Built;
  rough(design: D): string;
}
function measured<D extends Measured, Built>({ name, kind, designs, ranges, parts, of, build, rough }: Kind<D, Built>): Family<D, Built> {
  const bounds = boundsOf(ranges);
  return {
    name, kind, laws: [], build, rough,
    originals: () => designs.map(body => ({ id: `${kind}:${body.id}`, name: body.name, author: 'owner', credit: body.credit, body, goesWith: ['star life'], imagined: 'life', ...of })),
    handles: ({ numbers }) => measuredHandles(numbers, bounds, parts, ['numbers']),
    lent: (own, slot, donor) => ({ ...own, numbers: lentNumbers(own.numbers, donor.numbers, parts[slot]) }),
    named: (design, id, called) => ({ ...design, id, name: called }),
  };
}
// source: STAR-LIFE.md part 3: old, quiet stars, one to three thousand million years
const OLD_STARS = { where: 'star', causes: { time: [1, 1.5, 20, 40] } } as const;

export const ancestors = measured({ name: 'naked ancestor', kind: 'creature', designs: ANCESTOR_DESIGNS, ranges: ANCESTOR_RANGES, parts: ANCESTOR_PARTS, of: OLD_STARS, build: d => growAncestorHelix(d), rough: d => helixSketch(growAncestorHelix(d)) });
const TRIP_M = 0.72 * astronomicalUnitM;
export const shelled = measured({
  name: 'life in a shell', kind: 'creature', designs: [TWO_CORE_CARRIER_DESIGN, THERMAL_DRIFTER_DESIGN], ranges: SHELLED_RANGES, parts: SHELLED_PARTS, of: OLD_STARS,
  build: d => evaluateThermalVoyage(d, TRIP_M), rough: ({ numbers }) => shellSketch(numbers.shellRadiusUm, numbers.coatThicknessNm / 1000, numbers.coresInShell),
});
export const drums = measured({ name: 'drum engine', kind: 'machine', designs: [DRUM_ENGINE_DESIGN], ranges: DRUM_RANGES, parts: DRUM_PARTS, of: { where: 'space', causes: {} }, build: d => evaluateDrumEngine(d), rough: ({ numbers }) => drumSketch(numbers.outerDiameterM, numbers.drumLengthM) });

interface Seeded extends Readonly<Record<string, number>> { readonly seed: number }
interface Shaped<T extends Seeded, Built> { readonly name: string; readonly of: Pick<Original, 'where'> & { readonly causes: Causes }; readonly designs: Readonly<Record<string, T>>; readonly ranges: Readonly<Record<string, readonly number[]>>; readonly parts: Parts; build(design: T): Built; rough(design: T): string }
const CREDIT = 'Astrophage and Taumoeba are Andy Weir\'s, Project Hail Mary; the plasma variant is the owner\'s';
const NAMES: Readonly<Record<string, string>> = { astrophage: 'Astrophage', taumoeba: 'Taumoeba' };
function shaped<T extends Seeded, Built>({ name, of, designs, ranges, parts, build, rough }: Shaped<T, Built>): Family<T, Built> {
  const bounds = plainBounds(ranges);
  return {
    name, kind: 'creature', laws: [], build, rough,
    originals: () => Object.entries(designs).map(([id, body]) => ({ id: `creature:${id}`, name: NAMES[id] ?? `${name}, ${id}`, author: 'owner', credit: CREDIT, body, goesWith: ['star life'], imagined: 'life', ...of })),
    handles: body => measuredHandles(body, bounds, parts),
    lent: (own, slot, donor) => lentNumbers(own, donor, parts[slot]),
    named: body => body,
  };
}
const SHELL_FINE = 3;
export const shells: Family<ShellRecord, Mesh> = shaped({ name: 'shell', of: OLD_STARS, designs: SHELL_DESIGNS, ranges: SHELL_RANGES, parts: SHELL_PARTS, build: d => whole(d, SHELL_FINE), rough: d => shellSketch(5, 0.1 + 0.2 * d.worn, 1) });
const HUNTER_FINE = 40;
const hunterAlone = (d: HunterRecord): PlacedHunter => placed(d, [0, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], { n: HUNTER_FINE, kinds: 0, stuffs: 0 });
export const hunters: Family<HunterRecord, PlacedHunter> = shaped({ name: 'hunter', of: { where: 'cloud', causes: {} }, designs: HUNTER_DESIGNS, ranges: HUNTER_RANGES, parts: HUNTER_PARTS, build: hunterAlone, rough: d => hunterSketch(d.arms, d.reach) });
