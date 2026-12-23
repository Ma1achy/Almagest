// One lit region of the real scene, ready to draw: its gas, front map and crafted pieces.
import { EYE_BANDS, EYE_HA_BANDS, CONE_XYZ } from '../../../src/photometric/physics/cones';
import fs from 'node:fs';
import path from 'node:path';
import { generateProceduralSplats } from '../../../src/photometric/procedural';
import { defaultSessionState } from '../../../src/session/renderer-session';
import { sceneDust } from '../../../src/photometric/physics/gas/birthplace';
import { GAS_MAP_PHI, GAS_MAP_R, prepareGasMaps, TAU_PER_H } from '../../../src/photometric/physics/dust/gas-maps';
import { HA_PER_PHOTON } from '../../../src/photometric/physics/gas/ionisation';
import { buildFrontMap, octEncode, type FrontMap } from '../../../src/photometric/physics/nebular/front';
import { channelGrainOptics, haPerMillionLsunR, NEBULA_LOG_AGE, nebularGroupLight, resolveBandWavelengthsUm } from '../../../src/photometric/spectra';
import { birthGas, frontAge, clusterStars, frontReach, sourceSpread, discMean, type HiiCluster } from '../../../src/photometric/volume/hii-clusters';
import { stirFlows, stirTile, STIR_N } from '../../../src/photometric/physics/nebular/stir';
import { craftGas, sweptGas, type CraftedGas, type TileRead } from '../../../src/photometric/physics/nebular/crafted';
import { buildCraftMap, type CraftMap } from '../../../src/photometric/physics/nebular/crafted-front';
import { youngBodies, type YoungBodies } from '../../../src/photometric/physics/nebular/young';
import { gatherPoint } from '../../../src/photometric/physics/gas/gather';
import { fastField } from './field';

export type V3 = [number, number, number];
/** Trilinear periodic read of the turbulence tile into one shared array. */
export function tileReader(): TileRead {
  const tile = stirTile(1.33), n = STIR_N, m = n - 1;
  const ring = Array.from({ length: 4 }, () => new Float64Array(4));
  let at = 0;
  return u => {
    const out = ring[at = (at + 1) & 3]!;
    const x = u[0]! * n, y = u[1]! * n, z = u[2]! * n, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
    const i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * n, j1 = ((j + 1) & m) * n, k0 = (k & m) * n * n, k1 = ((k + 1) & m) * n * n;
    for (let h = 0; h < 4; h++) {
      const g = (o: number) => tile[4 * o + h]!;
      const p = (1 - b) * ((1 - a) * g(i0 + j0 + k0) + a * g(i1 + j0 + k0)) + b * ((1 - a) * g(i0 + j1 + k0) + a * g(i1 + j1 + k0));
      const q = (1 - b) * ((1 - a) * g(i0 + j0 + k1) + a * g(i1 + j0 + k1)) + b * ((1 - a) * g(i0 + j1 + k1) + a * g(i1 + j1 + k1));
      out[h] = (1 - c) * p + c * q;
    }
    return out;
  };
}

/** The same read of a stored flow (stirFlows). */
function flowReader(f: Float32Array) {
  const n = STIR_N, m = n - 1;
  return (u: readonly number[], w0: number, out: Float64Array) => {
    const x = u[0]! * n, y = u[1]! * n, z = u[2]! * n, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
    for (let q = 0; q < 8; q++) {
      const w = w0 * (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c), o = 3 * (((i + (q & 1)) & m) + n * (((j + (q >> 1 & 1)) & m) + n * ((k + (q >> 2)) & m)));
      out[0]! += w * f[o]!; out[1]! += w * f[o + 1]!; out[2]! += w * f[o + 2]!;
    }
  };
}

