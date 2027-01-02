import * as det from '../../../../../core/math/det';
import { f16BitsToF32 } from '../../presets/procedural/half';
import { pointLum1e6LsunR } from './starfield/points';
import { metaArchetype } from '../../../../../generated/abi.gen';
import { STELLAR_POINT_FLOATS, VolumeKind, Word } from '../../types';
import type { GalaxyStructureContext } from '../galaxy-field';

/**
 * King (1962) clusters. Members are point stars placed by the 3D King
 * density. The light below them is an
 * emissivity field, read through clusterUnresolvedEmissivity(), for the
 * volume march to integrate with the rest of the unresolved starlight.
 *
 * Concentration c = log10(r_t / r_c). Each cluster record carries c in
 * microDetail. Its scale is the Gaussian sigma that matches its projected
 * half-light radius R_h, so r_t = 1.177 sigma / (R_h / r_t) per axis.
 */

const GRID = 1024;

interface KingTable {
  readonly cdf: Float64Array;
  readonly rho: Float64Array;
  readonly halfLight: number;
}

const tables = new Map<number, KingTable>();

function kingDensity3d(s: number, xt: number): number {
  if (s >= 1) return 0;
  const x = s * xt;
  const z = Math.sqrt((1 + x * x) / (1 + xt * xt));
  const zz = Math.min(z, 1);
  return (det.acos(zz) / zz - Math.sqrt(1 - zz * zz)) / (zz * zz);
}

export function kingTable(c: number): KingTable {
  const key = Math.round(c * 100) / 100;
  const hit = tables.get(key);
  if (hit) return hit;
  const xt = det.pow10(key);
  const rho = new Float64Array(GRID + 1);
  const cdf = new Float64Array(GRID + 1);
  for (let i = 0; i <= GRID; i++) rho[i] = kingDensity3d(i / GRID, xt);
  let acc = 0;
  for (let i = 1; i <= GRID; i++) {
    const sub = 16;
    for (let k = 0; k < sub; k++) {
      const s = (i - 1 + (k + .5) / sub) / GRID;
      acc += 4 * Math.PI * s * s * kingDensity3d(s, xt) / (GRID * sub);
    }
    cdf[i] = acc;
  }
  for (let i = 0; i <= GRID; i++) {
    cdf[i]! /= acc;
    rho[i]! /= acc;
  }
  const surf = (X: number) => det.whole(Math.max(0, 1 / Math.sqrt(1 + X * X) - 1 / Math.sqrt(1 + xt * xt)), 2);
  const n = 8192;
  const enc = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const s = (i - .5) / n;
    enc[i] = enc[i - 1]! + surf(s * xt) * s / n;
  }
  let j = 0;
  while (enc[j]! < .5 * enc[n]!) j++;
  const t: KingTable = { cdf, rho, halfLight: j / n };
  tables.set(key, t);
  return t;
}

export function sampleKingRadius(c: number, u: number): number {
  const { cdf } = kingTable(c);
  let lo = 0, hi = GRID;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! < u) lo = mid; else hi = mid;
  }
  const span = cdf[hi]! - cdf[lo]!;
  return (lo + (span > 0 ? (u - cdf[lo]!) / span : 0)) / GRID;
}

export function kingTidalPerSigma(c: number): number {
  return 1.177 / kingTable(c).halfLight;
}

export interface ClusterUnresolvedSource {
  readonly slot: number;
  readonly seed: number;
  readonly center: readonly [number, number, number];
  readonly tidal: readonly [number, number, number];
  readonly quat: readonly [number, number, number, number];
  readonly concentration: number;
  lum1e6LsunR: number;
  readonly logAgeYr: number;
  readonly logZSolar: number;
}

export function clusterSources(ctx?: Pick<GalaxyStructureContext, 'clusters'>): ClusterUnresolvedSource[] {
  return (ctx?.clusters ?? []).map(source => ({ ...source }));
}

