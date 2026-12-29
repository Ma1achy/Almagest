import { type Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { CloudColumn, CloudLight, Medium } from './gives';
import { overhead } from './shadow';
import { scatter, through, type LitSample, type Passage } from './transport';

export interface Illumination extends LitSample {
  readonly incident: CloudLight;
  readonly shadows: readonly Passage[];
  readonly samples: number;
}

export function illuminate(column: CloudColumn, medium: Medium, heightM: number, ray: Vector3, bands: Bands, eyeM?: Vector3): Answer<Illumination> {
  const found = column.incident(heightM, bands, eyeM);
  if (!found.ok) return found;
  const light = found.value;
  const up = column.up;
  const above = overhead(column, heightM, up, 0);
  if (!above.ok) return above;
  const shadows = [];
  for (const beam of [light, ...light.others ?? []]) {
    if (beam.shadow === 1) {
      shadows.push({ opticalDepth: 0, direct: 1, down: 1, samples: 0 });
      continue;
    }
    const shadow = overhead(column, heightM, beam.sun, beam.angularRadiusRad);
    if (!shadow.ok) return shadow;
    shadows.push(shadow.value);
  }
  const below = heightM > 0 ? through(column.sample(0, heightM), heightM) : { opticalDepth: 0, direct: 1, down: 1 };
  const samples = Number(heightM > 0) + above.value.samples + shadows.reduce((n, s) => n + s.samples, 0);
  const lit = scatter(medium, ray, up, light, above.value, shadows, reflected(column, below), light.surroundings?.groundNmgy, light.internalNmgySr);
  return succeeded({ ...lit, incident: light, shadows, samples });
}

export function reflected(column: CloudColumn, below: Passage) {
  // source: adding a diffuse reflecting boundary of albedo A below a conservative slab, R = 1 - T + A T² / (1 - A (1 - T)).
  const surface = column.surfaceReflection;
  return surface === undefined ? below : { ...below, down: below.down * (1 - surface) / (1 - surface * (1 - below.down)) };
}
