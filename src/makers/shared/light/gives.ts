import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { SpectralBand } from '../../../core/physics/light/spectrum/bands';
import type { GivesReading, TakesReading } from './reading';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceSourcesReading } from './sources/records';

export interface SunBeam {
  readonly sun: Vec3;
  readonly angularRadiusRad: number;
  readonly directNmgy: Vec3;
  readonly shadow: number;
}

export interface Incident extends SunBeam {
  readonly skyNmgy: Vec3;
  readonly path?: { transmission: Vec3; scatteredNmgySr: Vec3 };
  readonly others?: readonly SunBeam[];
}

export interface LightOf {
  incident(spot: Spot & { eyeM?: Vec3; horizonSine?(sun: Vec3): number }, bands: Bands): Answer<Incident>;
  gives(band: SpectralBand): Answer<GivesReading>;
  takes(band: SpectralBand): Answer<TakesReading>;
  sources(band: SpectralBand, spot?: Spot): Answer<PlaceSourcesReading>;
  at(spot: Spot): Answer<LightOf>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly light: Face<LightOf> }
}
