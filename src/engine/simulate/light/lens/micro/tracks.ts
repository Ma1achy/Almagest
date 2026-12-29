import { across, cross, dot, magnitude, unit } from '../../../../../core/math/vec';
import { kiloparsecM, solarMassKg } from '../../../../../core/physics/constants';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../core/result';
import type { SeenStellarPair, StellarSight } from '../../../../../makers/cosmos/galaxy/physics/gives';
import type { Answer } from '../../../../../universe/address/faces';
import type { MicrolensTrack } from './gives';

export function tracksFor(pairs: readonly SeenStellarPair[], sight: StellarSight): Answer<readonly MicrolensTrack[]> {
  const tracks: MicrolensTrack[] = [];
  const seen = new Set<string>();
  for (const { foreground: lens, background: source } of pairs) {
    const lensM = magnitude(lens.offsetM), sourceM = magnitude(source.offsetM);
    const toward = unit(source.offsetM, sourceM);
    const lensDepthM = dot(lens.offsetM, toward);
    if (!(lensM > 0 && lensM < sourceM && lensDepthM > 0 && source.radiusM > 0 && source.radiusM < sourceM && lens.massKg > 0 &&
      [lensM, sourceM, lens.massKg, ...lens.velocityInEyeAxesMps, ...source.velocityInEyeAxesMps].every(Number.isFinite))) {
      return failed({ kind: 'outside-law', law: 'stellar lens geometry', says: `Give a finite foreground body and a background star of resolved radius at ${source.address}.` });
    }
    const id = `${lens.address}:${source.address}`;
    if (seen.has(id)) return failed({ kind: 'outside-law', law: 'stellar lens geometry', says: `List ${lens.address} and ${source.address} as a pair once.` });
    seen.add(id);
    const acrossSky = across(toward), upSky = cross(toward, acrossSky);
    const offsetAt = (axis: Vec3) => dot(lens.offsetM, axis) / lensDepthM;
    const lensDepthMps = dot(lens.velocityInEyeAxesMps, toward);
    // source: gnomonic projection d/dt(p_axis/p_depth) in the source's tangent plane.
    const properMotionAt = (axis: Vec3) => (dot(lens.velocityInEyeAxesMps, axis) - offsetAt(axis) * lensDepthMps) / lensDepthM -
      dot(source.velocityInEyeAxesMps, axis) / sourceM;
    tracks.push({
      lens: lens.address, source: source.address, lensMassSun: lens.massKg / solarMassKg,
      lensDistanceKpc: lensM / kiloparsecM, sourceDistanceKpc: sourceM / kiloparsecM,
      sourceRadiusRad: Math.asin(source.radiusM / sourceM),
      offsetRad: [offsetAt(acrossSky), offsetAt(upSky)], relativeRadPerS: [properMotionAt(acrossSky), properMotionAt(upSky)],
      field: { direction: sight.direction, solidAngleSr: sight.solidAngleSr, sourceM: source.offsetM, sourceVelocityMps: source.velocityInEyeAxesMps },
    });
  }
  return succeeded(tracks);
}
