import { solarMassKg } from '../../../core/physics/constants';
import { PC_PER_KPC, type Vec3 } from '../../../core/physics/frames/coordinates';
import { byName, draw } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { starSeed, type StarPlace } from '../../../universe/address';
import type { Answer } from '../../../universe/address/faces';
import { placeKey } from '../../../universe/address/place-key';
import { vtCellSize, VT_LEVEL_MAX } from '../../../universe/web/lattice';
import type { GasLevels } from '../galaxy/physics/nebular/gives';

// source: universe/births/drifters.ts reserves 8192 through 9215, starfield/tree/individuals.ts starts faint ranks at 16384.
const primordialRank = 9216;
export const primordialCell = (cell: Vec3): StarPlace => [VT_LEVEL_MAX, ...cell, primordialRank];
export const isPrimordial = (star: StarPlace) => star[0] === VT_LEVEL_MAX && star[4] === primordialRank;

export interface PrimordialPopulation {
  readonly address: string;
  readonly edgePc: number;
  readonly darkMassKg: number;
  readonly share: number;
  readonly massKg: number;
  readonly count: number;
  readonly first?: string;
}

export function populationOf(galaxy: string, star: StarPlace, kpcPerUnit: number, gas: GasLevels,
  share: number, massKg: number): Answer<PrimordialPopulation> {
  const [level, x, y, z] = star;
  const edgePc = vtCellSize(level) * kpcPerUnit * PC_PER_KPC;
  const centrePc: Vec3 = [(x + .5) * edgePc, (y + .5) * edgePc, (z + .5) * edgePc];
  const sample = gas.gas(centrePc, edgePc);
  if (!sample.ok) return sample;
  const darkMassKg = sample.value.darkMsunPc3 * edgePc ** 3 * solarMassKg;
  const count = Math.floor(darkMassKg * share / massKg);
  if (!Number.isSafeInteger(count) || count < 0) {
    return failed({ kind: 'outside-law', law: 'primordial holes', says: 'Choose a smaller share or a larger mass for this cell.' });
  }
  const address = placeKey({ galaxy, star });
  return succeeded({ address, edgePc, darkMassKg, share, massKg, count,
    ...count > 0 && { first: placeKey({ galaxy, star, body: 'P1' }) } });
}

export function primordialPositionPc(galaxySeed: number, star: StarPlace, edgePc: number, body: string): Vec3 {
  const seed = byName(starSeed(galaxySeed, star), 'body', body);
  return [(star[1] + draw(seed, 'primordial.at', 0)) * edgePc,
    (star[2] + draw(seed, 'primordial.at', 1)) * edgePc,
    (star[3] + draw(seed, 'primordial.at', 2)) * edgePc];
}
