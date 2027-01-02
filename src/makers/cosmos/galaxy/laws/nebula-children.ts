import { HA_PER_PHOTON, blastRadius } from '../../../../core/physics/dynamics/blast';
import { YEAR_S, steps, type Moment } from '../../../../universe/time/clock';
import { nebularTemperature } from '../physics/gas/light/nebula';
import type { Complex } from '../physics/nebular/census';
import { beforeBirth } from '../physics/nebular/recruits';
import { CLOUD_ALL, CLOUD_WAIT, CYCLE, cloudDensity, windBubble } from '../physics/nebular/chain';
import { PN_FLOATS, planetaryNebulae } from '../physics/planetary/population';
import type { GalaxyLaws } from './face';
import { placeOfCensus } from './birth-place';
import { blastTail, CLOUD_TAIL, complexAddress, HOLE_TAIL, nebulaSeed, windParent, windTail } from './nebula-address';
import type { Bright, NebulaBirths, Regions } from './nebulae';
import type { NebulaChildKind, NebulaChildRecord, Vec3Kpc } from './types';

const MYR_S = 1e6 * YEAR_S;

type More = Omit<NebulaChildRecord, 'address' | 'parentAddress' | 'parentKind' | 'kind' | 'seed' | 'positionKpc' | 'radiusPc' | 'birthMoment'>;

export const planetaryPositionKpc = ([x, y, z]: readonly [number, number, number], kpcPerUnit: number): Vec3Kpc =>
  [x * kpcPerUnit, y * kpcPerUnit, z * kpcPerUnit];

export function* nebulaChildren(laws: GalaxyLaws, moment: Moment, wanted: ReadonlySet<NebulaChildKind>, c: NebulaBirths | null,
  fronts: Omit<Regions, 'scale'> & Partial<Pick<Regions, 'scale'>> | null, bright?: Bright): Generator<NebulaChildRecord> {
  const galaxy = laws.record.address;
  const make = (
    complex: Complex, tail: string, kind: NebulaChildKind, parentKind: 'young-cluster'
      | 'star',
    parentTail: string, at: readonly [number, number, number], radiusPc: number, more: More): NebulaChildRecord => {
    const root = complexAddress(galaxy, complex);
    return {
      address: `${root}/${tail}`, parentAddress: `${root}/${parentTail}`, parentKind, kind,
      seed: nebulaSeed(laws.record.seed, complex.slot, complex.generation, tail),
      positionKpc: placeOfCensus(laws, at, moment), radiusPc, oxygenOh12: complex.logZ + 8.69, ...more,
      ...more.ageMyr !== undefined && { birthMoment: moment - steps(more.ageMyr * MYR_S) },
    };
  };
  if (fronts && wanted.has('hii-region')) for (const r of fronts.regions) {
    const x = fronts.complexes[r.complex]!, k = r.members[0]!.k;
    yield make(x, `region/${k}`, 'hii-region', 'young-cluster', `cluster/${k}`, r.at, r.radiusPc, {
      ageMyr: r.ageMyr, massMsun: r.msun, densityHCm3: r.n, temperatureK: nebularTemperature(x.logZ + 8.69),
      ...fronts.scale !== undefined && { ionisingPhotonsPerS: r.q * fronts.scale, hAlphaErgPerS: HA_PER_PHOTON * r.held * fronts.scale },
      progenitorMassMsun: r.star,
    });
  }
  if (c && wanted.has('wind-bubble')) {
    for (const w of c.wolfRayet) {
      const x = c.complexes[w.complex]!, tail = windTail(w.msun);
      yield make(x, tail, 'wind-bubble', 'star', `star/${windParent(w.msun)}`, w.at, windBubble(w.sinceMyr), { ageMyr: w.sinceMyr, progenitorMassMsun: w.msun, subtype: 'wolf-rayet' });
    }
    for (const h of c.holes) {
      const x = c.complexes[h.complex]!;
      yield make(x, HOLE_TAIL, 'wind-bubble', 'young-cluster', 'cluster/0', x.at, h.radiusPc, { ageMyr: x.ageMyr, massMsun: x.msun, subtype: 'superbubble' });
    }
  }
  if (c && wanted.has('supernova-remnant')) for (const b of c.blasts) {
    const x = c.complexes[b.complex]!, id = blastTail(b.msun);
    // source: physics/blast.ts: time in kyr, H per cm^3 of the gas it runs into
    yield make(x, id, 'supernova-remnant', 'star', `star/${id}`, b.at, blastRadius(b.ageKyr, Math.max(0.03, x.discN)), { ageMyr: b.ageKyr / 1000, progenitorMassMsun: b.msun, densityHCm3: x.discN });
  }
  if (c && wanted.has('dark-cloud')) for (const d of c.clouds) {
    const x = c.complexes[d.complex]!, waiting = beforeBirth(x.ageMyr);
    yield make(x, CLOUD_TAIL, 'dark-cloud', 'young-cluster', 'cluster/0', x.at, d.radiusPc, {
      // source: physics/nebular/chain.ts: a cloud waits CLOUD_WAIT before its first stars and lasts CLOUD_ALL
      ageMyr: Math.min(CLOUD_ALL, waiting ? x.ageMyr - (CYCLE - CLOUD_WAIT) : x.ageMyr + CLOUD_WAIT),
      massMsun: d.msun, densityHCm3: cloudDensity(d.msun), subtype: d.active ? 'star-forming' : 'starless',
    });
  }
  if (wanted.has('planetary-nebula')) {
    const p = planetaryNebulae(laws.structure), k = laws.structure.units.kpcPerUnit, lightOf = (i: number) => p.data[i * PN_FLOATS + 4]! + p.data[i * PN_FLOATS + 5]!;
    let least = 0;
    if (bright) {
      least = bright.gasErgPerS;
      for (let i = 0; i < p.count; i++) least += lightOf(i);
      least *= bright.share;
    }
    for (let i = 0; i < p.count; i++) {
      if (lightOf(i) < least) continue;
      const o = i * PN_FLOATS, id = p.ids[i]!, address = `${galaxy}/planetary/${id}`;
      yield {
        address, parentAddress: `${address}/star`, parentKind: 'star', kind: 'planetary-nebula', seed: id,
        positionKpc: planetaryPositionKpc([p.data[o]!, p.data[o + 1]!, p.data[o + 2]!], k),
        radiusPc: p.data[o + 3]!, oIii5007ErgPerS: p.data[o + 4]!, hAlphaErgPerS: p.data[o + 5]!, nIi6584ErgPerS: p.data[o + 6]!,
      };
    }
  }
}
