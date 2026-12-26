/**
 * Gas, steam, ash and spray over the places of the old picture makers: the boxes of thrown matter that landforms-fire/views.ts filled for its pictures, by the same makers
 * (gas.ts, erupt.ts, makers/land/planet-lava/scene-ash.ts), and the spray of the falls (landforms-water). Each is a grid of loss a metre and of the light that reaches each place, lit for
 * the sun of its picture. The march of the air reads it (engine/body/shaders/mist.wgsl, mist_store).
 */
import { type AshSpec, fill, puffs } from './planet-lava/scene-ash.ts';
import { ground, lightSlab, type Vol, volume } from './planet-lava/trace.ts';
import { shared } from './planet-lava/fast.ts';
import { current, descend } from './landforms-fire/erupt.ts';
import { churn, jets } from './landforms-fire/gas.ts';
import { firePlace, isFire } from './landforms-fire/place.ts';
import { lampOf } from './lava-places/heat.ts';
import { isLavaPlace, lavaPlace } from './lava-places/place.ts';
import { faultGas, type Fault } from './faults/index.ts';
import { faultPlace, faultSmokes, melt } from './faults/place.ts';
import { smoking } from './lava-places/throwing.ts';
import { SHOTS } from './landforms-fire/shots.ts';
import { n3 } from './land-kinds/lib.ts';
import { isLandKind, landKind } from './land-kinds/place.ts';
import { isWater, waterPlace } from './landforms-water/place.ts';

/** Places that have one, told without making them. The chimneys on the sea floor stand in dark water, which no air's march has. */
export const hasCloud = (site: string): boolean => isFire(site) ? !!(SHOTS[site.slice(5)]!.gas || SHOTS[site.slice(5)]!.ash) && site !== 'fire-smoker-ground' : site === 'water-falls' || STEAMING.has(site) || smoking(site) || faultSmokes(site);
/** Lands with steam or cloud (land-kinds/lands). */
const STEAMING = new Set(['spring-ground', 'spring-air', 'spring-pool', 'spring-mats', 'geyser', 'mud-pots', 'fumaroles', 'tepui', 'w-enceladus-stripes'].map(x => `kind-${x}`));
/** Words before the grid (mist.wgsl, mist_store). */
export const CLOUD_HEAD = 16;
/** Steps of heat from 600 to 24000 K for which the page writes the bands' light behind a grid that melt lights (engine/body/cloud.ts); a grid keeps room for them. */
export const GLOW_STEPS = 64;
/** `words`: the head, loss as a share of the thickest in bytes of its square root, then for each coarser node what is left of the sun (16 bits) and of the open sky (16 bits);
 *  where melt or lightning lights it, for each node how much light and how hot (16 bits each, makers/land/lava-places/heat.ts), and room for GLOW_STEPS colours, whose place `glow` says.
 *  `at`: the box's middle on the place's plane and its height, m; `half`: half its sides. `from`, `R`: where the plane touches its world, and the radius of that. */
export interface CloudMade { words: Uint32Array<ArrayBuffer>; at: [number, number, number]; half: [number, number, number]; most: number; from: [number, number]; R: number; glow?: number }
export interface CloudAsk { site: string; /** The way to the sun on the plane's axes. */ sun: readonly [number, number, number] }

