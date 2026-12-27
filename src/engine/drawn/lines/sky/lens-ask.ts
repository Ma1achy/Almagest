import { lensingDistanceRatioEta } from '../../../light/lens/lensing';
import type { ObsState } from '../../../../makers/galaxy/types';

/** What the drawing needs of our lens. Lengths in units of the galaxy. */
export interface LensAsk { radius: number; q: number; angle: number; core: number; shear: number; shearAngle: number; x: number; y: number; size: number; source: 'galaxy' | 'quasar' | 'drawing'; cluster: boolean; double: boolean  }
/** From the instrument's settings (lensing.ts packs the same ones for the light), or nothing when no lens is on. */
export function lensAsk(obs: ObsState, sketch: boolean): LensAsk | undefined {
  if (!obs.enableLensing || !((obs.einsteinRadius ?? 0) > .05)) return; const z = .035 + .965 * Math.max(obs.redshiftZ, 0), far = Math.max(obs.sourceRedshiftZ ?? 1.85, z + .2);
  return { radius: obs.einsteinRadius! * lensingDistanceRatioEta(z, far) / .76, q: Math.min(Math.max(obs.lensAxisRatioQ ?? .78, .18), .9999), angle: obs.lensPaDeg ?? 0, core: obs.lensCoreRadius ?? .004, shear: Math.min(Math.max(obs.shearGamma ?? .035, 0), .45), shearAngle: obs.shearPhiDeg ?? 25, x: obs.sourceOffsetX ?? .04, y: obs.sourceOffsetY ?? .02, size: obs.sourceScale ?? .14, source: obs.lensMode === 'quasar_cross' ? 'quasar' : sketch || obs.lensedDrawing ? 'drawing' : 'galaxy', cluster: obs.lensMode === 'cluster', double: obs.lensMode === 'double_ring' };
}
