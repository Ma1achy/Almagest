import { failed, succeeded, type Result } from '../../../../core/result';
import { animalBaseId } from '../../fauna/cast/matching';
import type { SpeciesRecord } from '../../biospheres/record';
import { getBaseBodyDesign, type BaseBodyDesign } from '../growth/bases';
import type { Shares } from '../media';
import { kinDesign } from '../growth/kin-design';

export interface HomeWorld { readonly seed: number; readonly gravityMS2: number; readonly airKgM3: number; readonly pressurePa: number; readonly oxygenShare: number; readonly starTempK: number; readonly fluxWm2: number; readonly tidallyLocked: boolean }

export interface NoBodyNear { readonly kind: 'no-body-near'; readonly species: string }
// source: ESTIMATE, a changed kind of Earth keeps the body of its kin; a species that nobody has drawn takes the nearest body, or none
export function speciesDesign(record: SpeciesRecord, media: Shares, _home: HomeWorld): Result<BaseBodyDesign | undefined, NoBodyNear> {
  const { id, role, baseDesign: { source, originalName } } = record, walks = media.land + media.climb + media.burrow >= 0.5 && (role === 'eater' || role === 'hunter');
  if (!walks || source !== 'generated' && getBaseBodyDesign(animalBaseId(originalName)).ok) return succeeded(undefined);
  const near = kinDesign(record);
  return near ? succeeded(near) : failed({ kind: 'no-body-near', species: id });
}
