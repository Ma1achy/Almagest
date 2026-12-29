import type { SpectralBand } from '../../../core/physics/light/spectrum/bands';
import type { GivesReading, TakesReading } from './reading';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceSourcesReading } from './sources/records';

export interface LightOf {
  gives(band: SpectralBand): Answer<GivesReading>;
  takes(band: SpectralBand): Answer<TakesReading>;
  sources(band: SpectralBand, spot?: Spot): Answer<PlaceSourcesReading>;
  at(spot: Spot): Answer<LightOf>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly light: Face<LightOf> }
}
