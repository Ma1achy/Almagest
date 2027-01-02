import { blastTail, CLOUD_TAIL, HOLE_TAIL, nebulaSeed, windTail } from '../../laws/nebula-address';
import { beforeBirth, clusterBirths, hasBirthCloud, hasYoungStars, someHeavyStar, type ClusterBirth } from './recruits';
import { BLAST_WINDOW, HEAVY_MAX, HEAVY_MIN, spreadMyr, starLife, wrTime, WR_MYR } from './chain';

export interface CensusSelection {
  readonly complex: (slot: number, generation: number, ageMyr: number) => boolean;
  readonly cloud?: (complex: ClusterBirth) => boolean;
  readonly hole?: (complex: ClusterBirth) => boolean;
  readonly wind?: (complex: ClusterBirth, massMsun: number) => boolean;
  readonly blast?: (complex: ClusterBirth, massMsun: number) => boolean;
}

export type OpaqueNebulaKind = 'dark-cloud' | 'wind-bubble' | 'supernova-remnant';

export function selectedBirths(kind: OpaqueNebulaKind, galaxySeed: number, seed: number): CensusSelection {
  const matches = (slot: number, generation: number, tail: string) => nebulaSeed(galaxySeed, slot, generation, tail) === seed;
  const child = ({ slot, generation }: ClusterBirth, tail: string) => matches(slot, generation, tail);
  const firstDeath = starLife(HEAVY_MAX), lastDeath = starLife(HEAVY_MIN), lastBirth = spreadMyr(Infinity);
  switch (kind) {
    case 'dark-cloud': return {
      complex: (slot, generation, ageMyr) => hasBirthCloud(ageMyr) && matches(slot, generation, CLOUD_TAIL),
      cloud: complex => child(complex, CLOUD_TAIL),
    };
    case 'wind-bubble': return {
      complex: (slot, generation, ageMyr) => ageMyr > firstDeath - WR_MYR && ageMyr < lastDeath + lastBirth
        || ageMyr > 3 && !beforeBirth(ageMyr) && matches(slot, generation, HOLE_TAIL),
      hole: complex => child(complex, HOLE_TAIL),
      wind: (complex, massMsun) => child(complex, windTail(massMsun)),
    };
    case 'supernova-remnant': return {
      complex: (_, _generation, ageMyr) => ageMyr >= firstDeath && ageMyr < lastDeath + lastBirth + BLAST_WINDOW / 1000,
      blast: (complex, massMsun) => child(complex, blastTail(massMsun)),
    };
  }
}

export function blastAge(ageMyr: number, lifeMyr: number): number | undefined {
  const ageKyr = 1e3 * (ageMyr - lifeMyr);
  if (ageKyr >= 0 && ageKyr < BLAST_WINDOW) return ageKyr;
}

export function windAge(massMsun: number, logZ: number, ageMyr: number, lifeMyr: number): number | undefined {
  const windMyr = wrTime(massMsun, logZ);
  if (windMyr && ageMyr < lifeMyr && ageMyr > lifeMyr - windMyr) return ageMyr - lifeMyr + windMyr;
}

export function firstEvent(selection: CensusSelection, birth: ClusterBirth, seed: number, metallicity: () => number): boolean {
  if (selection.cloud?.(birth)) return true;
  if (!selection.blast && !selection.wind) return false;
  if (!hasYoungStars(birth.ageMyr, spreadMyr(birth.cloudPc))) return false;
  let logZ: number | undefined;
  for (const { k, massMsun, ageMyr } of clusterBirths(seed, birth)) {
    if (someHeavyStar(seed, birth, k, massMsun, mass => {
      const lifeMyr = starLife(mass);
      if (blastAge(ageMyr, lifeMyr) !== undefined && selection.blast?.(birth, mass)) return true;
      if (ageMyr >= lifeMyr || ageMyr <= lifeMyr - WR_MYR || !selection.wind?.(birth, mass)) return false;
      return windAge(mass, logZ ??= metallicity(), ageMyr, lifeMyr) !== undefined;
    })) return true;
  }
  return false;
}
