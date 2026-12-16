import {cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState} from '../../rosse-core/camera';
import {stellarBudget} from '../physics/galaxy-model';
import {SCENE_RD} from '../physics/units';
import type {ProceduralGalaxyParams} from '../types';
import {FIELD_LEVELS, fieldLightShares} from './stellar-luminosity';

// Local 3-D stars need parallax. In the distant limit the projected
// catalogue can instead be sampled directly from the transported column.
export function projectedFraction(camera: CameraState) {
  const t = Math.min(1, cameraFrame(camera).shift / 12);
  return t*t*(3-2*t);
}

export const PLANE_FLOATS = 12 + 4 * FIELD_LEVELS;
export const FIELD_FLOATS = 3 * PLANE_FLOATS + 4 * FIELD_LEVELS;

const populations = new WeakMap<ProceduralGalaxyParams, {fraction:number} & ReturnType<typeof fieldLightShares>>();
export function stellarFootprint(camera: CameraState, params: ProceduralGalaxyParams,
                                 fraction: number, out: Float32Array) {
  out.fill(0);
  const distant = projectedFraction(camera);
  if (!distant || !(fraction > 0 && fraction < 1)) return;
  let population = populations.get(params);
  if (population?.fraction !== fraction) {
    population = {fraction, ...fieldLightShares(fraction)};
    populations.set(params,population);
  }
  out.set(population.quartiles, 3*PLANE_FLOATS);
  // Importance sample a reference exponential disc at two scale lengths.
  // Actual per-band weights come from the local line-of-sight integral,
  // including spiral structure, thickness, population and foreground dust.
  const stars = stellarBudget(params).stellarMass / .4;
  const density = stars * Math.exp(-2) / (2*Math.PI*SCENE_RD**2);
  const root = Math.sqrt((4**FIELD_LEVELS-1)/(3*density));
  const {origin,shift} = cameraFrame(camera);
  const r = cameraRotationMatrix(camera);
  // Blend overlapping projections through grazing incidence instead of
  // re-keying every star when the dominant view axis changes. A unit
  // direction has at least one component >= 1/sqrt(3) in magnitude.
  const weights = [2,0,1].map(k => {
    const t = Math.max(0, Math.min(1, (Math.abs(r[k+6]!) - .4) / .17));
    return t*t*(3-2*t);
  });
  const sum = weights[0]! + weights[1]! + weights[2]!;
  for (let slot=0; slot<3; slot++) {
    if (!weights[slot]) continue;
    const k = (slot+2)%3;
    const a=(k+1)%3, b=(k+2)%3;
    const depth = shift + origin[k]! / r[k+6]!;
    if (depth <= 0) continue;
    const scale = root * cameraFocalPx(camera) / depth;
    const cosine = Math.abs(r[6+k]!);
    if (scale*cosine <= 6) { out[slot*PLANE_FLOATS+8] = 1; continue; }
    // Keep the fractional position in f64 until after subtracting the
    // integer cell, even at an off-axis pointing millions of pixels out.
    const x = (origin[a]! - r[6+a]! * (origin[k]! / r[k+6]!)) / root;
    const y = (origin[b]! - r[6+b]! * (origin[k]! / r[k+6]!)) / root;
    const plane = out.subarray(slot*PLANE_FLOATS,(slot+1)*PLANE_FLOATS);
    const base = new Int32Array(plane.buffer,plane.byteOffset,2);
    base[0]=Math.floor(x);
    base[1]=Math.floor(y);
    plane.set([x-base[0]!,y-base[1]!,r[a]!*scale,r[b]!*scale,r[3+a]!*scale,r[3+b]!*scale],2);
    let left = 1;
    for (let i=0;i<FIELD_LEVELS;i++) {
      const width = scale * cosine / 2**i;
      const t = Math.max(0,Math.min(1,(width-6)/10));
      const share = population.shares[i]! * distant * t*t*(3-2*t);
      if (!share) break;
      left -= share;
      plane.set([share,scale*scale*cosine/4**i,2**i,1/2**i],12+4*i);
    }
    // Avoid leaving even a rounding pedestal under arbitrarily long exposures.
    plane[8]=distant===1 && scale*cosine >= 16*2**(FIELD_LEVELS-1) ? 0 : Math.max(0,left);
    plane[9]=weights[slot]! / sum;
  }
}
