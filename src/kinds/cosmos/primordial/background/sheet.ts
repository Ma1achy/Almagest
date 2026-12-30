import { unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import { BEND_RINGS, clusterPart, deflection, project, skyPiece, smoothRings } from '../core';
import {
  foregroundEmissionUk,
  wideScaleColour,
  type ForegroundColumns,
  type GalacticForegroundRecord,
} from './foreground';
import { AXIS, falseColour, frameFor, PATCH, polarise, ringAngle, szShape, T0 } from './sky';

export interface FirstLightSheetRecord {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly projection: 'camera' | 'oval';
  readonly axis: Vector3;
  readonly fovDeg: number;
  readonly limitUk: number;
  readonly polarised: boolean;
  readonly lensing: boolean;
  readonly topBand?: number;
  readonly rings?: number;
  readonly foreground?: {
    readonly record: GalacticForegroundRecord;
    readonly columns: ForegroundColumns;
    readonly frequencyGHz?: number;
  };
  readonly baseTemperature?: Float32Array;
  readonly clusterMap?: {
    readonly width: number;
    readonly height: number;
    readonly stepRad: number;
    readonly data: Float32Array;
    readonly frequencyGHz: number;
  };
}

function cubicWeights(f: number): [number, number, number, number] {
  const g = f * f;
  const h = g * f;
  return [
    -0.5 * h + g - 0.5 * f,
    1.5 * h - 2.5 * g + 1,
    -1.5 * h + 2 * g + 0.5 * f,
    0.5 * h - 0.5 * g,
  ];
}

function ringCoords(d: Vector3, rings: number): [number, number] {
  const th = Math.atan2(Math.hypot(d[0], d[1]), d[2]);
  const row = rings - 1 - (th * (rings + 0.5) / Math.PI - 0.75);
  let phi = Math.atan2(d[1], d[0]) / (2 * Math.PI);
  phi = phi - Math.floor(phi);
  return [row, phi * 2 * rings];
}

function sampleRingsBilinear2(buf: Float32Array, rings: number, d: Vector3): [number, number] {
  const [rf, cf] = ringCoords(d, rings);
  const r0 = Math.floor(rf);
  const c0 = Math.floor(cf);
  const fr = rf - r0;
  const fc = cf - c0;
  const nlon = 2 * rings;
  const read = (row: number, col: number, ch: number) => {
    let r = row;
    let c = col;
    if (r < 0) { r = -1 - r; c += rings; }
    else if (r >= rings) { r = 2 * rings - 1 - r; c += rings; }
    c = ((c % nlon) + nlon) % nlon;
    return buf[2 * (r * nlon + c) + ch]!;
  };
  const out0 = (read(r0, c0, 0) * (1 - fc) + read(r0, c0 + 1, 0) * fc) * (1 - fr)
    + (read(r0 + 1, c0, 0) * (1 - fc) + read(r0 + 1, c0 + 1, 0) * fc) * fr;
  const out1 = (read(r0, c0, 1) * (1 - fc) + read(r0, c0 + 1, 1) * fc) * (1 - fr)
    + (read(r0 + 1, c0, 1) * (1 - fc) + read(r0 + 1, c0 + 1, 1) * fc) * fr;
  return [out0, out1];
}

function sampleRingsBicubic(buf: Float32Array, rings: number, d: Vector3): number {
  const [rf, cf] = ringCoords(d, rings);
  const r0 = Math.floor(rf);
  const c0 = Math.floor(cf);
  const wr = cubicWeights(rf - r0);
  const wc = cubicWeights(cf - c0);
  const nlon = 2 * rings;
  let total = 0;
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      let rr = r0 + a - 1;
      let cc = c0 + b - 1;
      if (rr < 0) { rr = -1 - rr; cc += rings; }
      else if (rr >= rings) { rr = 2 * rings - 1 - rr; cc += rings; }
      cc = ((cc % nlon) + nlon) % nlon;
      total += wr[a]! * wc[b]! * buf[rr * nlon + cc]!;
    }
  }
  return total;
}

function deflectDirection(d: Vector3, bend: Float32Array, rings: number): Vector3 {
  const [at, ap] = sampleRingsBilinear2(bend, rings, d);
  const s = Math.max(Math.hypot(d[0], d[1]), 1e-5);
  const cx = d[0] / s;
  const cy = d[1] / s;
  return unit([
    d[0] + at * d[2] * cx - ap * cy,
    d[1] + at * d[2] * cy + ap * cx,
    d[2] - at * s,
  ]);
}

