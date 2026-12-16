import { metaArchetype } from '../generated/abi';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, Word } from '../types';

function f16BitsToF32(h: number): number {
  const e = (h >>> 10) & 0x1f, m = h & 0x3ff, s = h & 0x8000 ? -1 : 1;
  return s * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : 2 ** (e - 15) * (1 + m / 1024));
}

/**
 * King (1962) clusters. Members are point stars placed by the 3D King
 * density. The light below them is not drawn as a splat: it is an
 * emissivity field, read through clusterUnresolvedEmissivity(), for the
 * volume march to integrate with the rest of the unresolved starlight.
 *
 * Concentration c = log10(r_t / r_c). Each cluster record carries c in
 * microDetail. Its scale is the Gaussian sigma that matches its projected
 * half-light radius R_h, so r_t = 1.177 sigma / (R_h / r_t) per axis.
 */

const GRID = 1024;

interface KingTable {
  /** Cumulative 3D mass on r / r_t in [0, 1], GRID + 1 knots. */
  readonly cdf: Float64Array;
  /** 3D density (r / r_t units), integral over the unit ball = 1. */
  readonly rho: Float64Array;
  /** Projected half-light radius over tidal radius. */
  readonly halfLight: number;
}

const tables = new Map<number, KingTable>();

function kingDensity3d(s: number, xt: number): number {
  // s = r / r_t. King's z = sqrt((1 + x^2) / (1 + x_t^2)) with x = r / r_c.
  if (s >= 1) return 0;
  const x = s * xt;
  const z = Math.sqrt((1 + x * x) / (1 + xt * xt));
  const zz = Math.min(z, 1);
  return (Math.acos(zz) / zz - Math.sqrt(1 - zz * zz)) / (zz * zz);
}

export function kingTable(c: number): KingTable {
  const key = Math.round(c * 100) / 100;
  const hit = tables.get(key);
  if (hit) return hit;
  const xt = 10 ** key;
  const rho = new Float64Array(GRID + 1);
  const cdf = new Float64Array(GRID + 1);
  // Integrate on s^3 knots near the dense core for accuracy.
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
  // Projected profile, King's surface density, and its half-light radius.
  const surf = (X: number) => Math.max(0, 1 / Math.sqrt(1 + X * X) - 1 / Math.sqrt(1 + xt * xt)) ** 2;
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

/** Radius over r_t that encloses mass fraction u of a King sphere. */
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

/** Tidal radius per unit of the record's half-light-matched Gaussian sigma. */
export function kingTidalPerSigma(c: number): number {
  return 1.177 / kingTable(c).halfLight;
}

export interface ClusterUnresolvedSource {
  readonly slot: number;
  readonly seed: number;
  readonly center: readonly [number, number, number];
  /** Tidal radii along the record axes, in scene units. */
  readonly tidal: readonly [number, number, number];
  /** Record rotation, local to world (x, y, z, w). */
  readonly quat: readonly [number, number, number, number];
  readonly concentration: number;
  /** Unresolved R-band luminosity, 1e6 Lsun. */
  lum1e6LsunR: number;
  readonly logAgeYr: number;
  readonly logZSolar: number;
}

const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

/** Collect the unresolved cluster light from a splat buffer. */
export function clusterUnresolvedSources(splats: Float32Array): ClusterUnresolvedSource[] {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  const out: ClusterUnresolvedSource[] = [];
  for (let o = 0; o + RADIATIVE_SPLAT_3D_FLOATS <= splats.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.STAR_CLUSTER) continue;
    const lum = softplus(splats[o + Word.log_amp]!);
    if (!(lum > 1e-8)) continue;
    const spec01 = words[o + Word.spec01]!, spec23 = words[o + Word.spec23]!;
    const c = f16BitsToF32(spec23 >>> 16) || 1;
    const k = kingTidalPerSigma(c);
    out.push({
      slot: o / RADIATIVE_SPLAT_3D_FLOATS, seed: words[o + Word.seed_id]!,
      center: [splats[o]!, splats[o + 1]!, splats[o + 2]!],
      tidal: [splats[o + Word.scale]! * k, splats[o + Word.scale + 1]! * k, splats[o + Word.scale + 2]! * k],
      quat: [splats[o + Word.quat]!, splats[o + Word.quat + 1]!, splats[o + Word.quat + 2]!, splats[o + Word.quat + 3]!],
      concentration: c,
      lum1e6LsunR: lum,
      logAgeYr: f16BitsToF32(spec01 & 0xffff),
      logZSolar: f16BitsToF32(spec01 >>> 16),
    });
  }
  return out;
}

/** Loose associations are unbound groups. Represent their substructure
 * with four equal King populations, each half the parent scale. A
 * rotated tetrahedron preserves the centroid and all second moments:
 * E[(r/rt)^2] = .1979008 from kingTable(.5), so each displacement
 * coordinate before rotation is sqrt((1-.5²)*.1979008/3). The full
 * support remains inside rt. See association_offset in splat-types. */
export function associationOffset(seed: number, group: number): [number, number, number] {
  const az = (seed & 63) * Math.PI / 32;
  const z = ((seed >>> 6) & 63) / 32 - 63/64;
  const r = Math.sqrt(1-z*z);
  const a = group & 1 ? -1 : 1, b = group & 2 ? -1 : 1;
  const x = a*z + a*b*r;
  const scale = .22243021;
  return [scale*(x*Math.cos(az)-b*Math.sin(az)), scale*(x*Math.sin(az)+b*Math.cos(az)),
    scale*(a*b*z-a*r)];
}

/** Rotate v by the conjugate of q (world to local). */
function toLocal(q: readonly number[], v: [number, number, number]): [number, number, number] {
  const qx = -q[0]!, qy = -q[1]!, qz = -q[2]!, qw = q[3]!;
  const tx = 2 * (qy * v[2] - qz * v[1]), ty = 2 * (qz * v[0] - qx * v[2]), tz = 2 * (qx * v[1] - qy * v[0]);
  return [v[0] + qw * tx + (qy * tz - qz * ty), v[1] + qw * ty + (qz * tx - qx * tz), v[2] + qw * tz + (qx * ty - qy * tx)];
}

/**
 * Unresolved cluster emissivity at a scene position, per scene unit cubed.
 * colour(logAge, logZ) gives the band fluxes per unit R-band luminosity,
 * so the caller's own SSP tables fix the colour. Each source integrates
 * to its luminosity times its colour.
 */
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
      const u = Math.hypot(x-offset[0]!,y-offset[1]!,z-offset[2]!) * (loose ? 2 : 1);
      if (u >= 1) continue;
      const f = u * GRID, i = Math.floor(f);
      // Each subgroup gets 1/4 of the flux in 1/8 of the volume.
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
