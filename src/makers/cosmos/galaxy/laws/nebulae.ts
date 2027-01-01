import * as det from '../../../../core/math/det';
import { BoundedMap } from '../../../../core/memory/cache';
import { ledger } from '../../../../core/memory/ledger';
import { byName, childOf } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { HA_PER_PHOTON, blastRadius } from '../../../../core/physics/dynamics/blast';
import { YEAR_S, seconds, steps, type Moment } from '../../../../universe/time/clock';
import { nebularTemperature } from '../physics/gas/light/nebula';
import { absorbedRate } from '../physics/gas/light/ionisation';
import { censusSteps, drawCensus, type Census, type Complex, type Region, type Share } from '../physics/nebular/census';
import { CLOUD_ALL, CLOUD_WAIT, CYCLE, cloudDensity, windBubble } from '../physics/nebular/chain';
import { PN_FLOATS, planetaryNebulae } from '../physics/planetary/population';
import { atOnce } from '../slices';
import { patternAt, type GalaxyLaws } from './face';
import type { GalaxyLawsError, NebulaChildKind, NebulaChildRecord, Vec3Kpc } from './types';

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

export function placeOfCensus(laws: GalaxyLaws, at: readonly [number, number, number], moment: Moment): Vec3Kpc {
  const k = laws.structure.units.kpcPerUnit;
  const { turnRad } = patternAt(laws, seconds(moment - laws.record.referenceMoment) / MYR_S);
  const c = det.cos(-turnRad), s = det.sin(-turnRad);
  return [(at[0] * c - at[1] * s) * k, (at[0] * s + at[1] * c) * k, at[2] * k];
}

export const complexAddress = (galaxy: string, c: { readonly slot: number; readonly generation: number }) => `${galaxy}/complex/${c.slot}.${c.generation}`;

type More = Omit<NebulaChildRecord, 'address' | 'parentAddress' | 'parentKind' | 'kind' | 'seed' | 'positionKpc' | 'radiusPc' | 'birthMoment'>;

export function nebulaeAt(laws: GalaxyLaws, moment: Moment, kinds: readonly NebulaChildKind[]): Result<readonly NebulaChildRecord[], GalaxyLawsError> {
  if (kinds.includes('pillars')) return failed({ kind: 'not-in-yet', what: 'pillars' });
  const wanted = new Set(kinds), out: NebulaChildRecord[] = [], galaxy = laws.record.address;
  const some = wanted.size === 1 && wanted.has('hii-region') ? censusAt(laws, moment, 'regions') : undefined, census = some ? succeeded(null) : censusAt(laws, moment);
  if (some && !some.ok) return some;
  if (!census.ok) return census;
  const c = census.value, fronts = c ?? some?.value;
  const make = (
    complex: Complex, tail: string, kind: NebulaChildKind, parentKind: 'young-cluster'
      | 'star',
    parentTail: string, at: readonly [number, number, number], radiusPc: number, more: More) => {
    const root = complexAddress(galaxy, complex);
    out.push({
      address: `${root}/${tail}`, parentAddress: `${root}/${parentTail}`, parentKind, kind,
      seed: byName(childOf(laws.record.seed, 'place', complex.slot), 'part', `${complex.generation}/${tail}`),
      positionKpc: placeOfCensus(laws, at, moment), radiusPc, oxygenOh12: complex.logZ + 8.69, ...more,
      ...more.ageMyr !== undefined && { birthMoment: moment - steps(more.ageMyr * MYR_S) },
    });
  };
  if (fronts && wanted.has('hii-region')) for (const r of fronts.regions) {
    const x = fronts.complexes[r.complex]!, k = r.members[0]!.k;
    make(x, `region/${k}`, 'hii-region', 'young-cluster', `cluster/${k}`, r.at, r.radiusPc, {
      ageMyr: r.ageMyr, massMsun: r.msun, densityHCm3: r.n, temperatureK: nebularTemperature(x.logZ + 8.69),
      ionisingPhotonsPerS: r.q * fronts.scale, hAlphaErgPerS: HA_PER_PHOTON * r.held * fronts.scale, progenitorMassMsun: r.star,
    });
  }
  if (c && wanted.has('wind-bubble')) {
    for (const w of c.wolfRayet) {
      const x = c.complexes[w.complex]!, id = `wolf-rayet/${Math.round(w.msun * 1e6)}`;
      make(x, `bubble/${id}`, 'wind-bubble', 'star', `star/${id}`, w.at, windBubble(w.sinceMyr), { ageMyr: w.sinceMyr, progenitorMassMsun: w.msun, subtype: 'wolf-rayet' });
    }
    for (const h of c.holes) {
      const x = c.complexes[h.complex]!;
      make(x, 'bubble/all', 'wind-bubble', 'young-cluster', 'cluster/0', x.at, h.radiusPc, { ageMyr: x.ageMyr, massMsun: x.msun, subtype: 'superbubble' });
    }
  }
  if (c && wanted.has('supernova-remnant')) for (const b of c.blasts) {
    const x = c.complexes[b.complex]!, id = `supernova/${Math.round(b.msun * 1e6)}`;
    // source: physics/blast.ts: time in kyr, H per cm^3 of the gas it runs into
    make(x, id, 'supernova-remnant', 'star', `star/${id}`, b.at, blastRadius(b.ageKyr, Math.max(0.03, x.discN)), { ageMyr: b.ageKyr / 1000, progenitorMassMsun: b.msun, densityHCm3: x.discN });
  }
  if (c && wanted.has('dark-cloud')) for (const d of c.clouds) {
    const x = c.complexes[d.complex]!, waiting = x.ageMyr >= CYCLE - CLOUD_WAIT;
    make(x, 'cloud', 'dark-cloud', 'young-cluster', 'cluster/0', x.at, d.radiusPc, {
      // source: physics/nebular/chain.ts: a cloud waits CLOUD_WAIT before its first stars and lasts CLOUD_ALL
      ageMyr: Math.min(CLOUD_ALL, waiting ? x.ageMyr - (CYCLE - CLOUD_WAIT) : x.ageMyr + CLOUD_WAIT),
      massMsun: d.msun, densityHCm3: cloudDensity(d.msun), subtype: d.active ? 'star-forming' : 'starless',
    });
  }
  if (wanted.has('planetary-nebula')) {
    const p = planetaryNebulae(laws.structure), k = laws.structure.units.kpcPerUnit;
    for (let i = 0; i < p.count; i++) {
      const o = i * PN_FLOATS, id = p.ids[i]!, address = `${galaxy}/planetary/${id}`;
      out.push({
        address, parentAddress: `${address}/star`, parentKind: 'star', kind: 'planetary-nebula', seed: id,
        positionKpc: [p.data[o]! * k, p.data[o + 1]! * k, p.data[o + 2]! * k],
        radiusPc: p.data[o + 3]!, oIii5007ErgPerS: p.data[o + 4]!, hAlphaErgPerS: p.data[o + 5]!, nIi6584ErgPerS: p.data[o + 6]!,
      });
    }
  }
  return succeeded(out);
}