const lit = (v: Vol, gs?: Parameters<typeof ground>[0]): void => lightSlab({ v, L: new Float32Array(0), ...(gs ? { gs } : {}) }, 0, Math.ceil(v.nz / v.ls) + 1);
export function makeCloud({ site, sun }: CloudAsk): CloudMade {
  const light = { sun: [1, 1, 1], sunDir: [...sun] };
  if (isFire(site)) {
    const o = SHOTS[site.slice(5)]!, q = firePlace(site), { p, gs } = q.scene; let v: Vol;
    if (o.ash) {
      const vent = ground(gs, 0, 0), spec: AshSpec = { ...o.ash.spec, vent }, P = [...puffs(spec), ...o.ash.runs.flatMap(([a, run, loft], i) => current(p, descend(p, 420 * Math.sin(a / 57.3), 420 * Math.cos(a / 57.3), run + 200, 170), run, loft, 5 + i, Math.round(run / 11), 0.02))], [x0, y0, z0, sx, sy, sz] = o.ash.box;
      v = volume(x0, y0, z0, sx, sy, sz, o.ash.dx, 3, { alb: [0.90, 0.865, 0.82], sunG: 0.55, ...light }); for (let k = 0; k < v.nz; k += 6) fill({ v, P, spec, gs }, k, Math.min(v.nz, k + 6));
    } else {
      const G = typeof o.gas === 'function' ? o.gas() : o.gas!, [x0, y0, z0, sx, sy, sz] = G.box, zb = ground(gs, G.throws[0]!.x, G.throws[0]!.y);
      v = volume(x0, y0, zb + z0, sx, sy, sz, G.dx, 2, { alb: G.alb ?? [0.99, 0.99, 0.99], sunG: G.sunG ?? 0.6, ...light });
      jets(v, G.throws.map(t => ({ ...t, z: t.z + ground(gs, t.x, t.y) })), G.g, { ...G.o, ...(o.black ? {} : { ground: (x: number, y: number) => ground(gs, x, y) }) });
      const src = shared(v.rho.length); src.set(v.rho); churn({ v, src, curl: G.curl, l: G.l, t: 0 }, 0, v.nz); src.set(v.rho); churn({ v, src, curl: 0, l: 1, t: 0 }, 0, v.nz);
    }
    lit(v, gs); return pack(v, q.lift, [0, 0], q.R);
  }
  if (faultSmokes(site)) {
    // It has its light already, on the same cells (makers/land/faults/core/src/gas.rs, along): what is left of sun and sky, and the melt's from the foot.
    const g = faultGas(site.slice(6) as Fault), v = volume(g.lo[0], g.lo[1], g.lo[2], g.size[0] - 1e-6, g.size[1] - 1e-6, g.size[2] - 1e-6, g.size[0] / g.n[0], 2, { alb: g.white, sunG: 0.6 }), read = (a: Float32Array, x: number, y: number, z: number) => { const at = [x, y, z].map((q, k) => Math.min(Math.max(Math.floor((q - g.lo[k]!) / g.size[k]! * g.n[k]!), 0), g.n[k]! - 1)); return a[(at[2]! * g.n[1] + at[1]!) * g.n[0] + at[0]!]!; };
    for (let k = 0, o = 0; k < v.nz; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) v.rho[o++] = read(g.loss, v.x0 + (i + 0.5) * v.dx, v.y0 + (j + 0.5) * v.dx, v.z0 + (k + 0.5) * v.dz);
    const s = v.ls * v.dx, lx = Math.ceil(v.nx / v.ls) + 1, ly = Math.ceil(v.ny / v.ls) + 1, lz = Math.ceil(v.nz / v.ls) + 1; for (let k = 0, o = 0; k < lz; k++) for (let j = 0; j < ly; j++) for (let i = 0; i < lx; i++, o += 5) { const p = [v.x0 + i * s, v.y0 + j * s, v.z0 + k * s] as const; v.lit[o + 3] = read(g.sun, ...p); v.lit[o + 4] = read(g.sky, ...p); }
    return pack(v, 0, [0, 0], faultPlace(site).R, g.fire[0] > 0 ? (_, z) => { const k = Math.exp(-7 * z) * 0.08; return melt(g.fire[0] * k, g.fire[2] * k, 1); } : undefined);
  }
  if (isLavaPlace(site)) {
    const q = lavaPlace(site), v = q.scene.smoke!(); v.sunDir = [...sun]; if (sun[2] > 0) v.sun = [1, 1, 1];
    lightSlab({ v, L: q.scene.lights, ...(site.startsWith('lava-ash') ? { gs: q.scene.gs } : {}) }, 0, Math.ceil(v.nz / v.ls) + 1); return pack(v, 0, [0, 0], q.R, lit => lampOf(lit, 1));
  }
  if (isLandKind(site)) {
    // render.ts, fogSlab and vapour: asked once for each cell, thinning out at the box's sides; the finest rolls, which it added along the ray, are as wide as a cell and lie in the grid here.
    const q = landKind(site), s = q.land.steam!, n = s.n ?? 128, w = 2 * s.half / n, l = (s.fine ?? 0.02) * s.half, v = volume(s.x - s.half, s.y - s.half, s.z0, 2 * s.half, 2 * s.half, s.top - s.z0, w, 2, { alb: [1, 1, 1], sunG: 0.75, ...light });
    for (let k = 0; k < v.nz; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) {
      const x = v.x0 + (i + 0.5) * w, y = v.y0 + (j + 0.5) * w, z = v.z0 + (k + 0.5) * w, e = Math.min(1, Math.max(0, Math.min(i, j, n - 1 - i, n - 1 - j) / (0.1 * n))), d = s.dens(x, y, z, w) * e * e * (3 - 2 * e);
      if (d > 0) v.rho[(k * v.ny + j) * v.nx + i] = d * Math.max(0, 1 + 0.55 * n3(x / l, y / l, z / l, 61) + 0.35 * n3(x / l * 2.3, y / l * 2.3, z / l * 2.3, 62));
    }
    lit(v); return pack(v, q.lift, [0, 0], q.R);
  }
  if (!isWater(site)) throw new Error(`No cloud is known at ${site}`);
  // Spray: normal curves about a few middles (makers/land/landforms-water/view.ts, spray), on a grid two thirds of the finest one's width across a cell.
  const q = waterPlace(site), M = q.region.mist!, least = Math.min(...M.map(m => m[3])), low = [0, 1, 2].map(i => Math.min(...M.map(m => m[i as 0]! - 3 * m[3]))), high = [0, 1, 2].map(i => Math.max(...M.map(m => m[i as 0]! + 3 * m[3]))), v = volume(low[0]!, low[1]!, low[2]!, high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!, Math.max(least / 3, Math.max(...high.map((h, i) => h - low[i]!)) / 200), 2, { alb: [0.98, 0.98, 0.98], sunG: 0.55, ...light });
  for (let k = 0; k < v.nz; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) { const x = v.x0 + (i + 0.5) * v.dx, y = v.y0 + (j + 0.5) * v.dx, z = v.z0 + (k + 0.5) * v.dz; let s = 0; for (const [a, b, c, R, d] of M) { const e = ((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (R * R); if (e < 9) s += d * Math.exp(-e / 2); } v.rho[(k * v.ny + j) * v.nx + i] = s; }
  lit(v); return pack(v, q.lift, q.hangs?.from ? [...q.hangs.from] : [q.region.n * q.region.dx / 2, q.region.n * q.region.dx / 2], q.region.R);
}
/** A filled and lit box of gas as the shader reads it. */
export function pack(v: Vol, lift: number, from: [number, number], R: number, lamps?: (lit: Float32Array, /** From its foot to its top. */ z: number) => { heat: number; much: number }): CloudMade {
  let most = 0; for (const r of v.rho) if (r > most) most = r;
  const n = v.nx * v.ny * v.nz, cells = Math.ceil(n / 4), s = v.ls, lx = Math.ceil(v.nx / s) + 1, ly = Math.ceil(v.ny / s) + 1, lz = Math.ceil(v.nz / s) + 1, nodes = lx * ly * lz, at = CLOUD_HEAD + cells + nodes, words = new Uint32Array(at + (lamps ? nodes + 3 * GLOW_STEPS : 0)), f = new Float32Array(words.buffer), half: [number, number, number] = [v.nx * v.dx / 2, v.ny * v.dx / 2, v.nz * v.dz / 2];
  words.set([v.nx, v.ny, v.nz, s, lx, ly, lz, CLOUD_HEAD + cells]); f.set([...v.alb, v.sunG, v.dx, 1 / (2 * R), most, 0], 8);
  const bytes = new Uint8Array(words.buffer, 4 * CLOUD_HEAD, 4 * cells); if (most > 0) for (let i = 0; i < n; i++) bytes[i] = Math.round(255 * Math.sqrt(v.rho[i]! / most));
  const q = (x: number) => Math.round(65535 * Math.min(Math.max(x, 0), 1)); for (let i = 0; i < nodes; i++) words[CLOUD_HEAD + cells + i] = (q(v.lit[5 * i + 3]!) | q(v.lit[5 * i + 4]!) << 16) >>> 0;
  if (lamps) { words[15] = at; for (let i = 0; i < nodes; i++) { const l = lamps(v.lit.subarray(5 * i, 5 * i + 3), Math.floor(i / (lx * ly)) * s / v.nz); words[at + i] = (q(l.much) | q(l.heat) << 16) >>> 0; } }
  return { ...(lamps ? { glow: at + nodes } : {}), words, at: [v.x0 + half[0], v.y0 + half[1], v.z0 + half[2] + lift], half, most, from, R };
}