export function clusterUnresolvedSources(source: Float32Array | Pick<GalaxyStructureContext, 'clusters'>): ClusterUnresolvedSource[] {
  if (!(source instanceof Float32Array)) return clusterSources(source);
  const records = source;
  const words = new Uint32Array(records.buffer, records.byteOffset, records.length);
  const out: ClusterUnresolvedSource[] = [];
  for (let o = 0; o + STELLAR_POINT_FLOATS <= records.length; o += STELLAR_POINT_FLOATS) {
    if (metaArchetype(words[o + Word.meta]!) !== VolumeKind.CLUSTER) continue;
    const lum = pointLum1e6LsunR(records[o + Word.log_amp]!);
    if (!(lum > 1e-8)) continue;
    const spec01 = words[o + Word.spec01]!, spec23 = words[o + Word.spec23]!;
    const c = f16BitsToF32(spec23 >>> 16) || 1;
    const k = kingTidalPerSigma(c);
    out.push({
      slot: o / STELLAR_POINT_FLOATS, seed: words[o + Word.seed_id]!,
      center: [records[o]!, records[o + 1]!, records[o + 2]!],
      tidal: [records[o + Word.scale]! * k, records[o + Word.scale + 1]! * k, records[o + Word.scale + 2]! * k],
      quat: [records[o + Word.quat]!, records[o + Word.quat + 1]!, records[o + Word.quat + 2]!, records[o + Word.quat + 3]!],
      concentration: c,
      lum1e6LsunR: lum,
      logAgeYr: f16BitsToF32(spec01 & 0xffff),
      logZSolar: f16BitsToF32(spec01 >>> 16),
    });
  }
  return out;
}

export function associationOffset(seed: number, group: number): [number, number, number] {
  const az = (seed & 63) * Math.PI / 32;
  const z = ((seed >>> 6) & 63) / 32 - 63/64;
  const r = Math.sqrt(1-z*z);
  const a = group & 1 ? -1 : 1, b = group & 2 ? -1 : 1;
  const x = a*z + a*b*r;
  const scale = .22243021;
  return [scale*(x*det.cos(az)-b*det.sin(az)), scale*(x*det.sin(az)+b*det.cos(az)),
    scale*(a*b*z-a*r)];
}

function toLocal(q: readonly number[], v: [number, number, number]): [number, number, number] {
  const qx = -q[0]!, qy = -q[1]!, qz = -q[2]!, qw = q[3]!;
  const tx = 2 * (qy * v[2] - qz * v[1]), ty = 2 * (qz * v[0] - qx * v[2]), tz = 2 * (qx * v[1] - qy * v[0]);
  return [v[0] + qw * tx + (qy * tz - qz * ty), v[1] + qw * ty + (qz * tx - qx * tz), v[2] + qw * tz + (qx * ty - qy * tx)];
}

export function clusterUnresolvedEmissivity(
  sources: readonly ClusterUnresolvedSource[],
  pos: readonly [number, number, number],
  colour: (logAgeYr: number, logZSolar: number) => readonly [number, number, number] = () => [1, 1, 1],
): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const s of sources) {
    const local = toLocal(s.quat, [pos[0] - s.center[0], pos[1] - s.center[1], pos[2] - s.center[2]]);
    const x = local[0]/s.tidal[0], y = local[1]/s.tidal[1], z = local[2]/s.tidal[2];
    if (x*x+y*y+z*z >= 1) continue;
    const { rho } = kingTable(s.concentration);
    const loose = s.concentration === .5;
    let value = 0;
    for (let j = 0; j < (loose ? 4 : 1); j++) {
      const offset = loose ? associationOffset(s.seed,j) : [0,0,0];
      const u = det.hypot(x-offset[0]!,y-offset[1]!,z-offset[2]!) * (loose ? 2 : 1);
      if (u >= 1) continue;
      const f = u * GRID, i = Math.floor(f);
      value += (rho[i]! + (f-i)*(rho[i+1]! - rho[i]!)) * (loose ? 2 : 1);
    }
    const density = value * s.lum1e6LsunR / (s.tidal[0] * s.tidal[1] * s.tidal[2]);
    const col = colour(s.logAgeYr, s.logZSolar);
    out[0] += density * col[0];
    out[1] += density * col[1];
    out[2] += density * col[2];
  }
  return out;
}
