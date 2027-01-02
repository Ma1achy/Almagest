import { clamp, dot, unit, type Vector3 } from '../../../core/math/vec';
import { fresnel } from '../../../core/physics/light/fresnel.twin';
import { broken } from '../../../core/result';
import { snellBend } from './optics';
import type { FourierSea } from './wave-surface';

export interface CausticSheetGrid {
  readonly size: number;
  readonly centreU: number;
  readonly centreV: number;
  readonly halfM: number;
  readonly data: Float32Array;
}

export interface CausticNetData {
  readonly sunInWaterUpZ: Vector3;
  readonly leanUV: readonly [number, number];
  readonly nearSheet: CausticSheetGrid;
  readonly farSheet: CausticSheetGrid;
  readonly volDepthsM: Float32Array;
  readonly volSheets: readonly CausticSheetGrid[];
  readonly nearDepthSheet: CausticSheetGrid;
  readonly farDepthSheet: CausticSheetGrid;
}

function samplePage1Bilinear(sheet: CausticSheetGrid, u: number, v: number): number {
  const k = sheet.size / (2 * sheet.halfM);
  const maxC = sheet.size - 1.001;
  const px = clamp((u - sheet.centreU + sheet.halfM) * k - 0.5, 0, maxC);
  const py = clamp((v - sheet.centreV + sheet.halfM) * k - 0.5, 0, maxC);
  const i = Math.floor(px);
  const j = Math.floor(py);
  const fx = px - i;
  const fy = py - j;
  const o = j * sheet.size + i;
  const a = sheet.data[o]!;
  const b = sheet.data[o + 1]!;
  const c = sheet.data[o + sheet.size]!;
  const d = sheet.data[o + sheet.size + 1]!;
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

function softenCausticSheet(
  sheet: CausticSheetGrid,
  depthAt: (u: number, v: number) => number,
  minRadiusPx: number,
): void {
  const n = sheet.size;
  const texel = (2 * sheet.halfM) / n;
  const tmp = new Float32Array(n * n);
  for (let dir = 0; dir < 2; dir++) {
    tmp.set(sheet.data);
    for (let j = 0; j < n; j++) {
      const v = sheet.centreV - sheet.halfM + (j + 0.5) * texel;
      for (let i = 0; i < n; i++) {
        const u = sheet.centreU - sheet.halfM + (i + 0.5) * texel;
        const rad = clamp((depthAt(u, v) * 0.0018) / texel, minRadiusPx, 10);
        const span = Math.ceil(2.2 * rad);
        let sum = 0;
        let wSum = 0;
        for (let k = -span; k <= span; k++) {
          const a = dir === 0 ? i + k : i;
          const b = dir === 0 ? j : j + k;
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const g = Math.exp(-0.5 * (k / rad) * (k / rad));
          sum += g * tmp[b * n + a]!;
          wSum += g;
        }
        sheet.data[j * n + i] = wSum > 0 ? sum / wSum : tmp[j * n + i]!;
      }
    }
  }
}

// source: refracted-ray caustic & volumetric sunbeam net deposition; underwater/planet-ocean/src/dive/waves.rs Nets::new().
export function buildCausticNets(
  sea: FourierSea,
  sunAirUpZ: Vector3,
  refractiveIndex: number,
  floorDepthAt: (u: number, v: number) => number,
  centreU: number,
  centreV: number,
  nearHalfM: number,
  farHalfM: number,
  deepestM: number,
  options: { readonly nearSize?: number; readonly farSize?: number; readonly volSize?: number; readonly calm?: number } = {},
): CausticNetData {
  if (!(deepestM >= 0 && Number.isFinite(deepestM))) return broken('Give the caustic net a finite nonnegative depth in metres.');
  const nNear = options.nearSize ?? 256;
  const nFar = options.farSize ?? 192;
  const nVol = options.volSize ?? 128;
  const calm = options.calm ?? 1;
  const sunA = unit(sunAirUpZ);
  const sz = Math.sqrt(Math.max(0.04, 1 - (1 - sunA[2] * sunA[2]) / (refractiveIndex * refractiveIndex)));
  const sunInWater: Vector3 = [sunA[0] / refractiveIndex, sunA[1] / refractiveIndex, sz];
  const lean: readonly [number, number] = [sunInWater[0] / sz, sunInWater[1] / sz];

  const makeDepthSheet = (halfM: number, size: number): CausticSheetGrid => {
    const data = new Float32Array(size * size);
    const texel = (2 * halfM) / size;
    for (let j = 0; j < size; j++) {
      const v = centreV - halfM + (j + 0.5) * texel;
      for (let i = 0; i < size; i++) {
        const u = centreU - halfM + (i + 0.5) * texel;
        data[j * size + i] = floorDepthAt(u, v);
      }
    }
    return { size, centreU, centreV, halfM, data };
  };

  const nearDepthSheet = makeDepthSheet(nearHalfM * 1.15, Math.min(256, nNear));
  const farDepthSheet = makeDepthSheet(farHalfM * 1.15, Math.min(192, nFar));

  const traceRays = (halfM: number, size: number): Float32Array => {
    const cell = (2 * halfM) / size;
    const rays = new Float32Array(size * size * 6);
    const downSun: Vector3 = [-sunA[0], -sunA[1], -sunA[2]];
    for (let j = 0; j < size; j++) {
      const y = centreV - halfM + (j + 0.5) * cell;
      for (let i = 0; i < size; i++) {
        const x = centreU - halfM + (i + 0.5) * cell;
        const s = sea.sampleRaw(x, y, cell * 1.4);
        const a = 1 + s.stretchXX * calm;
        const b = 1 + s.stretchYY * calm;
        const c = s.stretchXY * calm;
        const fold = Math.max(0.12, a * b - c * c);
        const sx = ((b * s.slopeX - c * s.slopeY) * calm) / fold;
        const sy = ((a * s.slopeY - c * s.slopeX) * calm) / fold;
        const nrm = unit([-sx, -sy, 1]);
        const bend = snellBend(downSun, nrm, 1 / refractiveIndex);
        if (bend.totalInternalReflection) continue;
        const cosIn = Math.max(0, dot(nrm, sunA));
        const passF = 1 - fresnel(cosIn, refractiveIndex);
        const invZ = -1 / Math.min(-0.15, bend.direction[2]);
        const flux = passF * fold * Math.max(0, 1 - (sx * sunA[0] + sy * sunA[1]) / Math.max(0.08, sunA[2]));
        const o = (j * size + i) * 6;
        rays[o] = x + s.shiftXM * calm;
        rays[o + 1] = y + s.shiftYM * calm;
        rays[o + 2] = s.heightM * calm;
        rays[o + 3] = bend.direction[0] * invZ + lean[0];
        rays[o + 4] = bend.direction[1] * invZ + lean[1];
        rays[o + 5] = flux;
      }
    }
    return rays;
  };

  const dropRays = (
    rays: Float32Array,
    rayN: number,
    rayHalf: number,
    sub: number,
    outN: number,
    outHalf: number,
    depthAt: (u: number, v: number) => number,
    steps: number,
  ): CausticSheetGrid => {
    const data = new Float32Array(outN * outN);
    const cell = (2 * rayHalf) / rayN;
    const q = outN / (2 * outHalf);
    const e0 = ((cell * q) / sub) ** 2;
    const rows = rayN - 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < rows; i++) {
        const o00 = (j * rayN + i) * 6;
        const o10 = o00 + 6;
        const o01 = o00 + rayN * 6;
        const o11 = o01 + 6;
        for (let vSub = 0; vSub < sub; vSub++) {
          const g = (vSub + 0.5) / sub;
          for (let uSub = 0; uSub < sub; uSub++) {
            const f = (uSub + 0.5) / sub;
            const w00 = (1 - f) * (1 - g);
            const w10 = f * (1 - g);
            const w01 = (1 - f) * g;
            const w11 = f * g;
            const sx = rays[o00]! * w00 + rays[o10]! * w10 + rays[o01]! * w01 + rays[o11]! * w11;
            const sy = rays[o00 + 1]! * w00 + rays[o10 + 1]! * w10 + rays[o01 + 1]! * w01 + rays[o11 + 1]! * w11;
            const sh = rays[o00 + 2]! * w00 + rays[o10 + 2]! * w10 + rays[o01 + 2]! * w01 + rays[o11 + 2]! * w11;
            const dx = rays[o00 + 3]! * w00 + rays[o10 + 3]! * w10 + rays[o01 + 3]! * w01 + rays[o11 + 3]! * w11;
            const dy = rays[o00 + 4]! * w00 + rays[o10 + 4]! * w10 + rays[o01 + 4]! * w01 + rays[o11 + 4]! * w11;
            const fl = rays[o00 + 5]! * w00 + rays[o10 + 5]! * w10 + rays[o01 + 5]! * w01 + rays[o11 + 5]! * w11;
            const x0 = sx - lean[0] * sh;
            const y0 = sy - lean[1] * sh;
            let d = depthAt(x0, y0);
            for (let st = 1; st < steps; st++) d = depthAt(x0 + dx * (d + sh), y0 + dy * (d + sh));
            const px = (x0 + dx * (d + sh) - centreU + outHalf) * q - 0.5;
            const py = (y0 + dy * (d + sh) - centreV + outHalf) * q - 0.5;
            if (px < 0 || py < 0 || px >= outN - 1 || py >= outN - 1) continue;
            const a0 = Math.floor(px);
            const b0 = Math.floor(py);
            const fa = px - a0;
            const fb = py - b0;
            const e = fl * e0;
            const dst = b0 * outN + a0;
            data[dst]! += e * (1 - fa) * (1 - fb);
            data[dst + 1]! += e * fa * (1 - fb);
            data[dst + outN]! += e * (1 - fa) * fb;
            data[dst + outN + 1]! += e * fa * fb;
          }
        }
      }
    }
    return { size: outN, centreU, centreV, halfM: outHalf, data };
  };

  const spread = (h: number) => h + 0.16 * Math.min(30, deepestM);
  const nearDepthFn = (u: number, v: number) => samplePage1Bilinear(nearDepthSheet, u, v);
  const farDepthFn = (u: number, v: number) => samplePage1Bilinear(farDepthSheet, u, v);

  const nearSpread = spread(nearHalfM);
  const nearRays = traceRays(nearSpread, nNear);
  const nearSheet = dropRays(nearRays, nNear, nearSpread, 3, nNear, nearHalfM, nearDepthFn, 3);
  softenCausticSheet(nearSheet, nearDepthFn, 0.75);

  const farSpread = spread(farHalfM);
  const farRays = traceRays(farSpread, nFar);
  const farSheet = dropRays(farRays, nFar, farSpread, 2, nFar, farHalfM, farDepthFn, 2);
  softenCausticSheet(farSheet, farDepthFn, 0.75);

  const volHalf = nearHalfM * 1.6;
  const volSpread = spread(volHalf);
  const volRays = traceRays(volSpread, nVol);
  const volDepths: number[] = [];
  const volSheets: CausticSheetGrid[] = [];
  for (let d = 0.12; d < deepestM * 1.3; d *= 1.45) {
    const sh = dropRays(volRays, nVol, volSpread, 2, nVol, volHalf, () => d, 1);
    softenCausticSheet(sh, () => d, 0.7);
    volDepths.push(d);
    volSheets.push(sh);
  }

  return {
    sunInWaterUpZ: sunInWater,
    leanUV: lean,
    nearSheet,
    farSheet,
    volDepthsM: new Float32Array(volDepths),
    volSheets,
    nearDepthSheet,
    farDepthSheet,
  };
}

export const CAUSTIC_MEAN = 0.96;
