import { ledger } from '../../../../core/memory/ledger';
import { failed, succeeded, type Result } from '../../../../core/result';
import { HA_PER_PHOTON } from '../../../../core/physics/dynamics/blast';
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

// source: MEASURED, two galaxies of seed 1 in Node (1 January 2027), the heap after a collection:
// 66 MB for 87,496 complexes and what is on them and 23 MB for 28,328; of regions alone 51 MB for 61,240 and 18 MB for 19,822
const COMPLEX_BYTES = 850;
const censuses = ledger.map<string, Census | null>('galaxy censuses', census => COMPLEX_BYTES * (census?.complexes.length ?? 0));
const numbers = new WeakMap<GalaxyLaws, number>();
let opened = 0;
function nameOf(laws: GalaxyLaws, moment: Moment): string {
  let number = numbers.get(laws);
  if (number === undefined) numbers.set(laws, number = ++opened);
  return number + '/' + moment;
}

export type Regions = Pick<Census, 'complexes' | 'regions' | 'scale'>;
const drawnRegions = ledger.map<string, Regions>('regions of galaxies', ({ complexes }) => COMPLEX_BYTES * complexes.length);
const regionsName = (laws: GalaxyLaws, moment: Moment) => nameOf(laws, moment) + '/regions';
export function keepRegions(laws: GalaxyLaws, moment: Moment, regions: Regions): void { drawnRegions.set(regionsName(laws, moment), regions); }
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

export interface Bright { readonly census: Census | null; readonly gasErgPerS: number; readonly share: number }
export function* brightSteps(laws: GalaxyLaws, moment: Moment, share: number): Generator<void, Result<Bright, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const { gas } = laws.structure, had = censuses.get(nameOf(laws, moment)), census = had ?? (gas ? yield* censusSteps(grown(laws, moment), gas, ACTIVITY) : null);
  const held = census?.regions.reduce((sum, region) => sum + region.held, 0) ?? 0;
  return succeeded({ share, gasErgPerS: HA_PER_PHOTON * held * (census?.scale ?? 0), census: census && { ...census, regions: census.regions.filter(region => region.held >= share * held) } });
}

export function letCensusGo(laws: GalaxyLaws, moment: Moment): void { censuses.delete(nameOf(laws, moment)); }

export function* regionsAtSteps(laws: GalaxyLaws, moment: Moment): Generator<void, Result<Regions | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const had = censuses.get(nameOf(laws, moment)), { gas } = laws.structure, name = regionsName(laws, moment);
  if (had !== undefined) return succeeded(had);
  if (!gas) return succeeded(null);
  const kept = drawnRegions.get(name);
  if (kept) return succeeded(kept);
  const made = yield* censusSteps(grown(laws, moment), gas, ACTIVITY, 'regions');
  return succeeded(drawnRegions.set(name, made));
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
  const name = nameOf(laws, moment) + '/' + slot;
  return succeeded(drawnRegions.get(regionsName(laws, moment)) ?? drawnRegions.get(name) ?? drawnRegions.set(name, drawCensus(grown(laws, moment), gas, ACTIVITY, slot)));
}

export type NebulaBirths = Pick<Census, 'complexes' | 'regions' | 'blasts' | 'clouds' | 'holes' | 'wolfRayet'>;

export function* selectedCensusSteps(laws: GalaxyLaws, moment: Moment, selection: number | CensusSelection): Generator<void, Result<NebulaBirths | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const { gas } = laws.structure;
  return succeeded(gas ? yield* censusSteps(grown(laws, moment), gas, ACTIVITY, selection) : null);
}

export function nebulaeAt(laws: GalaxyLaws, moment: Moment, kinds: readonly NebulaChildKind[], bright?: Bright): Result<readonly NebulaChildRecord[], GalaxyLawsError> {
  const each = eachNebula(laws, moment, kinds, bright);
  return each.ok ? succeeded([...each.value]) : each;
}

export function eachNebula(laws: GalaxyLaws, moment: Moment, kinds: readonly NebulaChildKind[], bright?: Bright): Result<Iterable<NebulaChildRecord>, GalaxyLawsError> {
  if (kinds.includes('pillars')) return failed({ kind: 'not-in-yet', what: 'pillars' });
  const wanted = new Set(kinds);
  const some = !bright && wanted.size === 1 && wanted.has('hii-region') ? censusAt(laws, moment, 'regions') : undefined;
  const census = bright ? succeeded(bright.census) : some ? succeeded(null) : censusAt(laws, moment);
  if (some && !some.ok) return some;
  if (!census.ok) return census;
  return succeeded(nebulaChildren(laws, moment, wanted, census.value, census.value ?? some?.value ?? null, bright));
}
