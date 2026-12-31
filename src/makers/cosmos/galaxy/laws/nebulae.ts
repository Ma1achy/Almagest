import { BoundedMap } from '../../../../core/memory/cache';
import { byName, childOf } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { HA_PER_PHOTON, blastRadius } from '../../../../core/physics/dynamics/blast';
import { YEAR_S, seconds, steps, type Moment } from '../../../../universe/time/clock';
import { nebularTemperature } from '../physics/gas/light/nebula';
import { censusSteps, drawCensus, type Census, type Complex } from '../physics/nebular/census';
import { CLOUD_ALL, CLOUD_WAIT, CYCLE, cloudDensity, windBubble } from '../physics/nebular/chain';
import { PN_FLOATS, planetaryNebulae } from '../physics/planetary/population';
import { atOnce } from '../slices';
import { patternAt, type GalaxyLaws } from './face';
import type { GalaxyLawsError, NebulaChildKind, NebulaChildRecord, Vec3Kpc } from './types';

const ACTIVITY = 1;
const MYR_S = 1e6 * YEAR_S;

const KEPT = new WeakMap<GalaxyLaws, BoundedMap<Moment, Census | null>>();

type Regions = Pick<Census, 'complexes' | 'regions'>;
const bySlot = new WeakMap<GalaxyLaws, BoundedMap<string, Regions>>();

const MEETING = { kind: 'not-in-yet', what: 'nebulae of galaxies that are meeting' } as const;
function keptOf(laws: GalaxyLaws) {
  let kept = KEPT.get(laws);
  if (!kept) KEPT.set(laws, kept = new BoundedMap(2));
  return kept;
}
function grown({ structure, record }: GalaxyLaws, moment: Moment) {
  const stellarTimeMyr = (structure.params.stellarTimeMyr ?? 0) + seconds(moment - record.referenceMoment) / MYR_S;
  return { ...structure, params: { ...structure.params, stellarTimeMyr } };
}

export function* censusAtSteps(laws: GalaxyLaws, moment: Moment): Generator<void, Result<Census | null, GalaxyLawsError>> {
  if (laws.meeting) return failed(MEETING);
  const kept = keptOf(laws), had = kept.get(moment), { gas } = laws.structure;
  if (had !== undefined) return succeeded(had);
  const made = gas ? yield* censusSteps(grown(laws, moment), gas, ACTIVITY) : null;
  kept.set(moment, made);
  return succeeded(made);
}

export function censusAt(laws: GalaxyLaws, moment: Moment): Result<Census | null, GalaxyLawsError>;
export function censusAt(laws: GalaxyLaws, moment: Moment, slot: number | 'regions' | undefined): Result<Regions | null, GalaxyLawsError>;
export function censusAt(laws: GalaxyLaws, moment: Moment, slot?: number | 'regions'): Result<Regions | null, GalaxyLawsError> {
  if (slot === undefined) return atOnce(censusAtSteps(laws, moment));
  if (laws.meeting) return failed(MEETING);
  const kept = keptOf(laws), had = kept.get(moment), { gas } = laws.structure;
  if (had !== undefined) return succeeded(had);
  if (!gas) return succeeded(null);
  let slots = bySlot.get(laws);
  if (!slots) bySlot.set(laws, slots = new BoundedMap(kept.limit));
  return succeeded(slots.get(moment + '/regions') ?? slots.getOrMake(moment + '/' + slot, () => drawCensus(grown(laws, moment), gas, ACTIVITY, slot)));
}

export function placeOfCensus(laws: GalaxyLaws, at: readonly [number, number, number], moment: Moment): Vec3Kpc {
  const k = laws.structure.units.kpcPerUnit;
  const { turnRad } = patternAt(laws, seconds(moment - laws.record.referenceMoment) / MYR_S);
  const c = Math.cos(-turnRad), s = Math.sin(-turnRad);
  return [(at[0] * c - at[1] * s) * k, (at[0] * s + at[1] * c) * k, at[2] * k];
}

export const complexAddress = (galaxy: string, c: { readonly slot: number; readonly generation: number }) => `${galaxy}/complex/${c.slot}.${c.generation}`;

type More = Omit<NebulaChildRecord, 'address' | 'parentAddress' | 'parentKind' | 'kind' | 'seed' | 'positionKpc' | 'radiusPc' | 'birthMoment'>;

export function nebulaeAt(laws: GalaxyLaws, moment: Moment, kinds: readonly NebulaChildKind[]): Result<readonly NebulaChildRecord[], GalaxyLawsError> {
  if (kinds.includes('pillars')) return failed({ kind: 'not-in-yet', what: 'pillars' });
  const wanted = new Set(kinds), out: NebulaChildRecord[] = [], galaxy = laws.record.address;
  const census = censusAt(laws, moment);
  if (!census.ok) return census;
  const c = census.value;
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
  if (c && wanted.has('hii-region')) for (const r of c.regions) {
    const x = c.complexes[r.complex]!, k = r.members[0]!.k;
    make(x, `region/${k}`, 'hii-region', 'young-cluster', `cluster/${k}`, r.at, r.radiusPc, {
      ageMyr: r.ageMyr, massMsun: r.msun, densityHCm3: r.n, temperatureK: nebularTemperature(x.logZ + 8.69),
      ionisingPhotonsPerS: r.q * c.scale, hAlphaErgPerS: HA_PER_PHOTON * r.held * c.scale, progenitorMassMsun: r.star,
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