// source: cloud/cmb sheets.py (lic)
export function makeLicGrain(size = 512): { readonly field: Float32Array; readonly mean: number; readonly spread: number } {
  const white = new Float32Array(size * size);
  let state = 2;
  for (let i = 0; i < white.length; i++) {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    let mixed = Math.imul(state ^ (state >>> 12), 0x297a2d39);
    mixed ^= mixed >>> 15;
    white[i] = (mixed >>> 0) / 4294967296;
  }
  const weights = [-3, -2, -1, 0, 1, 2, 3].map(a => Math.exp(-a * a / 1.28));
  const wSum = weights.reduce((a, b) => a + b, 0);
  const blur1D = (src: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let total = 0;
        for (let a = -3; a <= 3; a++) {
          const sx = (x + a * dx + size) % size;
          const sy = (y + a * dy + size) % size;
          total += weights[a + 3]! * src[sy * size + sx]!;
        }
        out[y * size + x] = total / wSum;
      }
    }
    return out;
  };
  const soft = blur1D(blur1D(white, 1, 0), 0, 1);
  let sum = 0;
  let sumSq = 0;
  const samples = 4096;
  for (let i = 0; i < samples; i++) {
    let t = 0;
    let k = 0;
    for (let a = -25; a <= 25; a++) {
      const g = (1 - Math.abs(a) / 26) * (a ? 1 : 2);
      t += g * soft[((i * 61) % size) * size + (i * 7 + a + size) % size]!;
      k += g;
    }
    const v = t / k;
    sum += v;
    sumSq += v * v;
  }
  const mean = sum / samples;
  const spread = Math.sqrt(Math.max(1e-12, sumSq / samples - mean * mean));
  return { field: soft, mean, spread };
}

