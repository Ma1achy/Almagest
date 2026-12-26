/**
 * The pictures of cloud/planet-lava on the ground (views.ts there): the lake or land each one shows, solved; where its camera stood; the lights its melt makes; what was thrown and what smoked.
 */
import { type Grid, type Vol, grid, ground, nrm, volume } from '../planet-lava/trace.ts';
import { fbm, mix, n3, rnd, ridge, sat, shared, smooth } from '../planet-lava/fast.ts';
import { cool, glow, glowTable, skinT } from '../planet-lava/thermal.ts';
import { type Eruption, type Land, erupt, newLand, settle } from '../planet-lava/land.ts';
import { type AshSpec, bake as ashLand, fill, puffs, stroke } from '../planet-lava/scene-ash.ts';
import { type Jet, clots, jetLights } from './fountain.ts';
import { lakeLights } from './crust.ts';
import { type LakeMap, type LakeSpec, solveLake, spatter } from './lake.ts';
import { LEVEL, bake, gas, lakeScene } from './scene-lake.ts';
import { skinScene } from './skin.ts';
import { type Flow, type LandArgs, type Vent, flowLights, fume, landScene } from './scene-land.ts';

/** One picture's scene. `clots`: ten numbers each (fountain.ts, clots), drawn over `shutter` seconds; `bolts` the same, over their own. */
export interface LavaScene {
  gs: Grid[]; stand: { eye: number[]; at: number[] }; lights: Float32Array;
  height(x: number, y: number, fp: number): number;
  stuff(x: number, y: number, z: number, nz: number, fp: number, al: number[], out: number[]): number;
  shaft?(x: number, y: number, z: number, E: number[]): boolean;
  clots: Float32Array; shutter: number; bolts?: Float32Array; /** Walls stand round what shines. */ walled?: true;
  /** Fills the box of its smoke or ash, unlit. */ smoke?: () => Vol;
}
export interface LavaShot { name: string; fov: number; /** Degrees over the horizon, and radians from north toward east; without them it is night. */ sun?: number; sunAz?: number; make: () => LavaScene }
function vantage(gs: Grid[], a0: number, a1: number, up: number): number[] { let best = -1, at = [0, 0, 0]; for (let a = a0; a <= a1; a += 3) for (let r = 140; r < 215; r += 1.5) { const x = Math.sin(a / 57.296) * r, y = Math.cos(a / 57.296) * r, g = ground(gs, x, y); if (g < -8) continue; const z = g + up; let s = 0; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const X = (i - 4) * 20, Y = (j - 4) * 17; if (Math.hypot(X / 92, Y / 74) > 1) continue; let ok = 1; for (let k = 1; k < 60; k++) { const t = k / 60; if (z + (LEVEL + 0.5 - z) * t < ground(gs, x + (X - x) * t, y + (Y - y) * t) - (t > 0.97 ? 1 : 0)) { ok = 0; break; } } s += ok; } if (s > best) { best = s; at = [x, y, z]; } } return at; }

