import { animalBaseId } from '../../fauna/cast/matching';
import type { Role } from '../../biospheres/record';
import type { PlaceSpecies } from '../../biospheres/web';
import type { Habits, Shares } from '../media';
import { speciesDesign, type HomeWorld, type NoBodyNear } from '../genome/species';
import { succeeded, type Result } from '../../../../core/result';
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
  home: HomeWorld,
): Result<BodySpeciesInput, NoBodyNear> {
  const { body, baseDesign, role, gut } = record, made = speciesDesign(record, media, home);
  if (!made.ok) return made;
  const design = made.value, size = design ? Math.cbrt(body.massKg.value / design.referenceMassKg) : 1;
  return succeeded({
    id: record.id,
    seed: record.seed,
    ...design && { design },
    baseId: animalBaseId(baseDesign.originalName),
    kind: record.ways.locomotion === 'sessile' && (role === 'producer' || role === 'decomposer') ? 'plant' : 'animal',
    trophic: role === 'eater' && gut.flesh > gut.plants ? 'omnivore' : EATS[role],
    media,
    habits,
    parts: record.parts,
    massKg: body.massKg.value * variant.massScale,
    heightM: (design ? size * design.referenceHeightM : body.heightM.value) * variant.heightScale,
    lengthM: (design ? size * design.referenceLengthM : body.lengthM.value) * variant.heightScale,
    canopyRadiusM: body.canopyRadiusM.value * variant.heightScale,
    lifespanYr: lifespanFromGenerationYr(body.generationYr.value),
    world,
  });
}