const XYZ_RGB = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]];
/** Light through the cone bands as linear sRGB. */
const toRgb = (v: number[]) => {
  const X = CONE_XYZ.map(r => r.reduce((a, b, i) => a + b * v[i]!, 0));
  return XYZ_RGB.map(r => r.reduce((a, b, i) => a + b * X[i]!, 0));
};
export function scene(seed?: number) {
  const st = defaultSessionState(256, 256), params = { ...st.params, ...(seed === undefined ? {} : { seed }), gatheredClouds: process.env.GATHER !== '0', regionHistory: process.env.PAST !== '0' };
  const ctx = generateProceduralSplats(params).structureCtx, gas = ctx.gas!, pc = 1000 * gas.kpcPerUnit;
  // Through the eye's cones with the extra hydrogen exposure, as the Signature look sees it.
  const obs = { ...st.obs, redshiftZ: 0, look: 'signature' as const, showAtRest: true, bandIds: process.env.BANDS ? process.env.BANDS.split(',') as unknown as typeof EYE_BANDS : process.env.HYDROGEN === '1' ? EYE_BANDS : EYE_HA_BANDS },
    // Clusters are born by this field, so the pictures use it too (docs/objects/crafted-gas.md, "Shear").
    dust = sceneDust(ctx), field = fastField(dust);
  // The share of their gas the disc can give the clouds, as the renderer finds it.
  const { kept } = prepareGasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
  return { ctx, gas, pc, kept, field, mean: discMean(ctx, gas), seed: params.seed >>> 0, clusters: ctx.hii!.clusters,
    colour: nebularGroupLight(obs), grain: channelGrainOptics(obs, resolveBandWavelengthsUm(obs)),
    line: HA_PER_PHOTON * 1e49 / haPerMillionLsunR(NEBULA_LOG_AGE, 0), stars: gas.ionised.mappedStars / ctx.hii!.mass, tile: tileReader(), flows: stirFlows(stirTile(1.33)).map(flowReader), toRgb: process.env.BANDS ? (v: number[]) => v : toRgb };
}
export type Scene = ReturnType<typeof scene>;

/** Every region young enough to matter, in an order that has nothing to do with looks, spread by a fixed stride. */
export function unpicked(s: Scene, count: number) {
  const list = s.clusters.filter(c => c.ageMyr > 0.25 && c.ageMyr < 5), step = Math.max(1, Math.floor(list.length / count));
  return Array.from({ length: count }, (_, i) => list[(i * step) % list.length]!);
}

