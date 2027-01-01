import * as det from '../../../../../../core/math/det';
import { draw } from '../../../../../../core/random/chain';
import { AGE_EDGES } from '../../../../../../universe/census/galaxy';
import type { GalaxyLaws } from '../../../laws/face';
import type { StarTreePlaceSample } from '../../../laws/local/matter';

export function stellarBirth(laws: GalaxyLaws, sample: StarTreePlaceSample, seed: number) {
  const ageLimit = laws.record.causes.cosmicTimeGyr;
  let weight = draw(seed, 'star.band') * sample.stellarMassMsunPc3;
  let index = 0;
  while (index + 1 < sample.bands.length && weight >= sample.bands[index]!.massMsunPc3) {
    weight -= sample.bands[index++]!.massMsunPc3;
  }
  const band = sample.bands[index]!;
  const early = AGE_EDGES[index]! / 1e9, late = Math.min(ageLimit, AGE_EDGES[index + 1]! / 1e9);
  const share = draw(seed, 'star.birth');
  const births = laws.formation?.births;
  if (births) {
    const duration = (young: number, old: number) => Math.max(0, Math.min(old, late) - Math.max(young, early));
    let birth = share * births.reduce((sum, step) => sum + step.rateSunsYr * duration(step.youngGyr, step.oldGyr), 0);
    for (const step of births) {
      const mass = step.rateSunsYr * duration(step.youngGyr, step.oldGyr);
      if (birth < mass) return { ageGyr: Math.max(early, step.youngGyr) + birth / step.rateSunsYr, ironDex: band.ironDex };
      birth -= mass;
    }
  }
  const mean = Math.min(late, det.pow10((band.logAgeYr - 9)));
  const half = Math.max(0, Math.min(mean - early, late - mean));
  return { ageGyr: mean + (2 * share - 1) * half, ironDex: band.ironDex };
}
