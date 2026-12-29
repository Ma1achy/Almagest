import { animalBaseId } from '../../fauna/cast/matching';
import type { Role } from '../../biospheres/record';
import type { PlaceSpecies } from '../../biospheres/web';
import type { Habits, Shares } from '../media';
import type { BodySpeciesInput, SpeciesRecord, WorldLimitsInput } from './types';

const EATS: Readonly<Record<Role, SpeciesRecord['trophic']>> = {
  producer: 'autotroph', eater: 'herbivore', hunter: 'carnivore', decomposer: 'detritivore',
};

// source: the generation-to-lifespan estimate shared with the standalone species record
export const lifespanFromGenerationYr = (generationYr: number) => Math.max(0.25, 3.2 * generationYr);

export function speciesFromWeb(
  { record, variant }: PlaceSpecies,
  media: Shares,
  habits: Habits,
  world: WorldLimitsInput,
): BodySpeciesInput {
  const { body, baseDesign, role, gut } = record;
  return {
    id: record.id,
    seed: record.seed,
    baseId: animalBaseId(baseDesign.originalName),
    kind: record.ways.locomotion === 'sessile' && (role === 'producer' || role === 'decomposer') ? 'plant' : 'animal',
    trophic: role === 'eater' && gut.flesh > gut.plants ? 'omnivore' : EATS[role],
    media,
    habits,
    parts: record.parts,
    massKg: body.massKg.value * variant.massScale,
    heightM: body.heightM.value * variant.heightScale,
    lengthM: body.lengthM.value * variant.heightScale,
    canopyRadiusM: body.canopyRadiusM.value * variant.heightScale,
    lifespanYr: lifespanFromGenerationYr(body.generationYr.value),
    world,
  };
}