export interface Region {
  c: HiiCluster; map: FrontMap; craft: CraftedGas | null; craftMap: CraftMap | null; rMax: number;
  mean: (x: number, y: number, z: number) => number;
  /** Where the disc's gas now at a scene point came from: point, density factor, stretch (gather.wgsl). */
  from: (x: number, y: number, z: number) => Float64Array;
  /** Longest step that follows the clouds at a scene point, pc. */
  pace: (x: number, y: number, z: number) => number; cloud: ReturnType<typeof birthGas>; stars: { at: V3; light: number }[]; core: number; tau: number; young: YoungBodies | null;
}
export function region(s: Scene, c: HiiCluster, crafted: boolean, n = 128, cache?: string): Region {
  // The disc's mean gas hardly changes over a region: read it once on a coarse grid.
  const rMax = frontReach(c), gathers = c.gathers ?? [], G = gathers.length ? 41 : 13, span = 1.3 * Math.max(rMax, 4 * c.cloudPc, ...gathers.map(g => 0.8 * g.reach + Math.hypot(...g.at.map((x, a) => x - c.centre[a]!)) * s.pc)), grid = new Float64Array(G ** 3);
  for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++)
    grid[i + G * (j + G * k)] = s.mean([i, j, k].map((x, a) => c.centre[a]! + (2 * x / (G - 1) - 1) * span / s.pc) as V3);
  const mean = (x: number, y: number, z: number) => {
    const f = (v: number) => Math.min(G - 1.001, Math.max(0, (v / span + 1) * (G - 1) / 2)), a = f(x), b = f(y), d = f(z), i = Math.floor(a), j = Math.floor(b), k = Math.floor(d), p = a - i, q = b - j, r = d - k;
    const g = (x1: number, y1: number, z1: number) => grid[i + x1 + G * (j + y1 + G * (k + z1))]!;
    return (1 - r) * ((1 - q) * ((1 - p) * g(0, 0, 0) + p * g(1, 0, 0)) + q * ((1 - p) * g(0, 1, 0) + p * g(1, 1, 0))) + r * ((1 - q) * ((1 - p) * g(0, 0, 1) + p * g(1, 0, 1)) + q * ((1 - p) * g(0, 1, 1) + p * g(1, 1, 1)));
  };
  const moved = new Float64Array(5);
  const from = (x: number, y: number, z: number) => {
    moved[0] = x; moved[1] = y; moved[2] = z; moved[3] = moved[4] = 1;
    for (const g of gathers) gatherPoint(g, [moved[0]!, moved[1]!, moved[2]!], s.pc, moved);
    return moved;
  };
  const pace = (x: number, y: number, z: number) => {
    let best = 1e9;
    for (const g of gathers) { const q = Math.hypot(x - g.at[0], y - g.at[1], z - g.at[2]) * s.pc; best = Math.min(best, Math.max(q - g.reach, 0.3 * q + 0.004 * g.reach)); }
    return 0.35 * best;
  };
  const local = (p: V3) => mean((p[0] - c.centre[0]) * s.pc, (p[1] - c.centre[1]) * s.pc, (p[2] - c.centre[2]) * s.pc);
  const cloud = birthGas(c, s.pc, (p, w) => s.field(p[0], p[1], p[2], w), local, s.kept);
  const src = { q: c.q, ...frontAge(c), rMax, dustToGas: 10 ** c.logZ, spread: sourceSpread(c, s.pc) };
  const small = buildFrontMap(src, cloud.density, 24, 48, 0.05);
  const site = { seed: s.seed, key: c.key, ageMyr: c.ageMyr, meanR: small.meanR, front: (d: V3) => { const [u, v] = octEncode(d); return small.R[Math.min(23, Math.floor(u * 24)) + 24 * Math.min(23, Math.floor(v * 24))]!; } };
  const craft = crafted ? craftGas({ ...site, swept: sweptGas(small) }) : null;
  const young = crafted ? youngBodies({ ...site, massMsun: c.massMsun, qH: small.qH / 1e49, craft }) : null;
  const shells = Number(process.env.SHELLS ?? 72);
  const map = stored(cache && path.join(cache, `${s.seed}-${c.id}-${n}-${shells}.bin`), () => buildFrontMap(src, cloud.density, n, shells, 0.05));
  const craftMap = craft ? buildCraftMap(map, craft, s.tile) : null;
  const { stars, share } = clusterStars(c, s.seed, s.pc);
  return { c, map, craft, craftMap, rMax, mean, from, pace, cloud, stars, core: 1 - share, tau: TAU_PER_H * 10 ** c.logZ, young };
}
/** Front maps take a while: keep them between runs. */
const KEYS = ['R', 'K', 'w', 'absorbed', 'swept', 'wall', 'closed', 'solid'] as const;
function stored(file: string | undefined, make: () => FrontMap): FrontMap {
  if (file && fs.existsSync(file)) {
    const b = fs.readFileSync(file), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), head = new Float64Array(f.buffer.slice(0, 40)), n = head[0]!;
    const m = { n, qH: head[1]!, ionised: head[2]!, meanR: head[3]!, nII: head[4]! } as FrontMap;
    KEYS.forEach((k, i) => { m[k] = f.slice(10 + i * n * n, 10 + (i + 1) * n * n); });
    return m;
  }
  const m = make();
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.concat([Buffer.from(Float64Array.of(m.n, m.qH, m.ionised, m.meanR, m.nII).buffer), ...KEYS.map(k => Buffer.from(m[k].buffer, m[k].byteOffset, m[k].byteLength))]));
  }
  return m;
}
