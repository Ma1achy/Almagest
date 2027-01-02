import { across, add, dot, len, sub, unit } from '../../../core/math/vec';
import { lightSpeedMS, parsecM } from '../../../core/physics/constants';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { succeeded } from '../../../core/result';
import type { StarAround } from '../../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer } from '../../../universe/address/faces';
import { thrustAt, thrustLeg } from '../../ship/powered';
import type { Leg, TripPass } from '../leg';

// source: a chart distance, stars that pass within this many parsecs of the way are listed
export const PASSING_PC = 1;
const MOST_PASSES = 12, MOST_SPHERES = 64, NEAR_EACH = 64;

export function cruiseLeg(fromM: Vec3, toM: Vec3, apartM: Vec3, pushMps2: number): Answer<Leg> {
  const found = thrustLeg('', fromM, toM, pushMps2, 0);
  if (!found.ok) return found;
  const piece = found.value, durationS = piece.t1, half = thrustAt(piece, durationS / 2);
  const peakMps = len(half.v), heading = unit(sub(toM, fromM));
  // source: proper delta-v of a relativistic rocket, a·τ, over half the way
  const eachDvMps = pushMps2 * half.aboard;
  return succeeded({
    kind: 'cruise', says: `Cross ${(len(sub(toM, fromM)) / parsecM).toPrecision(3)} pc, turning over halfway at ${(peakMps / lightSpeedMS).toPrecision(3)} c`,
    startS: 0, durationS, aboardS: thrustAt(piece, durationS).aboard,
    burns: [
      { atS: 0, durationS: durationS / 2, dvMps: eachDvMps, what: 'Burn towards the star' },
      { atS: durationS / 2, durationS: durationS / 2, dvMps: eachDvMps, what: 'Turn over and brake' },
    ],
    passes: [],
    aboardAt: tS => thrustAt(piece, tS).aboard,
    at(tS) {
      const now = thrustAt(piece, tS), second = tS > durationS / 2;
      return { star: second ? 1 : 0, positionM: second ? sub(now.r, apartM) : now.r, ahead: heading, up: across(heading) };
    },
  });
}

export async function passing({ near }: Pick<StarAround, 'near'>, fromPc: Vec3, toPc: Vec3, whenS: (share: number) => number, skip: readonly string[]): Promise<Answer<TripPass[]>> {
  const way = sub(toPc, fromPc), lengthPc = len(way);
  const spheres = Math.min(MOST_SPHERES, Math.max(1, Math.ceil(lengthPc / PASSING_PC))), radius = Math.hypot(PASSING_PC, lengthPc / spheres / 2);
  const seen = new Map<string, { share: number; offPc: number }>();
  const found = await near({ points: Array.from({ length: spheres }, (_, i) => add(fromPc, way, (i + .5) / spheres)), withinPc: radius, most: NEAR_EACH });
  if (!found.ok) return found;
  for (const stars of found.value) {
    for (const star of stars) {
      if (seen.has(star.address) || skip.includes(star.address)) continue;
      const share = dot(sub(star.atPc, fromPc), way) / (lengthPc * lengthPc);
      const offPc = len(sub(star.atPc, add(fromPc, way, share)));
      if (share > 0 && share < 1 && offPc <= PASSING_PC) seen.set(star.address, { share, offPc });
    }
  }
  return succeeded([...seen].sort((a, b) => a[1].offPc - b[1].offPc).slice(0, MOST_PASSES).sort((a, b) => a[1].share - b[1].share)
    .map(([address, { share, offPc }]) => ({ atS: whenS(share), what: 'Pass star ' + address, distanceM: offPc * parsecM })));
}

export function whenAt(leg: Leg, fromM: Vec3, lengthM: number, apartM: Vec3) {
  return (share: number) => {
    let low = 0, high = leg.durationS;
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2, now = leg.at(middle);
      const gone = len(sub(now.star ? add(now.positionM, apartM) : now.positionM, fromM));
      if (gone < share * lengthM) low = middle; else high = middle;
    }
    return (low + high) / 2;
  };
}
