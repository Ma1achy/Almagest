import { hypot } from '../../../core/math/det';
import { add, scale, type Vector3 } from '../../../core/math/vec';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { EnclosureGround } from '../enclosures/gives';
import type { Deck, HabitatBase } from './design';
import { sectionAt } from './section';

export function floorAt(address: PlaceKey, deck: Deck, { direction: [x, y, z] }: Spot): Answer<EnclosureGround> {
  const { radiusM, widthM, heightM, lengthM } = deck;
  if (radiusM !== undefined) {
    const radial = hypot(x, z);
    if (radial === 0 || Math.abs(y) * radiusM > radial * widthM / 2) {
      return failed({ kind: 'nothing-there', address, what: 'land on the end cap' });
    }
    const distanceM = radiusM / radial;
    return succeeded({ pointM: [distanceM * x, distanceM * y, distanceM * z], up: scale([x, 0, z], -1 / radial) });
  }
  if (z >= 0 || Math.abs(x) * heightM > -z * lengthM || Math.abs(y) * heightM > -z * widthM)
    return failed({ kind: 'nothing-there', address, what: 'floor beyond this deck' });
  return succeeded({ pointM: scale([x, y, z], -heightM / (2 * z)), up: [0, 0, 1] });
}

export interface Interior {
  readonly deck: Deck;
  readonly bayM: number;
  readonly wallM: number;
  readonly collector: HabitatBase['collector'];
  readonly arrangement: HabitatBase['arrangement'];
  readonly spanM: number;
  readonly omegaRadS: number;
  readonly outside: 'water' | 'cloud' | 'rock' | 'space' | 'air';
  readonly transmission: number;
}

export interface Crossing {
  readonly level: 'mark' | 'shell' | 'district' | 'street' | 'room';
  readonly spanM: number;
  readonly seed: number;
  readonly pointM: Vector3;
  readonly down: Vector3;
  readonly through: string;
  readonly transmission: number;
  readonly offsetM: number;
}

export function crossing(interior: Interior, ground: EnclosureGround, seed: number, cellM: number, gravityMS2: number, copy: number): Crossing[] {
  const { spanM, bayM, wallM, outside, collector, transmission, arrangement } = interior;
  const section = sectionAt(interior, ground, copy);
  const { block, lock, junction, threshold } = section;
  const result: Crossing[] = [];
  function addLevel(level: Crossing['level'], sizeM: number, floor: EnclosureGround, offsetM: number, through: string, key: string) {
    if (level !== 'mark' && sizeM < cellM) return;
    const down = scale(floor.up, gravityMS2 === 0 ? 0 : -1);
    const home = byName(seed, 'stand', String(copy));
    result.push({ level, spanM: sizeM, offsetM, pointM: add(floor.pointM, floor.up, offsetM), down, through,
      transmission, seed: byName(home, 'part', key) });
  }
  addLevel('mark', spanM, lock, -spanM, outside, 'mark');
  addLevel('shell', spanM, lock, -wallM, collector, 'shell');
  addLevel('district', Math.min(spanM, block * bayM), lock, 0, 'lock', section.district);
  addLevel('street', bayM, junction, 0, arrangement, section.street);
  addLevel('room', bayM / 2, threshold, 0, 'door', section.room);
  return result;
}
