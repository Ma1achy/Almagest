import { integrate } from '../../core/math/integration/quadrature';
import { clamp, dot } from '../../core/math/vec';
import { lightSpeedMS } from '../../core/physics/constants';
import { failed, succeeded } from '../../core/result';
import type { Seconds } from '../../core/units';
import type { Answer } from '../../universe/address/faces';
import type { System } from '../worlds/system';
import { along, type AnyPiece } from './record';
import { thrustAt, warpAt } from './powered';

export function aboardAt(pieces: readonly AnyPiece[], tS: Seconds, local?: { readonly system: System; readonly root: string }): Answer<Seconds> {
  let aboardS = 0;
  for (const piece of pieces) {
    const endS = clamp(tS, piece.t0, piece.t1);
    if (endS === piece.t0) break;
    const durationS = endS - piece.t0;
    if (piece.kind === 'thrust') aboardS += thrustAt(piece, durationS).aboard;
    else if (piece.kind === 'warp') aboardS += warpAt(piece, durationS).aboard;
    else {
      if (!local) return failed({ kind: 'part-not-in-yet', what: 'the reference frame of an earlier flight piece' });
      const { system, root } = local;
      if (!system.worlds.has(piece.frame)) return failed({ kind: 'part-not-in-yet', what: 'the journey’s body frame ' + piece.frame });
      // source: special relativity, dτ/dt = √(1 − v²/c²) in the system barycentre frame.
      const elapsed = integrate(t => {
        const basis = system.from(root, piece.frame, t).v;
        const { v } = along(piece, t, system);
        const speedSquared = dot(v, v) + 2 * dot(v, basis) + dot(basis, basis);
        return [Math.sqrt(1 - speedSquared / (lightSpeedMS * lightSpeedMS))];
      }, piece.t0, endS);
      aboardS += elapsed[0]!;
    }
    if (endS === tS) break;
  }
  return succeeded(aboardS);
}