export function renderFirstLightSheet(record: FirstLightSheetRecord): Result<{ readonly rgba: Uint8Array; readonly width: number; readonly height: number }, AnswerFault> {
  const { width, height, seed, projection, axis, fovDeg, limitUk, polarised, lensing } = record;
  if (!(width > 0 && height > 0 && limitUk > 0)) {
    return failed({ kind: 'outside-law', law: 'first-light-sheet', says: 'Supply positive dimensions and microkelvin scale.' });
  }
  const rgba = new Uint8Array(4 * width * height);
  const back: Vector3 = [0.028, 0.03, 0.036];

  if (projection === 'oval') {
    const rings = smoothRings(record.rings ?? Math.ceil(height * 1.5));
    let bend: Float32Array | null = null;
    if (lensing) {
      const bendDirs = new Float64Array(6 * BEND_RINGS * BEND_RINGS);
      for (let r = 0, o = 0; r < BEND_RINGS; r++) {
        const th = ringAngle(r, BEND_RINGS);
        const s = Math.sin(th);
        const c = Math.cos(th);
        for (let col = 0; col < 2 * BEND_RINGS; col++, o += 3) {
          const p = Math.PI * col / BEND_RINGS;
          bendDirs[o] = s * Math.cos(p);
          bendDirs[o + 1] = s * Math.sin(p);
          bendDirs[o + 2] = c;
        }
      }
      bend = deflection(project('bending', bendDirs, 0, 3, seed, [0, 0, 0]), BEND_RINGS);
    }
    const sky = skyPiece(0, rings, 0, 2 * rings, seed, [0, 0, 0], null, rings, record.topBand ?? 5);
    const wide = Math.min(width, 2 * height);
    const midX = width / 2;
    const midY = height / 2;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const qx = (x + 0.5 - midX) / wide * 2 * 1.01;
        const qy = -(y + 0.5 - midY) / wide * 4 * 1.01;
        const inside = (1 - Math.hypot(qx, qy)) * wide / 2;
        const mask = Math.max(0, Math.min(1, inside));
        const idx = y * width + x;
        const o = 4 * idx;
        if (mask <= 0) {
          rgba[o] = Math.round(back[0] * 255);
          rgba[o + 1] = Math.round(back[1] * 255);
          rgba[o + 2] = Math.round(back[2] * 255);
          rgba[o + 3] = 255;
          continue;
        }
        const t = Math.asin(Math.max(-1, Math.min(1, qy)));
        const lat = Math.asin(Math.max(-1, Math.min(1, (2 * t + Math.sin(2 * t)) / Math.PI)));
        const lon = Math.max(-Math.PI, Math.min(Math.PI, -Math.PI * qx / Math.max(Math.cos(t), 1e-6)));
        let dir: Vector3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
        if (bend) dir = deflectDirection(dir, bend, BEND_RINGS);
        const cmbUk = sampleRingsBicubic(sky, rings, dir) * T0 * 1e6;
        let rgb: Vector3;
        if (record.foreground && idx < record.foreground.columns.tau353.length) {
          const cols = record.foreground.columns;
          const fgEm = foregroundEmissionUk(
            cols.tau353[idx]!,
            cols.freeFree30K[idx]!,
            cols.sync30K[idx]!,
            record.foreground.record,
            record.foreground.frequencyGHz,
          );
          rgb = wideScaleColour(cmbUk + fgEm.totalUk);
        } else {
          rgb = falseColour(cmbUk, limitUk);
        }
        rgba[o] = Math.round((back[0] * (1 - mask) + rgb[0] * mask) * 255);
        rgba[o + 1] = Math.round((back[1] * (1 - mask) + rgb[1] * mask) * 255);
        rgba[o + 2] = Math.round((back[2] * (1 - mask) + rgb[2] * mask) * 255);
        rgba[o + 3] = 255;
      }
    }
    return succeeded({ rgba, width, height });
  }

  const [east, north, forward] = frameFor(axis);
  const stepRad = fovDeg * Math.PI / 180 / width;
  const dirs = new Float64Array(3 * width * height);
  for (let y = 0; y < height; y++) {
    const b = -(y - height / 2 + 0.5) * stepRad;
    for (let x = 0; x < width; x++) {
      const a = (x - width / 2 + 0.5) * stepRad;
      const d = unit([
        a * east[0] + b * north[0] + forward[0],
        a * east[1] + b * north[1] + forward[1],
        a * east[2] + b * north[2] + forward[2],
      ]);
      const o = 3 * (y * width + x);
      dirs[o] = d[0];
      dirs[o + 1] = d[1];
      dirs[o + 2] = d[2];
    }
  }
  const bandTop = record.topBand ?? PATCH.top;
  const temp = record.baseTemperature ?? project('temperature', dirs, 0, bandTop, seed, [0, 0, 0]);
  let polQU: Float32Array | undefined;
  let grain: ReturnType<typeof makeLicGrain> | undefined;
  if (polarised) {
    const psi = project('polarisation', dirs, 0, bandTop, seed, [0, 0, 0]);
    polQU = polarise(psi, width, height, stepRad);
    grain = makeLicGrain(512);
  }
  const szAt = record.clusterMap ? szShape(record.clusterMap.frequencyGHz, T0) : 0;
  const licSteps = Math.round(26 * Math.max(1, width / 1920));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      let deltaT = temp[idx]!;
      if (record.clusterMap) {
        const cm = record.clusterMap;
        const cx = Math.min(cm.width - 1, Math.max(0, Math.floor(x * cm.width / width)));
        const cy = Math.min(cm.height - 1, Math.max(0, Math.floor(y * cm.height / height)));
        const co = 4 * (cy * cm.width + cx);
        deltaT += cm.data[co]! * szAt - cm.data[co + 1]!;
      }
      const rgb = falseColour(deltaT * T0 * 1e6, limitUk);
      if (polarised && polQU && grain) {
        const q0 = polQU[2 * idx]!;
        const u0 = polQU[2 * idx + 1]!;
        const strength = Math.min(1, Math.hypot(q0, u0) * T0 * 1e6 / 11);
        if (strength > 0.02) {
          let tSum = 0;
          let wSum = 0;
          const gSize = 512;
          for (const side of [-1, 1] as const) {
            let ax = x;
            let ay = y;
            let wx = 0;
            let wy = 0;
            for (let step = 0; step < licSteps; step++) {
              const ix = Math.round(ax);
              const iy = Math.round(ay);
              if (ix < 0 || iy < 0 || ix >= width || iy >= height) break;
              const gWeight = 1 - step / licSteps;
              const pIdx = iy * width + ix;
              const ang = 0.5 * Math.atan2(polQU[2 * pIdx + 1]!, polQU[2 * pIdx]!);
              let dx = Math.cos(ang);
              let dy = -Math.sin(ang);
              tSum += gWeight * grain.field[(iy % gSize) * gSize + (ix % gSize)]!;
              wSum += gWeight;
              if (step === 0) {
                dx *= side;
                dy *= side;
              } else if (dx * wx + dy * wy < 0) {
                dx = -dx;
                dy = -dy;
              }
              ax += dx;
              ay += dy;
              wx = dx;
              wy = dy;
            }
          }
          const lic = (tSum / Math.max(wSum, 1e-9) - grain.mean) / grain.spread;
          for (let c = 0; c < 3; c++) {
            rgb[c] = Math.max(0, Math.min(1, rgb[c]! * (1 + 0.16 * strength * lic) + 0.02 * strength * lic));
          }
        }
      }
      const o = 4 * idx;
      rgba[o] = Math.round(rgb[0] * 255);
      rgba[o + 1] = Math.round(rgb[1] * 255);
      rgba[o + 2] = Math.round(rgb[2] * 255);
      rgba[o + 3] = 255;
    }
  }
  return succeeded({ rgba, width, height });
}

export function defaultClusterShadowMap(row0 = 0, rows = 540) {
  const width = 960;
  const height = rows;
  const stepRad = (32 / 60) * Math.PI / 180 / width;
  const data = clusterPart(row0, rows);
  return { width, height, stepRad, axis: unit(AXIS), data };
}
