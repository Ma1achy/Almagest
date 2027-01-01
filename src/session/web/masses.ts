import { add, dot, magnitude, scale, sub, unit } from '../../core/math/vec';
import { gravityM3KgS2, kiloparsecM, lightSpeedMS, solarMassKg } from '../../core/physics/constants';
import { convert, type Frame, type FramePosition } from '../../core/physics/frames/coordinates';
import { failed, type Result, succeeded } from '../../core/result';
import type { GravityMass, WebMasses } from '../../makers/cosmos/galaxy/physics/gives';
import { Halo } from '../../makers/cosmos/galaxy/physics/halo';
import { placeKey } from '../../universe/address/place-key';
import type { GalaxyNear } from '../../universe/web/gives';
import type { Vec3 } from '../../universe/interface';
import { keyOf } from '../../universe/rows';
import type { AnswerFault } from '../../universe/address/faces';
import { mpcOf, placeOf } from '../../universe/catalogue';

// source: OURS, a halo of 1e13 suns bends light by two seconds of arc at most, a tenth of what a rich cluster does
export const LEAST_LENS_SUNS = 1e13;
interface Masses { readonly records: readonly GravityMass[] }
type Heavy = (middleMpc: Vec3, radiusMpc: number, leastHaloSuns: number) => readonly GalaxyNear[];

export function haloMass({ address, atMpc, haloMassSun }: GalaxyNear, root: Frame): GravityMass {
  const halo = new Halo(haloMassSun), massKg = halo.mass * solarMassKg, scaleM = halo.a * kiloparsecM, { cell, offset } = placeOf(atMpc);
  return { address: placeKey({ galaxy: keyOf(address) }), place: { frame: root, cell, offset }, massKg, profile: { kind: 'extended', scaleM, at(relativeM) {
    // source: Hernquist 1990, ApJ 356, 359, equations 5 and 6
    const awayM = magnitude(relativeM), potentialM2S2 = -gravityM3KgS2 * massKg / (awayM + scaleM);
    return { potentialM2S2, pullMS2: awayM ? scale(relativeM, potentialM2S2 / ((awayM + scaleM) * awayM)) : [0, 0, 0] };
  } } };
}

// source: Hernquist 1990, equations 32 to 37: the projected mass over its radius is at most .35 M / a, so the bend 4 G M(<R) / (c² R) stays under 2 G M / (c² a); told for the heaviest halo left out
export function mostBentRad(haloSuns: number): number {
  const halo = new Halo(haloSuns);
  return 2 * gravityM3KgS2 * halo.mass * solarMassKg / (lightSpeedMS ** 2 * halo.a * kiloparsecM);
}

export function webMasses(heavy: Heavy): WebMasses {
  return {
    along({ from, direction, wideRad, farthestM }, most): Result<Masses & { readonly coverageErrorRad: number }, AnswerFault> {
      let root = from.frame;
      while (root.parent) root = root.parent;
      const eye: FramePosition = convert(from, root), eyeMpc = mpcOf({ cell: eye.cell as Vec3, offset: eye.offset as Vec3 }), farMpc = farthestM / (1e3 * kiloparsecM);
      const away = convert({ ...from, offset: add(from.offset, unit(direction), root.unitPc / from.frame.unitPc) }, root);
      const axis = unit(sub(add(scale(sub(away.cell, eye.cell), root.cellSize), away.offset), eye.offset)), half = farMpc / 2;
      const found = heavy(add(eyeMpc, axis, half), half * Math.max(1, Math.hypot(1, 2 * Math.tan(Math.min(wideRad, 1.2)))), LEAST_LENS_SUNS)
        .map(one => { const rel = sub(one.atMpc, eyeMpc), distance = magnitude(rel); return { one, distance, off: distance ? Math.acos(Math.min(1, dot(rel, axis) / distance)) : 0 }; })
        .filter(({ distance, off }) => distance > 0 && distance <= farMpc && off <= wideRad).sort((a, b) => b.one.haloMassSun - a.one.haloMassSun);
      if (found.length > most) return failed({ kind: 'outside-law', law: 'gravity resolution', says: `Allow ${found.length} masses for the halos in this sight, or look at less of the sky.` });
      return succeeded({ records: found.map(({ one }) => haloMass(one, root)), coverageErrorRad: mostBentRad(LEAST_LENS_SUNS) });
    },
    around: (): Result<Masses & { readonly coverageErrorMS2: number }, AnswerFault> => failed({ kind: 'part-not-in-yet', what: 'the pull of the web about a place, with a bound on what is left out' }),
  };
}
