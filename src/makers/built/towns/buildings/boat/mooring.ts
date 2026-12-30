import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { WaterReading } from '../../../../land/waters/face';
import { rest } from '../../../kit/float';
import { skin } from '../../architecture/buildings/hull';
import { Hands } from '../../architecture/buildings/solid';
import { frame, transformPoint, type Vector3 } from '../../ground/kit';
import { tiePoint } from '../bollard';
import { rotated } from './afloat';
import { berthOf } from './berth';
import { BOATS } from './boats';
import { rope, type Wind } from './rig';

export type MooringWater = Parameters<typeof berthOf>[2] & Pick<WaterReading, 'surfaceLevelM' | 'bedHeightM'>;

export function moor(asked: {
  seed: number; address: string; design: string; maxHullM: number; atM: [number, number]; deckM: number;
  water: MooringWater; gravityMS2: number; wind: Wind; timeS: number;
}): Answer<{ design: string; atM: Vector3; draughtM: number; clearanceM: number; put(hands: Hands): void }> {
  const { seed, address, design, maxHullM, atM, deckM, water, gravityMS2, wind, timeS } = asked;
  const make = BOATS[design];
  if (!make) return failed({ kind: 'part-not-in-yet', what: 'the hull for this berth' });
  const boat = make(seed, 0);
  if (boat.lines.L > maxHullM) return failed({ kind: 'outside-law', law: 'berth length', says: 'Choose a shorter hull.' });
  const held = berthOf(boat.body, boat.fittings(), water, gravityMS2, address);
  if (!held.ok) return held;
  const pose = rest(boat.body, boat.mass, 0, { densityKgM3: water.column.densityKgM3, gravityMS2 });
  // source: ESTIMATE, 0.10 m timber fender between the gunwale and masonry, range 0.05–0.20 m.
  const origin: Vector3 = [atM[0], Math.min(atM[1], -boat.lines.B / 2 - 0.10), water.surfaceLevelM - deckM + pose.z];
  const placement = frame(...rotated(Math.PI, pose.trim, pose.heel), origin);
  return succeeded({
    design, atM: origin, draughtM: held.value.draughtM, clearanceM: held.value.clearanceM,
    put(hands) {
      const hull = new Hands(hands.sc, seed, hands.px, hands.style);
      boat.make(hull, { seed, t: timeS, wind, lost: 0, ribsLost: 0, set: 0 });
      hands.sc.put(hands.sc.single(hull.M), placement);
      // source: ESTIMATE, bow and stern leads at 80–95 percent of the half-length, 14 mm line as in buildings/boat/rig.ts.
      for (const end of [-1, 1]) {
        const lead = transformPoint(placement, skin(boat.lines, end * 0.9, 1, -1));
        rope(hands, lead, tiePoint(atM[0], maxHullM, -end), 0.014, 0.1);
      }
    },
  });
}
