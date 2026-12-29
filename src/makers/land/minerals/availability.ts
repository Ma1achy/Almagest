import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { PlaceMatterRecord } from './place';
import type { OreDeposit } from './soil-ores';

export interface MiningCraft {
  readonly maxDepthM: number;
  readonly minGradeShare: number;
}

export interface ReachableOre extends OreDeposit {
  readonly topDepthM: number;
  readonly bottomDepthM: number;
  readonly kilograms: number;
  readonly reachableKg: number;
}

export interface MineralGround {
  readonly areaM2: number;
  readonly elevationM: number;
  readonly landM2: number;
  readonly arableEquivalentM2: number;
  readonly soilDepthM: number;
  readonly fertility: number;
  readonly uraniumKg: number;
  readonly ores: readonly ReachableOre[];
  readonly causes: readonly string[];
}

type MineralCover = Pick<PlaceMatterRecord, 'why' | 'ores'>
  & { readonly properties: Pick<PlaceMatterRecord['properties'], 'densityKgM3' | 'porosity'> }
  & { readonly traces: Pick<PlaceMatterRecord['traces'], 'U'> }
  & { readonly soil: Pick<PlaceMatterRecord['soil'], 'fertility'> };

// source: FAO Irrigation and Drainage Paper 56, rooting depths of 0.3–0.5 m for shallow-rooted vegetables.
const ROOT_ZONE_M = 0.3;

export function mineralGround(
  rock: MineralCover, areaM2: number, elevationM: number, land: boolean, coverM: number, craft: MiningCraft,
): Answer<MineralGround> {
  if (!(Number.isFinite(craft.maxDepthM) && craft.maxDepthM >= 0 && craft.minGradeShare >= 0 && craft.minGradeShare <= 1)) {
    return failed({ kind: 'outside-law', law: 'mineral reserves', says: 'Give a finite digging depth in metres and a grade share from 0 to 1' });
  }
  const scourM = land ? coverM : 0;
  const { densityKgM3, porosity } = rock.properties;
  const columnKgPerM = areaM2 * densityKgM3 * (1 - porosity);
  const reachedKg = columnKgPerM * Math.min(scourM, craft.maxDepthM);
  const ores = scourM > 0 ? rock.ores.deposits.map(ore => ({
    ...ore,
    topDepthM: 0,
    bottomDepthM: scourM,
    kilograms: columnKgPerM * scourM * ore.gradeShare,
    reachableKg: ore.gradeShare >= craft.minGradeShare ? reachedKg * ore.gradeShare : 0,
  })) : [];
  const uraniumKg = ores.some(ore => ore.kind === 'radiogenic' && ore.reachableKg > 0) ? reachedKg * rock.traces.U : 0;
  const fertility = land ? rock.soil.fertility : 0;
  return succeeded({
    areaM2, elevationM, landM2: land ? areaM2 : 0, arableEquivalentM2: areaM2 * fertility * Math.min(1, scourM / ROOT_ZONE_M),
    soilDepthM: scourM, fertility, uraniumKg, ores,
    causes: [rock.why, land ? 'Weathered cover sets the shallow survey depth' : 'Submerged ground is outside this land survey',
      ...ores.map(ore => ore.why)],
  });
}
