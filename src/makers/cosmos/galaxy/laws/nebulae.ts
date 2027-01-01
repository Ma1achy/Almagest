import { BoundedMap } from '../../../../core/memory/cache';
import { ledger } from '../../../../core/memory/ledger';
import { failed, succeeded, type Result } from '../../../../core/result';
import { YEAR_S, seconds, type Moment } from '../../../../universe/time/clock';
import { absorbedRate } from '../physics/gas/light/ionisation';
import type { CensusSelection } from '../physics/nebular/census-selection';
import { censusSteps, drawCensus, type Census, type Complex, type Region, type Share } from '../physics/nebular/census';
import { nebulaChildren } from './nebula-children';
import { atOnce } from '../slices';
import type { GalaxyLaws } from './face';
import type { GalaxyLawsError, NebulaChildKind, NebulaChildRecord } from './types';

const ACTIVITY = 1;
const MYR_S = 1e6 * YEAR_S;

// source: seed 1 at 10/273/448/247/0 in Node, 35 MB as sent for 87,496 complexes and what is on them
const COMPLEX_BYTES = 450;
const censuses = ledger.map<string, Census | null>('galaxy censuses', census => COMPLEX_BYTES * (census?.complexes.length ?? 0));
const numbers = new WeakMap<GalaxyLaws, number>();
let opened = 0;
function nameOf(laws: GalaxyLaws, moment: Moment): string {
  let number = numbers.get(laws);
  if (number === undefined) numbers.set(laws, number = ++opened);
  return number + '/' + moment;
}

export type Regions = Pick<Census, 'complexes' | 'regions' | 'scale'>;
const bySlot = new WeakMap<GalaxyLaws, BoundedMap<string, Regions>>();

function slotsOf(laws: GalaxyLaws) {
  let slots = bySlot.get(laws);
  if (!slots) bySlot.set(laws, slots = new BoundedMap(2));
  return slots;
}
export function keepRegions(laws: GalaxyLaws, moment: Moment, regions: Regions): void { slotsOf(laws).set(moment + '/regions', regions); }
export interface RegionShare extends Pick<Regions, 'complexes' | 'regions'> { readonly photons: readonly (readonly [slot: number, perS: number])[]; readonly ratePerS: number }
export function* regionShareSteps({ structure, record, meeting }: GalaxyLaws, moment: Moment, share: Share): Generator<void, Result<RegionShare | null, GalaxyLawsError>> {
  if (meeting) return failed(MEETING);
  const { gas } = structure;
  if (!gas) return succeeded(null);
  const drawn = yield* censusSteps(grown({ structure, record }, moment), gas, ACTIVITY, share), { complexes, regions } = regionsAlone(drawn);
  return succeeded({ complexes, regions, ratePerS: absorbedRate(gas, ACTIVITY),
    photons: drawn.complexes.flatMap(({ slot }, i): [number, number][] => drawn.qOf[i] ? [[slot, drawn.qOf[i]!]] : []) });
}
export function joinRegions(shares: readonly RegionShare[]): Regions {
  const complexes = shares.flatMap(share => share.complexes), regions: Region[] = [];
  let before = 0;
  for (const share of shares) {
    for (const region of share.regions) regions.push({ ...region, complex: region.complex + before });
    before += share.complexes.length;
  }
  regions.sort((a, b) => b.held - a.held || complexes[a.complex]!.slot - complexes[b.complex]!.slot);
  const perS = shares.flatMap(share => share.photons).sort(([a], [b]) => a - b).reduce((sum, [, q]) => sum + q, 0);
  return regionsAlone({ complexes, regions, scale: perS > 0 ? shares[0]!.ratePerS / perS : 0 });
}
export function regionsAlone({ complexes, regions, scale }: Regions): Regions {
  const at = new Map<number, number>(), used: Complex[] = [];
  const place = (complex: number) => { let to = at.get(complex); if (to === undefined) { at.set(complex, to = used.length); used.push(complexes[complex]!); } return to; };
  return { regions: regions.map(region => ({ ...region, complex: place(region.complex) })), complexes: used, scale };
}

const MEETING = { kind: 'not-in-yet', what: 'nebulae of galaxies that are meeting' } as const;
function grown({ structure, record }: Pick<GalaxyLaws, 'structure' | 'record'>, moment: Moment) {
  const stellarTimeMyr = (structure.params.stellarTimeMyr ?? 0) + seconds(moment - record.referenceMoment) / MYR_S;
  return { ...structure, params: { ...structure.params, stellarTimeMyr } };
}

export function* censusAtSteps(laws: GalaxyLaws, moment: Moment): Generator<void, Result<Census | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const name = nameOf(laws, moment), had = censuses.get(name), { gas } = laws.structure;
  if (had !== undefined) return succeeded(had);
  const made = gas ? yield* censusSteps(grown(laws, moment), gas, ACTIVITY) : null;
  return succeeded(censuses.set(name, made));
}

export function* regionsAtSteps(laws: GalaxyLaws, moment: Moment): Generator<void, Result<Regions | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const had = censuses.get(nameOf(laws, moment)), { gas } = laws.structure, name = moment + '/regions';
  if (had !== undefined) return succeeded(had);
  if (!gas) return succeeded(null);
  const kept = slotsOf(laws).get(name);
  if (kept) return succeeded(kept);
  const made = yield* censusSteps(grown(laws, moment), gas, ACTIVITY, 'regions');
  slotsOf(laws).set(name, made);
  return succeeded(made);
}

export function censusAt(laws: GalaxyLaws, moment: Moment): Result<Census | null, GalaxyLawsError>;
export function censusAt(laws: GalaxyLaws, moment: Moment, slot: number | 'regions' | undefined): Result<Regions | null, GalaxyLawsError>;
export function censusAt(laws: GalaxyLaws, moment: Moment, slot?: number | 'regions'): Result<Regions | null, GalaxyLawsError> {
  if (slot === undefined) return atOnce(censusAtSteps(laws, moment));
  if (slot === 'regions') return atOnce(regionsAtSteps(laws, moment));
  if (laws.meeting) return failed(MEETING);
  const had = censuses.get(nameOf(laws, moment)), { gas } = laws.structure;
  if (had !== undefined) return succeeded(had);
  if (!gas) return succeeded(null);
  const slots = slotsOf(laws);
  return succeeded(slots.get(moment + '/regions') ?? slots.getOrMake(moment + '/' + slot, () => drawCensus(grown(laws, moment), gas, ACTIVITY, slot)));
}

export type NebulaBirths = Pick<Census, 'complexes' | 'regions' | 'blasts' | 'clouds' | 'holes' | 'wolfRayet'>;

export function* selectedCensusSteps(laws: GalaxyLaws, moment: Moment, selection: number | CensusSelection): Generator<void, Result<NebulaBirths | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const { gas } = laws.structure;
  return succeeded(gas ? yield* censusSteps(grown(laws, moment), gas, ACTIVITY, selection) : null);
}

export function nebulaeAt(laws: GalaxyLaws, moment: Moment, kinds: readonly NebulaChildKind[]): Result<readonly NebulaChildRecord[], GalaxyLawsError> {
  if (kinds.includes('pillars')) return failed({ kind: 'not-in-yet', what: 'pillars' });
  const wanted = new Set(kinds);
  const some = wanted.size === 1 && wanted.has('hii-region') ? censusAt(laws, moment, 'regions') : undefined, census = some ? succeeded(null) : censusAt(laws, moment);
  if (some && !some.ok) return some;
  if (!census.ok) return census;
  return succeeded(nebulaChildren(laws, moment, wanted, census.value, census.value ?? some?.value ?? null));
}
