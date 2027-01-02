import type { StarSystem } from '../../../universe/systems/record';

export type LaidLayer = 'real-sky' | 'home' | 'kept';

export interface LaidStar {
  readonly index: number;
  readonly distancePc: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly visualMag: number;
  readonly colourGR: number;
  readonly extinctionV: number;
  readonly lum1e6LsunR: number;
  readonly catalogueShare: number;
  readonly source: string;
}

export interface SkyBlend {
  readonly reachKpc: number;
  readonly completeVMag: number;
  readonly catalogueCount: number;
  readonly kpcPerUnit: number;
  proceduralShareAt(distanceKpc: number, heightKpc: number, lum1e6LsunR: number): number;
  catalogueShareAt(distanceKpc: number, heightKpc: number, lum1e6LsunR: number): number;
}

export interface SurveyDifference {
  readonly id: string;
  readonly what: string;
  readonly generated: string;
  readonly survey: string;
  readonly error: string;
  readonly source: string;
  readonly heldOut?: boolean;
}

export interface KeptPlaceSummary {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly address: string;
  readonly status: 'fits' | 'laid';
  readonly credit?: string;
}

export interface LaidHome {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly credit?: string;
  readonly source: string;
  readonly author: string;
  readonly replaces: readonly string[];
  readonly leavesToSeed: readonly string[];
  system(): StarSystem;
}

export interface Laid {
  readonly source: string;
  readonly numbers: Readonly<Record<string, number>>;
  readonly system?: StarSystem;
  readonly layer?: LaidLayer;
  readonly author?: string;
  readonly replaces?: readonly string[];
  readonly leavesToSeed?: readonly string[];
  readonly nearStars?: readonly LaidStar[];
  readonly skyBlend?: SkyBlend;
  readonly surveys?: readonly SurveyDifference[];
  readonly kept?: KeptPlaceSummary;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly laid: Face<Laid> }
}
