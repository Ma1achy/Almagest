import { type Figured } from '../../land/planet-sites/land/ground/datum-radius';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { EnclosureShape } from '../enclosures/gives';
import type { VehicleSite } from '../kit/parts';

export type Carrier =
  | { readonly kind: 'lift'; readonly filling: 'breath' | 'hydrogen' | 'heated' | 'vacuum'; readonly reachM: number; readonly skinKgM2: number }
  | { readonly kind: 'float'; readonly keelM: number; readonly centreM: number; readonly drift: boolean }
  | { readonly kind: 'bed' | 'ice'; readonly anchorM2: number; readonly vent: boolean }
  | { readonly kind: 'ground' | 'roof' | 'tether'; readonly sectionM2: number }
  | { readonly kind: 'orbit'; readonly lane: 'free' | 'synchronous' | 'debris' | 'star'; readonly lifts: number }
  | { readonly kind: 'leg' | 'wheel'; readonly speedLimitMS: number }
  | { readonly kind: 'thrust'; readonly exhaustMS: number; readonly accelerationMS2: number };

export interface Deck {
  readonly shape: EnclosureShape;
  readonly lengthM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly radiusM?: number;
  readonly copies: number;
  readonly followsOrbit?: boolean;
}

// source: adjacent decks meet at a lock between two pressure walls.
export const deckPitchM = (deck: Deck, wallM: number) => deck.widthM + 2 * wallM;
export const deckSpanM = (deck: Deck, wallM: number) => deck.widthM + (deck.copies - 1) * deckPitchM(deck, wallM);

export interface HabitatBase {
  readonly id: string;
  readonly name: string;
  readonly reason: string;
  readonly deck: Deck;
  readonly carrier: Carrier;
  readonly skin: { readonly stuff: string; readonly wallM: number; readonly bayM: number };
  readonly roof?: { readonly spanM: number; readonly thicknessM: number; readonly stuff: string };
  readonly source: 'grid' | 'vent' | 'light' | 'stored';
  readonly illumination?: 'cooling' | 'accretion';
  readonly collector: 'glass' | 'mirror' | 'lens' | 'lamps';
  readonly arrangement: 'street' | 'hive' | 'herd' | 'body' | 'shaft';
  readonly range: readonly [number, number];
  readonly serviceYears: number;
  readonly site: 'sky' | 'sea' | 'land' | 'rock' | 'space' | 'salvage';
  readonly grown?: string;
  readonly imagined?: boolean;
  readonly requiresDrive?: boolean;
}

export interface Surroundings {
  readonly gravityMS2: number;
  readonly pressurePa: number;
  readonly temperatureK: number;
  readonly radiusM: number;
  readonly land?: Figured['land'];
  readonly direction: Vec3;
  readonly velocityMS: Vec3;
  readonly lightWm2: number;
  readonly illumination?: HabitatBase['illumination'];
  readonly heatWm2: number;
  readonly heightM: number;
  readonly gasDensityKgM3?: number;
  readonly anchor?: PlaceKey;
  readonly gasKgMol?: number;
  readonly ground?: VehicleSite['ground'];
  readonly dawnMS?: number;
  readonly sea?: {
    readonly depthM: number; readonly iceM: number; readonly densityKgM3: number;
    readonly waveM: number; readonly bottomM: number; readonly nearVent: boolean;
  };
  readonly orbit?: {
    readonly terminalsRad?: readonly number[];
    readonly hostMassKg: number; readonly axisM: number; readonly clearM: number;
    readonly outerM: number; readonly lifetimeS: number; readonly dayS: number;
  };
}

export interface Colony {
  readonly address: PlaceKey;
  readonly seed: number;
  readonly began: Moment;
  readonly left?: Moment;
  readonly joins: readonly { readonly moment: Moment; readonly people: number }[];
  readonly repairs: readonly Moment[];
  readonly airPa: number;
  readonly warmthK: number;
  readonly spinMS2: number;
  readonly roomM2: number;
  readonly personKg: number;
  readonly demandW: number;
  readonly storedJ?: number;
  readonly availableW: number;
  readonly availableKg: number;
}
