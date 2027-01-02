import { solarMassKg } from '../../../core/physics/constants';
import { failed, succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { populationOf, primordialPositionPc } from '../../../makers/cosmos/holes/primordial';
import { onStep } from '../../../universe/common';
import type { StarPlace } from '../../../universe/address';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey } from '../../../universe/address/place-key';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import type { Holes } from './gives';
import { ringOf } from './ring';

const PRIMORDIAL_SHARE = { usual: 0, least: 0, most: 1, step: .01 };
// source: compact/sheets.py primordial, visible peak at 10^22 g through the upper end of the study at 10^24 g.
const PRIMORDIAL_MASS = { usual: 19, least: 19, most: 21, step: 1 };

export async function primordialAt(take: Take, universe: UniverseAsked, parent: PlaceAsked, star: StarPlace, body?: string): Promise<Answer<Holes>> {
  const galaxy = parent.address;
  const share = onStep(PRIMORDIAL_SHARE, universe.how.systems?.['black-holes.primordialShare']);
  const address = placeKey({ galaxy, star, body });
  const absent = failed({ kind: 'nothing-there', address, what: 'a primordial black hole' } as const);
  if (share === 0) return absent;
  const host = await atPlace(take, 'galaxy', parent);
  if (!host.ok) return host;
  const gas = await atPlace(take, 'gas-levels', parent);
  if (!gas.ok) return gas;
  const massKg = 10 ** onStep(PRIMORDIAL_MASS, universe.how.systems?.['black-holes.primordialMass']);
  const cell = populationOf(galaxy, star, host.value.structure.units.kpcPerUnit, gas.value, share, massKg);
  if (!cell.ok) return cell;
  const population = cell.value;
  if (!body) return succeeded({ holes: [], population });
  const index = Number(body.slice(1));
  if (!Number.isSafeInteger(index) || index < 1 || index > population.count || body !== 'P' + index) return absent;
  const atPc = primordialPositionPc(host.value.record.seed, star, population.edgePc, body);
  const gravityRadiusM = gravityRadius(massKg);
  // source: compact/pbh.py, nonrotating isolated holes. The frame pole has no effect on an isotropic source.
  return succeeded({ population, holes: [{ kind: 'primordial', address, atPc, massKg, gravityRadiusM,
    eddingtonRatio: 0, ring: ringOf(0, gravityRadiusM), light: { massSun: massKg / solarMassKg,
      axis: [0, 0, 1], spin: 0, eddington: 0, jetPowerW: 0, jetLengthKpc: 0, torusCover: 0 } }] });
}
