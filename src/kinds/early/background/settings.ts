import { AXIS, LAYER, OLD_SEED, T0, shows, unit, type Vector3 } from './sky';
import type { Triple } from '../core';

export interface FirstLightObs {
    firstLight?: boolean;
    firstLightGain?: number;
    firstLightToGo?: number;
  /** Wavelengths scaled so that the mean sky looks like this, K; absent: the bands as they are. */ firstLightMatched?: number;
    firstLightSheet?: 'camera' | 'oval';
    firstLightLimit?: number;
  firstLightPolarised?: boolean; firstLightCluster?: boolean;
    firstLightPatch?: boolean;
    firstLightSeed?: number;
    firstLightMotion?: boolean;
  firstLightQuality?: 'reference' | 'default' | 'cheap';
}
export interface FirstLightSettings { gain: number; matched: number; sheet: 'camera' | 'oval' | null; limit: number; polarised: boolean; cluster: boolean; patch: boolean; seed: number; motion: boolean; quality: 'reference' | 'default' | 'cheap'; axis: Triple }
export const FIRST_LIGHT_KEYS = ['firstLight', 'firstLightGain', 'firstLightToGo', 'firstLightMatched', 'firstLightSheet', 'firstLightLimit', 'firstLightPolarised', 'firstLightCluster', 'firstLightPatch', 'firstLightSeed', 'firstLightMotion', 'firstLightQuality'] as const satisfies readonly (keyof FirstLightObs)[];

export function standsAt(o: FirstLightObs, scene: Vector3 | null): Vector3 {
  if (o.firstLightToGo === undefined) return scene && Math.hypot(...scene) > 1 ? scene : [0, 0, 0];
  return unit(AXIS).map(x => x * (LAYER.middle - o.firstLightToGo!)) as Vector3;
}
export function firstLightOf(o: FirstLightObs, free: boolean, waves: readonly number[], redshift: number, at: Vector3): FirstLightSettings | null {
  if (o.firstLight === false) return null;
  const sheet = o.firstLightSheet ?? null, matched = o.firstLightMatched ?? 0, away = Math.hypot(...at) > 1;
  if (!sheet && !(free || away || matched) || !sheet && !matched && !waves.some(um => shows(um, T0 * (1 + redshift)))) return null;
  const line = unit(at), old = unit(AXIS), axis: Triple = !away || line[0] * old[0] + line[1] * old[1] + line[2] * old[2] > .9999 ? AXIS : line;
  return { gain: Math.max(0, o.firstLightGain ?? 1), matched, sheet, limit: o.firstLightLimit ?? 330, polarised: !!o.firstLightPolarised, cluster: !!o.firstLightCluster, patch: !!o.firstLightPatch,
    seed: o.firstLightSeed ?? OLD_SEED, motion: !sheet && o.firstLightMotion !== false, quality: o.firstLightQuality ?? 'default', axis };
}
