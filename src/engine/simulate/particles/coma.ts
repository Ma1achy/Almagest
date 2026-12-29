import { add, dot, scale } from '../../../core/math/vec';
import type { CometActivity, CometState } from '../../../makers/cosmos/small-bodies/comet';
import { bornIn, inParticleFrame } from '../../../makers/shared/particles/birth';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { meanParticleMassKg } from '../../../makers/shared/particles/settled';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { PlaceParts } from '../../../universe/address/place-key';
import type { Spot } from '../../../universe/address/faces';

export function coma(state: CometState, activity: CometActivity, place: PlaceParts, { direction, cellM, heightM = 0 }: Spot) {
  const sources: ParticleSourceRecord[] = [];
  const radiusM = state.radiusM + heightM;
  const [x, y, z] = state.bodyAxes;
  const radial = add(add(scale(x, direction[0]), y, direction[1]), z, direction[2]);
  const offsetM = scale(radial, radiusM);
  const fluxKgM2S = activity.dustDensityAt(offsetM) * activity.dustMs;
  if (fluxKgM2S > 0) for (const design of Object.values(PARTICLE_DESIGNS)) {
    if (design.causes.birth !== 'outgassing') continue;
    const { body, emission, forces } = design.parts;
    const grainM = (body.diameterRangeM[0] + body.diameterRangeM[1]) / 4;
    // source: comet.dustTailAt gives the displacement relative to free fall. Its radial term is a t²/2.
    const away = activity.tails.antiSun;
    const push = 2 * dot(activity.dustTailAt(grainM, 1), away);
    const lightAccelerationMps2 = inParticleFrame(direction, scale([dot(x, away), dot(y, away), dot(z, away)], push));
    const footprintM = cellM / Math.sqrt(Math.PI);
    const source = bornIn({
      place, seed: state.seed, anchor: { direction, radiusM }, widthM: cellM,
      gravityMS2: 0, fluidDensityKgM3: activity.gasDensityAt(offsetM),
      wind: { referenceWindMps: [0, 0, activity.gasMs], gustAmplitudeMps: 0, roughnessLengthM: 0 },
      surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: null },
    }, design, 0, cellM, 0, 1);
    if (source) sources.push({ ...source, peakRatePerS: fluxKgM2S * cellM ** 2 / meanParticleMassKg(source),
      originM: [0, 0, 0], parts: { ...source.parts,
        emission: { ...emission, initialVelocityMps: [0, 0, activity.dustMs], halfExtentM: [footprintM, footprintM, 0] },
        forces: { ...forces, defaultGravityMps2: source.gravityMps2, lightAccelerationMps2 },
      } });
  }
  return sources;
}