const SPEC: LakeSpec = { seed: 7, size: 220, n: 640, speed: 0.35, plates: 15, dt: 0.5, time: 420, shots: [420] };
interface LakeView { eye: number[]; at: number[]; smoke: number; rim?: boolean }
function lake(o: LakeView): LavaScene {
  const spec = SPEC, inner = grid(2048, 1300, shared(2048 ** 2)), outer = grid(1024, 48000, shared(1024 ** 2)); let m: LakeMap | null = null; solveLake(spec, (_, q) => { m = q; });
  bake({ spec, g: inner, outer: false }, 0, 2048); bake({ spec, g: outer, outer: true }, 0, 1024); const gs = [inner, outer], g = glowTable(), k = cool(), lights = lakeLights(m!, k, g, LEVEL + 0.3);
  const jets: Jet[] = spatter(spec).map((q, i) => ({ x: q[0]!, y: q[1]!, z: LEVEL + 0.5, height: 5 + 9 * rnd(i, 3, 3), share: q[2]!, tilt: [0.1 * (rnd(i, 1, 2) - 0.5), 0.1 * (rnd(i, 2, 2) - 0.5)] }));
  return { ...lakeScene({ spec, lake: m!, cool: k, glow: g, gs }), gs, lights, walled: true, clots: clots(jets, 9000, 2, k, g, { seed: 9 }), shutter: 1 / 30, stand: { eye: o.rim ? vantage(gs, o.eye[0]!, o.eye[1]!, o.eye[2]!) : o.eye, at: o.at },
    smoke: () => { const v = volume(-190, -190, LEVEL, 420, 420, 330, 3.0, 2, { alb: [0.93, 0.9, 0.86], sunG: 0.6 }); gas({ v, spec, t: 40, k: o.smoke }, 0, v.nz); return v; } };
}
// ---- lava land
export interface LandSpec { seed: number; n: number; size: number; slope: number; flows: number; fissure: boolean; rough: number; hold?: number; liveRough?: number }
/** Older flows from random vents, then the live eruption from a fissure across the slope. y points down the slope. */
function landMap(s: LandSpec): { land: Land; flows: Flow[] } {
  const base = (x: number, y: number) => -s.slope * y + 9 * fbm(x, y, s.seed, 420, 6, 0.5, 2) + (s.fissure ? ramparts(x, y) : 0), flows: Flow[] = [], es: Eruption[] = [], r = (k: number, a: number) => rnd(k, a, s.seed);
  for (let k = 0; k < s.flows; k++) { const rough = r(k, 5) < s.rough ? 1 : 0; es.push({ x: (r(k, 1) - 0.5) * s.size * 0.9, y: (-0.48 + 0.75 * r(k, 2) ** 1.6) * s.size, volume: (3e4 + 2.6e5 * r(k, 3) ** 2) * (s.size / 1600) ** 2, hold: 0.7 + 1.6 * r(k, 4), id: k }); flows.push({ rough, age: 1500 * Math.exp(-5.5 * k / s.flows) * (0.6 + 0.8 * r(k, 6)), hot: 0 }); }
  if (s.fissure) { es.push({ x: -150, y: -s.size * 0.27 + 14, volume: 1.5e5, hold: 1.5, id: s.flows, line: [300, 0] }, { x: -40, y: -s.size * 0.27 + 14, volume: 2.4e5, hold: s.hold ?? 1.9, id: s.flows + 1, line: [90, 0] }); flows.push({ rough: s.liveRough ?? 0.8, age: 0, hot: 9000 }, { rough: s.liveRough ?? 1, age: 0, hot: 3500 }); } else flows[s.flows - 1] = { rough: 0, age: 2, hot: 0 };
  const L = newLand(s.n, s.size, base); for (const e of es) erupt(L, e, e.id >= s.flows ? 90 : 34); settle(L); return { land: L, flows };
}
/** Spatter banks along the fissure, open on the downhill side in the middle, and one older cone. */
function ramparts(x: number, y: number): number { const Y = y + 1600 * 0.27, e = smooth(185, 150, Math.abs(x)), g = 1 - 0.95 * smooth(75, 45, Math.abs(x)) * smooth(0, 6, Y), w = 1 + 0.5 * n3(x / 16, 3, 1), d = Math.abs(Y) - 10, r = Math.hypot(x + 420, Y + 190), cone = 62 * Math.exp(-((Math.max(0, r - 26) / 62) ** 1.25)) - 22 * smooth(30, 6, r); return e * g * w * 8.5 * Math.exp(-((d / 7.5) ** 2)) + cone; }
const live: LandSpec = { seed: 3, n: 640, size: 1600, slope: 0.075, flows: 9, fissure: true, rough: 0.45 };
interface LandView { spec: LandSpec; eye: number[]; at: number[]; jets?: boolean; smoke?: number; front?: boolean; toes?: number; far?: number; pit?: { r: number; depth: number; k: number } }
function landView(o: LandView): LavaScene {
  const { land, flows } = landMap(o.spec), S = o.spec, inner = { ...grid(land.n, land.size, land.h), blend: 0.2 }, outer = grid(1024, 60000, shared(1024 ** 2)); for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) { const x = (i + 0.5) * 60000 / 1024 - 30000, y = (j + 0.5) * 60000 / 1024 - 30000, r = Math.hypot(x, y); outer.h[j * 1024 + i] = -S.slope * y * Math.exp(-r / 9000) + 9 * fbm(x, y, S.seed, 420, 2, 0.5, 60) + (o.far ?? 0) * (330 * Math.max(0, fbm(x, y, 2, 9000, 8, 0.48, 60)) * smooth(2500, 9000, r) + 1500 * Math.exp(-((Math.hypot(x - 9000, y + 21000) / 7000) ** 1.3))); }
  const gs: Grid[] = [inner, outer], g = glowTable(), k = cool(); let qmax = 0; { const f: number[] = []; for (let q = 0; q < land.flux.length; q++) if (land.id[q]! >= S.flows) f.push(land.flux[q]!); f.sort((a, b) => a - b); qmax = f[Math.floor(f.length * 0.985)] ?? 1; }
  const A: LandArgs = { land, flows, qmax, cool: k, glow: g, gs, t: 0, red: [0.115, 0.066, 0.047], ...(o.toes ? { toes: o.toes } : {}) }, jets: Jet[] = [], vents: Vent[] = []; let drops: Float32Array = new Float32Array(0); const lights: number[] = [...flowLights(A)];
  if (o.jets) { const y0 = -S.size * 0.27; for (let i = 0; i < 120; i++) { const x = -145 + 290 * (i + 2.6 * rnd(i, 1, 8)) / 122, gap = smooth(-0.35, 0.1, n3(x / 38, 2.2, 1.1)), ht = 7 + gap * (58 * Math.exp(-((x / 62) ** 2)) * (0.45 + 0.75 * rnd(i >> 2, 2, 8) ** 1.4 + 0.2 * rnd(i, 2, 9)) + 15 * rnd(i, 3, 8)), z = ground(gs, x, y0) + 1; jets.push({ x, y: y0, z, height: ht, share: 0.4 + ht / 40, tilt: [0.16 * (rnd(i, 4, 8) - 0.5), 0.10 * (rnd(i, 5, 8) - 0.35)] }); if (i % 5 === 2) vents.push({ x, y: y0, z, r: 7 + ht * 0.13, k: 0.0125 * (o.smoke ?? 1) * (0.5 + ht / 60) }); } drops = clots(jets, 330000, 3, k, g, { wind: [3, 1], spread: 3.2, floor: (x, y) => ground(gs, x, y) }); lights.push(...jetLights(drops, jets.filter((_, i) => i % 8 === 4))); }
  if (o.pit) { const [x, y] = [o.at![0]!, o.at![1]!], z = ground(gs, x, y), a = 0.6; A.pit = { x, y, r: o.pit.r, depth: o.pit.depth, dir: [Math.cos(a), Math.sin(a)] }; const e = [0, 0, 0]; glow(g, skinT(k, 7), e); const S2 = Math.PI * o.pit.r ** 2; lights.push(x, y, z + 0.4, 0, 0, 0, ...e.map(q => q * S2 * 0.9), S2); vents.push({ x, y, z: z - 1, r: o.pit.r * 0.75, k: o.pit.k }); }
  const scene: LavaScene = { ...landScene(A), gs, lights: Float32Array.from(lights), clots: drops, shutter: 1 / 50, stand: { eye: [], at: [] } };
  if (o.smoke) scene.smoke = () => {
    const v = volume(...(o.pit ? [A.pit!.x - 30, A.pit!.y - 30, ground(gs, A.pit!.x, A.pit!.y) - 9, 70, 60, 48, 0.55, 3] : [-420, -S.size * 0.27 - 260, -60, 1150, 620, 640, 4.5, 3]) as [number, number, number, number, number, number, number, number], { alb: [0.95, 0.93, 0.9], sunG: 0.6 });
    fume({ v, vents, t: 30, wind: o.pit ? [1.4, 0.3] : [5.2, -1.2], rise: o.pit ? 2.6 : 9, gs, low: o.pit ? 0 : 1.2e-4, scale: o.pit ? 0.12 : 1 }, 0, v.nz); return v; };
  let eye: number[], at: number[]; if (o.front) { const id = S.fissure ? S.flows + 1 : S.flows - 1, n = land.n, e = o.eye!, cs = land.size / n, cold = (i: number, j: number) => { const w = land.id[j * n + i]!; return S.fissure ? w < S.flows : w !== id; }; let q = n * (n >> 1), b = -1e9; for (let j = 20; j < n * 0.9; j++) for (let i = 40; i < n - 40; i++) { if (land.id[j * n + i] !== id) continue; let ok = true; for (let k = 2; k <= Math.ceil(e[1]! * 1.7 / cs) && ok; k++) if (!cold(i, j + k) || !cold(i + 2, j + k) || !cold(i - 2, j + k)) ok = false; if (!ok) continue; let v = 0; for (let k = 1; k < 7; k++) for (let m = -5; m <= 5; m++) if (land.id[(j - k) * n + i + m] === id) v += land.thick[(j - k) * n + i + m]! + 0.02 * Math.sqrt(land.flux[(j - k) * n + i + m]!); if (v > b) { b = v; q = j * n + i; } } if (o.toes) { b = -1; for (let j = 60; j < n * 0.9; j += 2) for (let i = 40; i < n - 40; i += 2) { let v = 1e9; for (let k = -8; k <= 3; k++) for (let m = -5; m <= 5; m++) { const w = (j + k) * n + i + m; v = Math.min(v, land.id[w]! < S.flows ? 0 : land.flux[w]! > 0.10 * qmax ? 0 : land.thick[w]!); } if (v > b) { b = v; q = j * n + i; } } } const cc = land.size / land.n, x = (q % land.n + 0.5) * cc - land.size / 2, y = ((q / land.n | 0) + 0.5) * cc - land.size / 2; eye = [x + e[0]!, y + e[1]!, 0]; at = [x + o.at![0]!, y + o.at![1]!, 0]; eye[2] = ground(gs, eye[0]!, eye[1]!) + e[2]!; at[2] = ground(gs, at[0]!, at[1]!) + o.at![2]!; } else { eye = [...o.eye!]; eye[2] = ground(gs, eye[0]!, eye[1]!) + o.eye![2]!; at = [...o.at!]; at[2] = ground(gs, at[0]!, at[1]!) + o.at![2]!; }
  scene.stand = { eye, at }; return scene;
}
// ---- ash column
function ash(o: { eye: number[]; at: number[]; bolts: number; dx: number }): LavaScene {
  const inner = grid(1536, 14000, shared(1536 ** 2)), outer = grid(1024, 120000, shared(1024 ** 2)); ashLand({ g: inner, seed: 6 }, 0, 1536); ashLand({ g: outer, seed: 6 }, 0, 1024); const gs = [inner, outer], vent = ground(gs, 0, 0), g = glowTable(), k = cool();
  const spec: AshSpec = { seed: 5, top: 5600, r0: 240, spread: 2300, wind: [2100, 500], vent, t: 100, puffs: 1150, ext: 0.022, grow: 0.16 };
  const jets: Jet[] = [0, 1, 2, 3, 4].map(i => ({ x: 60 * Math.cos(i * 2.5), y: 60 * Math.sin(i * 2.5), z: vent + 5, height: 330 + 260 * rnd(i, 1, 3), share: 1, tilt: [0.12 * (rnd(i, 2, 3) - 0.5), 0.12 * (rnd(i, 3, 3) - 0.5)] })), drops = clots(jets, 60000, 5, k, g, { floor: (x, y) => ground(gs, x, y) }); for (let q = 0; q < drops.length; q += 10) drops[q + 6]! *= 7;      // bombs and sheets of melt metres across, not drops
  const L = [...jetLights(drops, jets, 0.35)], bolt: number[] = [], col = [2.1e8, 2.4e8, 4.2e8], ex = 0.02; for (let b = 0; b < o.bolts; b++) { const h0 = 250 + 1900 * rnd(b, 1, 4), h1 = h0 + (rnd(b, 2, 4) - 0.35) * 1900, a0 = rnd(b, 3, 4) * 6.28, side = 1.35, r0 = (240 + 0.16 * h0) * side + 60, r1 = (240 + 0.16 * Math.max(h1, 0)) * side + 60, le = (h: number) => (Math.max(h, 0) / spec.top) ** 1.7, d = nrm([o.eye[0]!, o.eye[1]!, 0]), w = (a0 - 3.14) * 0.42, p = (r: number, h: number, s: number) => { const a = Math.atan2(d[1]!, d[0]!) + s; return [spec.wind[0]! * le(h) + r * Math.cos(a), spec.wind[1]! * le(h) + r * Math.sin(a), vent + Math.max(60, h)]; }; const S = stroke(p(r0, h0, w), p(r1, h1, w + 0.9 * (rnd(b, 5, 4) - 0.5)), 2.2, b + 3); let X = 0, Y = 0, Z = 0, A = 0; for (const s of S) { bolt.push(s[0]!, s[1]!, s[2]!, s[3]! / ex, s[4]! / ex, s[5]! / ex, s[6]!, ...col.map(q => q * 1e-4)); const l = Math.hypot(s[3]!, s[4]!, s[5]!) * s[6]! * 2; X += s[0]! * l; Y += s[1]! * l; Z += s[2]! * l; A += l; } L.push(X / A, Y / A, Z / A, 0, 0, 0, ...col.map(q => q * 1e-4 * A * 0.5), 4e4); }
  // Its ground (scene-ash.ts, make): dark flanks, grey tops, brown where something grows.
  const height = (x: number, y: number, fp: number) => ground(gs, x, y) + (fp < 14 ? 7 * fbm(x, y, 3, 34, 7, 0.55, fp) + 3 * ridge(x, y, 6, 16, 5, 0.55, fp) : 0);
  const stuff = (x: number, y: number, z: number, nz: number, fp: number, al: number[]) => { const v = 0.75 + 0.6 * sat(0.5 + fbm(x, y, z, 160, 8, 0.6, fp)), up = smooth(500, 1500, z + 260 * fbm(x, y, 5, 700, 5, 0.6, fp)), q = smooth(0.0, 0.5, fbm(x, y, 9, 900, 7, 0.6, fp) + 0.7 * nz - 0.45) * (1 - up); al[0] = mix(mix(0.082, 0.085, up), 0.068, q) * v; al[1] = mix(mix(0.070, 0.074, up), 0.064, q) * v; al[2] = mix(mix(0.058, 0.065, up), 0.038, q) * v; return 0; };
  return { gs, height, stuff, lights: Float32Array.from(L), clots: drops, shutter: 1 / 15, bolts: Float32Array.from(bolt), stand: { eye: [o.eye[0]!, o.eye[1]!, ground(gs, o.eye[0]!, o.eye[1]!) + o.eye[2]!], at: o.at },
    smoke: () => { const P = puffs(spec), v = volume(-2700, -4100, vent - 700, 10200, 8800, 7300, o.dx, 3, { alb: [0.90, 0.865, 0.82], sunG: 0.55 }); for (let q = 0; q < v.nz; q += 8) fill({ v, P, spec, gs }, q, Math.min(v.nz, q + 8)); return v; } };
}
const rim = [170, 215, 3];
export const SHOTS: Record<string, LavaShot> = {
  'lake-night': { name: 'Lava lake', fov: 54, make: () => lake({ eye: rim, rim: true, at: [4, 0, -118], smoke: 0.011 }) },
  'lake-dusk': { name: 'Lava lake', fov: 68, sun: -5.5, sunAz: 0.5, make: () => lake({ eye: rim, rim: true, at: [10, 30, -88], smoke: 0.009 }) },
  'lake-close': { name: 'Lava lake', fov: 52, sun: -3.2, sunAz: 0.4, make: () => lake({ eye: [-20, -52, LEVEL + 9], at: [5, 20, LEVEL - 2], smoke: 0.006 }) },
  'fissure-dusk': { name: 'Curtain of fire', fov: 46, sun: -4.5, sunAz: 3.5, make: () => landView({ spec: live, eye: [120, -150, 14], at: [-5, -420, 36], jets: true, smoke: 1 }) },
  'front-dusk': { name: 'Front of a lava flow', fov: 52, sun: -6.5, sunAz: 5.2, make: () => landView({ spec: { ...live, hold: 5.5, seed: 8 }, front: true, eye: [4, 11.5, 1.7], at: [-2, -6, 1.6] }) },
  'toes-dusk': { name: 'Ropy lava', fov: 58, sun: -5.5, sunAz: 5.0, make: () => landView({ spec: { ...live, hold: 1.5, seed: 8, liveRough: 0 }, front: true, eye: [0, 0, 1.7], at: [-1.0, -7, 0.0], toes: 1.7 }) },
  'skylight-dusk': { name: 'Opening over a lava tube', fov: 56, sun: -4.8, sunAz: 0.4, make: () => landView({ spec: { ...live, fissure: false, flows: 14, seed: 5, slope: 0.03 }, eye: [31, 280.5, 8.5], at: [28, 290, -2], smoke: 1, far: 1, pit: { r: 4.3, depth: 5, k: 0.06 } }) },
  // The lava under the embers of cloud/planet-effects; what flies over it is in src/makers/ground/effects.
  embers: { name: 'Embers over moving lava', fov: 62, sun: -9, sunAz: -2.618, make: () => skinScene([0, 0, 0.9], [2.4, 6, 0.35]) },
  'plain-day': { name: 'Plain of old lava', fov: 56, sun: 19, sunAz: 1.7, make: () => landView({ spec: { ...live, fissure: false, flows: 14, seed: 5, slope: 0.03 }, front: true, eye: [2, 8, 1.7], at: [-1, -5, 0.5], far: 1 }) },
  'ash-dusk': { name: 'Ash column', fov: 40, sun: 3.5, sunAz: -1.9, make: () => ash({ eye: [2500, -15500, 60], at: [900, 0, 3900], bolts: 0, dx: 28 }) },
  'ash-night': { name: 'Ash column', fov: 42, sun: -7.5, sunAz: -1.2, make: () => ash({ eye: [2500, -12500, 60], at: [700, 0, 3500], bolts: 4, dx: 28 }) },
};
