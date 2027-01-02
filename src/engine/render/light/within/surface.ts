import { add, type Vector3 } from '../../../../core/math/vec';
import type { BandExit } from '../../../../core/physics/light/within/profile';
import type { WalkFault } from '../../../../core/physics/light/within/walk';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { WithinHit } from './hit';
import type { WithinPoint } from './gives';
import { prepareProfile, type Profile } from './profile';

interface Geometry {
  readonly side?: WithinHit['side'];
  readonly thicknessM: number;
  readonly cosine: number;
  readonly packets: number;
}

function accumulate(exit: BandExit, weight: number, sum: BandExit): BandExit {
  return {
    ballistic: add(sum.ballistic, exit.ballistic, weight), single: add(sum.single, exit.single, weight),
    multiple: add(sum.multiple, exit.multiple, weight), radialMomentM: add(sum.radialMomentM, exit.radialMomentM, weight),
  };
}

export function surfaceProfile(point: WithinPoint, geometry: Geometry): Result<Profile, WalkFault> {
  const { thicknessM, cosine, packets } = geometry;
  const substrateM = thicknessM - (point.film?.thicknessM ?? 0);
  const shares = point.parts.reduce((sum, part) => sum + part.share, 0);
  if (!(substrateM > 0 && shares > 0 && Number.isFinite(shares)) || point.parts.some(part => !(part.share > 0))) {
    return failed({ kind: 'invalid-walk', says: 'Give positive area shares and a chord longer than the coating.' });
  }
  const zero: Vector3 = [0, 0, 0];
  let reflected = { ballistic: zero, single: zero, multiple: zero, radialMomentM: zero };
  let transmitted = reflected;
  for (const part of point.parts) {
    const layers = [{ ...part.optics, thicknessM: substrateM }];
    if (point.film) {
      const film = { ...point.film.optics, thicknessM: point.film.thicknessM };
      if (geometry.side === 'rear') layers.push(film);
      else layers.unshift(film);
    }
    const measured = prepareProfile({ layers, cosine, packets, seed: point.seed });
    if (!measured.ok) return measured;
    reflected = accumulate(measured.value.reflected, part.share / shares, reflected);
    transmitted = accumulate(measured.value.transmitted, part.share / shares, transmitted);
  }
  return succeeded({ thicknessM, reflected, transmitted });
}
