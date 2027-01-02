import type { PlaceKey } from '../../../universe/address/place-key';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { SpectralBand } from '../../../core/physics/light/spectrum/bands';
import type { GivesReading, TakesReading } from './reading';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { CandidateLightSource, PlaceSourcesQuery, PlaceSourcesReading } from './sources/records';
import type { MatterEmission } from './adapters/emit/radiance';
import type { GatheredWorldGlow } from './feeds/gather';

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

export interface SourceFilter {
  readonly onlyAddresses?: readonly string[];
  readonly includeEchoes?: boolean;
}

export interface LocalLamps extends Partial<Pick<PlaceSourcesQuery, 'candidates' | 'reflectors' | 'contact' | 'sample' | 'occluders' | 'excludeIds'>> {
  readonly systemCandidates?: readonly CandidateLightSource[];
  readonly shells?: readonly CandidateLightSource[];
}

export const LAMP_FEEDS = ['networks', 'works', 'fire', 'weather', 'life', 'gas'] as const;
export type LampFeed = typeof LAMP_FEEDS[number];
export interface GlowAskOptions {
  readonly feeds?: readonly LampFeed[];
  readonly includeSpace?: boolean;
  readonly inCave?: boolean;
  readonly swimmerDisturbance01?: number;
}

export interface PatternHeatRecipe {
  readonly sub: readonly [number, number, number, number];
  readonly share: readonly [number, number, number, number];
  readonly thickM: number;
  readonly temperatureK: number;
  readonly areaM2: number;
  readonly crackShare?: number;
  readonly crackTemperatureK?: number;
  readonly crackSubstanceId?: string;
}

export interface LightOf {
  readonly surfaceM?: number;
  readonly lamps?: LocalLamps;
  gather?(feeds: readonly LampFeed[], patches?: readonly PlaceKey[], spot?: Spot): Promise<Answer<LocalLamps>>;
  glowAt?(spot: Spot, options?: GlowAskOptions): Promise<Answer<GatheredWorldGlow>>;
  matterEmission?(spot: Spot, recipe?: PatternHeatRecipe): Promise<Answer<readonly MatterEmission[]>>;
  incident(spot: Spot & { eyeM?: Vec3; horizonSine?(sun: Vec3): number }, bands: Bands): Answer<Incident>;
  sunAt?(spot: Pick<Spot, 'direction' | 'heightM'>): Answer<Vec3>;
  gives(band: SpectralBand): Answer<GivesReading>;
  givesUnderClouds?(band: SpectralBand): Answer<GivesReading>;
  takes(band: SpectralBand): Answer<TakesReading>;
  sources(band: SpectralBand, spot?: Spot, lamps?: LocalLamps, filter?: SourceFilter): Answer<PlaceSourcesReading>;
  at(spot: Spot): Answer<LightOf>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly light: Face<LightOf> }
}
