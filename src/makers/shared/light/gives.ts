import type { SpectralBand } from '../../../core/physics/light/spectrum/bands';
import type { GivesReading, TakesReading } from './reading';
import type { Answer } from '../../../universe/address/faces';

export interface LightOf { gives(band: SpectralBand): Answer<GivesReading>; takes(band: SpectralBand): Answer<TakesReading> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly light: Face<LightOf> }
}
