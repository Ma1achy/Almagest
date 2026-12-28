import { gasConstantJMolK } from '../../../../core/physics/constants';
import type { Shares } from '../media';
import type { BodyKind, BodySpeciesInput, PartRecord, SpeciesNeeds, SpeciesBody, SpeciesRecord, Tolerance } from './types';

// source: the fields of exp/life-web, src/makers/life/biospheres/record.ts, that a body is grown from
export interface WebSpecies {
  readonly id: string;
  readonly seed: number;
  readonly role: 'producer' | 'eater' | 'hunter' | 'decomposer';
  readonly domain: 'land' | 'sea' | 'shore' | 'air';
  readonly baseDesign: { readonly originalName: string };
  readonly needs: SpeciesNeeds;
  readonly body: SpeciesBody;
  readonly parts: readonly PartRecord[];
  readonly ways: { readonly locomotion: string };
}
const MEDIA_OF: Readonly<Record<WebSpecies['domain'], Partial<Shares>>> = { land: { land: 1 }, sea: { water: 1 }, shore: { land: 0.5, water: 0.5 }, air: { air: 0.7, land: 0.3 } };
const EATS: Readonly<Record<WebSpecies['role'], SpeciesRecord['trophic']>> = { producer: 'autotroph', eater: 'herbivore', hunter: 'carnivore', decomposer: 'detritivore' };
const middle = ({ optLo, optHi }: Tolerance): number => (optLo + optHi) / 2;
const CELSIUS_AT_K = 273.15, GAS = gasConstantJMolK, AIR_KG_MOL = 0.029, WATER_KG_M3 = 1025, DAYLIGHT_WM2 = 680, LIVES = 3.2;

export function speciesFromWeb({ id, seed, role, domain, baseDesign, needs, body, parts, ways }: WebSpecies): BodySpeciesInput {
  const still = ways.locomotion === 'sessile', kind: BodyKind = still && (role === 'producer' || role === 'decomposer') ? 'plant' : 'animal', temperatureK = middle(needs.warmthC) + CELSIUS_AT_K, pressurePa = middle(needs.pressurePa);
  return {
    id, seed, baseId: baseDesign.originalName.replace(/ /g, '-'), kind, media: MEDIA_OF[domain], trophic: EATS[role], parts, massKg: body.massKg.value, heightM: body.heightM.value, lengthM: body.lengthM.value, canopyRadiusM: body.canopyRadiusM.value, lifespanYr: LIVES * body.generationYr.value,
    world: {
      temperatureK, pressurePa, gravityMS2: middle(needs.gravityMS2), oxygenShare: middle(needs.oxygenShare), lightFluxWM2: middle(needs.lightShare) * DAYLIGHT_WM2, depthM: Math.max(0, middle(needs.depthM)),
      medium: domain === 'sea' ? 'water' : 'air', airDensityKgM3: domain === 'sea' ? WATER_KG_M3 : pressurePa * AIR_KG_MOL / (GAS * temperatureK),
    },
  };
}
