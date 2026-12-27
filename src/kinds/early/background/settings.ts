/** What the observation says of the first light. Absent settings are the true sky: its own contrast, seen from home. */
import { AXIS, LAYER, OLD_SEED, T0, shows, unit, type V3 } from './sky';
import type { Triple } from '../core';

export interface FirstLightObs {
  /** Off only when told: it is there in every band that can see it. */ firstLight?: boolean;
  /** Contrast: all ripples times this. Absent, 1: the truth, parts in 100 000. */ firstLightGain?: number;
  /** cMpc to go to the middle of the layer, with the clock stopped; absent: seen from where the scene is. */ firstLightToGo?: number;
  /** Wavelengths scaled so that the mean sky looks like this, K; absent: the bands as they are. */ firstLightMatched?: number;
  /** False colours over the picture: what the camera sees, or the whole sky as an oval. */ firstLightSheet?: 'camera' | 'oval';
  /** Half the range of the false colours, millionths of a K. */ firstLightLimit?: number;
  firstLightPolarised?: boolean; firstLightCluster?: boolean;
  /** Every scale from the shared field on 16 x 9 degrees. */ firstLightPatch?: boolean;
  /** Its seed. Absent: that of the old pictures, 7. */ firstLightSeed?: number;
  /** The Sun's motion. */ firstLightMotion?: boolean;
  firstLightQuality?: 'reference' | 'default' | 'cheap';
}
export interface FirstLightSettings { gain: number; matched: number; sheet: 'camera' | 'oval' | null; limit: number; polarised: boolean; cluster: boolean; patch: boolean; seed: number; motion: boolean; quality: 'reference' | 'default' | 'cheap'; axis: Triple }
export const FIRST_LIGHT_KEYS = ['firstLight', 'firstLightGain', 'firstLightToGo', 'firstLightMatched', 'firstLightSheet', 'firstLightLimit', 'firstLightPolarised', 'firstLightCluster', 'firstLightPatch', 'firstLightSeed', 'firstLightMotion', 'firstLightQuality'] as const satisfies readonly (keyof FirstLightObs)[];

/** Where the eye stands from home, cMpc: on the old pictures' line when a distance is set, else where the scene is. */
export function standsAt(o: FirstLightObs, scene: V3 | null): V3 {
  // Within a Mpc of home the sky is home's.
  if (o.firstLightToGo === undefined) return scene && Math.hypot(...scene) > 1 ? scene : [0, 0, 0];
  return unit(AXIS).map(x => x * (LAYER.middle - o.firstLightToGo!)) as V3;
}
/**
 * What is drawn, or null when no band can see it. Cameras with bands of their own take the mean of the sky out of what they measure, so it is drawn for freely chosen wavelengths, on the flight, and as a sheet.
 * `redshift` of the eye's place.
 */
export function firstLightOf(o: FirstLightObs, free: boolean, waves: readonly number[], redshift: number, at: V3): FirstLightSettings | null {
  if (o.firstLight === false) return null;
  const sheet = o.firstLightSheet ?? null, matched = o.firstLightMatched ?? 0, away = Math.hypot(...at) > 1;
  if (!sheet && !(free || away || matched) || !sheet && !matched && !waves.some(um => shows(um, T0 * (1 + redshift)))) return null;
  // The slab of the layer lies about the line from home to the eye; the old pictures' own line is kept when it is the same.
  const line = unit(at), old = unit(AXIS), axis: Triple = !away || line[0] * old[0] + line[1] * old[1] + line[2] * old[2] > .9999 ? AXIS : line;
  return { gain: Math.max(0, o.firstLightGain ?? 1), matched, sheet, limit: o.firstLightLimit ?? 330, polarised: !!o.firstLightPolarised, cluster: !!o.firstLightCluster, patch: !!o.firstLightPatch,
    seed: o.firstLightSeed ?? OLD_SEED, motion: !sheet && o.firstLightMotion !== false, quality: o.firstLightQuality ?? 'default', axis };
}
