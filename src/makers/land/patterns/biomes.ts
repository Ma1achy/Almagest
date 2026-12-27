// source: Thornthwaite; biome thresholds (search)
import { sat, smooth } from './lib.ts';
export interface Env {   /** yearly mean, C */ T: number;   /** rain or snow, mm water a year */ rain: number;   /** warmest month less coldest, K */ season: number;   /** 0 drained .. 1 standing water */ wet: number;   slope: number;   /** share of soluble salts at the top 0..1 */ salt: number;   /** thickness of loose ground, m */ soil: number;   /** loose blown sand 0..1 */ sand: number;   /** soluble rock 0..1 */ lime: number;   /** heat from below, W/m2 */ heat: number;   ice: number;   /** starlight temperature, K */ star: number; life: boolean }
type Box = readonly [number, number, number, number];
export interface Biome { name: string;   T?: Box;   A?: Box; season?: Box; wet?: Box; slope?: Box; salt?: Box; soil?: Box; sand?: Box; lime?: Box; heat?: Box; ice?: Box;   pull: number;   cover: readonly [number, number, number, number];   land: string; ground: string }
const up = (a: number, b: number): Box => [a, b, 1e9, 1e9], dn = (a: number, b: number): Box => [-1e9, -1e9, a, b];
export const EARTH: Biome[] = [
  { name: 'ice sheet and glacier', ice: up(-0.1, 0.1), T: dn(1, 5), pull: 6, cover: [0, 0, 0, 0], land: '(valley glacier), dry-valley', ground: 'glacier ice, snow' },
  { name: 'polar desert', T: dn(-12, -7), A: dn(0.6, 1.4), pull: 1.2, cover: [0, 0, 0, 0.02], land: 'dry-valley, stone-circles', ground: 'stones, frost-cracked soil' },
  { name: 'tundra', T: [-16, -10, -3, 1], A: up(0.4, 0.8), pull: 1, cover: [0, 0.2, 0.45, 0.3], land: 'stone-circles, kettle-moraine, (ice-wedge polygons)', ground: 'peaty soil over frost' },
  { name: 'alpine meadow and scree', T: [-8, -4, 2, 5], season: dn(16, 24), slope: up(0.15, 0.4), pull: 1.1, cover: [0, 0.1, 0.4, 0.1], land: '(horns), scree', ground: 'broken rock, thin soil' },
  { name: 'taiga', T: [-7, -3, 2, 5], A: up(0.5, 0.8), season: up(18, 26), pull: 1, cover: [0.7, 0.1, 0.05, 0.4], land: 'kettle-moraine, (drumlins)', ground: 'needle litter, moss' },
  { name: 'peat bog', T: [-4, 0, 8, 11], A: up(0.9, 1.3), wet: up(0.5, 0.75), slope: dn(0.03, 0.08), pull: 4, cover: [0.03, 0.3, 0.2, 0.8], land: 'string-bog', ground: 'peat' },
  { name: 'cool rain forest', T: [2, 5, 11, 15], A: up(2.2, 3.2), season: dn(16, 22), pull: 1.5, cover: [0.95, 0.4, 0.05, 0.7], land: '(fjord)', ground: 'moss, humus' },
  { name: 'broad-leaved forest', T: [2, 5, 14, 18], A: [0.6, 0.85, 2.4, 3.2], pull: 1, cover: [0.85, 0.2, 0.15, 0.1], land: '(river terraces)', ground: 'brown soil' },
  { name: 'heath and moor', T: [2, 5, 10, 13], A: up(1.2, 1.8), soil: dn(0.3, 0.7), season: dn(16, 20), pull: 1.6, cover: [0.02, 0.6, 0.3, 0.3], land: 'chalk-coast, limestone-pavement', ground: 'thin sour soil' },
  { name: 'steppe', T: [-2, 1, 12, 16], A: [0.18, 0.28, 0.55, 0.8], pull: 1, cover: [0, 0.05, 0.75, 0], land: '(fans)', ground: 'black soil, dust' },
  { name: 'cold desert', T: [-6, -2, 9, 13], A: [-1, -1, 0.16, 0.26], pull: 1, cover: [0, 0.12, 0.05, 0], land: 'painted-hills, desert-pavement', ground: 'gravel, dust' },
  { name: 'dry summer scrub', T: [9, 12, 18, 21], A: [0.25, 0.4, 0.8, 1.1], season: dn(18, 24), pull: 1.2, cover: [0.15, 0.6, 0.15, 0], land: 'tafoni', ground: 'red-brown soil, limestone' },
  { name: 'warm wet forest', T: [13, 16, 21, 24], A: up(0.8, 1.1), pull: 1, cover: [0.9, 0.3, 0.1, 0.2], land: '(cone karst)', ground: 'yellow and red soil' },
  { name: 'rain forest', T: up(19, 22), A: up(1.3, 1.8), season: dn(9, 14), pull: 1.2, cover: [0.98, 0.3, 0.02, 0.1], land: 'tepui, cenote', ground: 'deep red soil' },
  { name: 'monsoon forest', T: up(18, 21), A: [0.55, 0.75, 1.4, 1.9], pull: 1, cover: [0.7, 0.3, 0.3, 0], land: 'cenote', ground: 'red soil' },
  { name: 'savanna', T: up(17, 20), A: [0.2, 0.3, 0.6, 0.85], pull: 1, cover: [0.12, 0.15, 0.8, 0], land: 'inselbergs, fairy-circles', ground: 'red soil' },
  { name: 'thorn scrub', T: up(16, 19), A: [0.07, 0.12, 0.24, 0.34], pull: 1, cover: [0.02, 0.35, 0.2, 0], land: 'toadstools, slot-canyon', ground: 'red sand, stones' },
  { name: 'hot stone desert', T: up(12, 16), A: dn(0.08, 0.15), sand: dn(0.35, 0.55), pull: 1, cover: [0, 0.02, 0.01, 0], land: 'desert-pavement, (yardangs), slot-canyon', ground: 'varnished stones' },
  { name: 'sand sea', T: up(-4, 2), A: dn(0.10, 0.2), sand: up(0.4, 0.6), pull: 2.5, cover: [0, 0.01, 0.02, 0], land: 'star-dunes, gypsum-dunes', ground: 'dune sand' },
  { name: 'salt pan', salt: up(0.45, 0.7), slope: dn(0.01, 0.03), A: dn(0.4, 0.7), pull: 6, cover: [0, 0, 0, 0], land: 'salt-flat', ground: 'salt' },
  { name: 'salt marsh and tidal flat', wet: up(0.6, 0.85), salt: up(0.15, 0.3), slope: dn(0.01, 0.03), A: up(0.3, 0.6), T: up(-3, 2), pull: 5, cover: [0, 0.05, 0.5, 0], land: 'tidal-flat', ground: 'mud' },
  { name: 'swamp forest', T: up(8, 12), wet: up(0.5, 0.75), salt: dn(0.15, 0.3), slope: dn(0.02, 0.05), A: up(0.6, 0.9), pull: 4, cover: [0.75, 0.2, 0.15, 0.2], land: '(meanders), (delta)', ground: 'peat and mud' },
  { name: 'bare limestone', lime: up(0.5, 0.75), soil: dn(0.15, 0.4), A: up(0.4, 0.7), pull: 2.5, cover: [0.02, 0.1, 0.25, 0.15], land: 'limestone-pavement, (towers)', ground: 'limestone' },
  { name: 'cliff and crag', slope: up(0.9, 1.25), pull: 5, cover: [0.02, 0.05, 0.05, 0.1], land: 'chalk-coast, column-coast, tepui', ground: 'the rock itself' },
  { name: 'hot-spring ground', heat: up(3, 12), pull: 9, cover: [0, 0, 0.05, 0], land: 'spring-ground, terraces-hot, geyser, mud-pots, fumaroles', ground: 'sinter, travertine, sulphur' },
];
/** Worlds without weather like ours. T here is the surface in kelvin, p the pressure in Pa, then what frost and rock there are. */
export interface Far { K: number; p: number; h2o: number; co2: number; so2: number; n2: number; ch4: number; soot: number; dust: number; slope: number; heat: number;   age: number }
export interface FarBiome { name: string; on: Partial<Record<keyof Far, Box>>; pull: number; land: string; ground: string }
export const FAR: FarBiome[] = [
  { name: 'dust plain', on: { K: [150, 170, 290, 320], p: [50, 200, 5000, 20000], dust: up(0.3, 0.6), slope: dn(0.3, 0.5) }, pull: 1, land: 'w-mars-chaos', ground: 'rust dust over basalt' }, { name: 'dark sand and rock', on: { K: [150, 170, 290, 320], p: [50, 200, 5000, 20000], dust: dn(0.35, 0.6) }, pull: 1, land: 'w-mars-chaos, (crescent dunes)', ground: 'basalt sand' },
  { name: 'layered polar ice', on: { K: [120, 140, 185, 200], h2o: up(0.4, 0.7), p: up(50, 200) }, pull: 3, land: 'w-mars-polar', ground: 'dusty water ice' }, { name: 'dry-ice frost', on: { K: [100, 120, 150, 158], co2: up(0.3, 0.6), p: up(50, 200) }, pull: 4, land: 'w-mars-spiders, (dry-ice pits)', ground: 'carbon dioxide ice' },
  { name: 'basalt oven, plains', on: { K: up(500, 650), p: up(1e5, 1e6), age: dn(0.6, 0.8) }, pull: 1, land: 'w-venus-domes, (corona)', ground: 'platy basalt' }, { name: 'basalt oven, old crust', on: { K: up(500, 650), p: up(1e5, 1e6), age: up(0.6, 0.8) }, pull: 1, land: 'w-venus-tessera', ground: 'folded rock' },
  { name: 'sulphur plain', on: { K: [80, 95, 160, 400], so2: up(0.2, 0.5), p: dn(10, 100) }, pull: 1.5, land: 'w-io-sulphur', ground: 'sulphur, sulphur dioxide frost' }, { name: 'lava pit', on: { K: up(60, 80), heat: up(20, 200), p: dn(1e3, 1e4) }, pull: 8, land: 'w-io-sulphur', ground: 'basalt, glowing cracks' },
  { name: 'ridged ice shell', on: { K: [70, 85, 130, 150], h2o: up(0.5, 0.8), p: dn(1, 10), age: dn(0.3, 0.5) }, pull: 1, land: 'w-europa-ridges, (chaos ice)', ground: 'water ice, brown salts' }, { name: 'warm stripes', on: { K: [50, 60, 130, 200], h2o: up(0.6, 0.8), heat: up(0.05, 0.3), p: dn(1, 10) }, pull: 5, land: 'w-enceladus-stripes', ground: 'fresh frost, clear ice' },
  { name: 'old cratered ice', on: { K: [40, 60, 150, 170], h2o: up(0.4, 0.7), p: dn(10, 100), age: up(0.4, 0.7) }, pull: 1, land: '(grooved ice), craters', ground: 'dirty ice' }, { name: 'methane river land', on: { K: [80, 88, 100, 112], p: up(3e4, 8e4), soot: up(0.1, 0.3) }, pull: 2, land: 'w-titan-valleys, w-titan-ground, (drowned valleys)', ground: 'ice cobbles, soot sand' },
  { name: 'nitrogen plain', on: { K: [25, 30, 42, 50], n2: up(0.5, 0.8), slope: dn(0.2, 0.4) }, pull: 2, land: 'w-pluto-cells', ground: 'nitrogen ice' }, { name: 'melon-skin ground', on: { K: [25, 30, 42, 50], n2: [0.1, 0.25, 0.6, 0.8], age: dn(0.3, 0.5) }, pull: 1.5, land: 'w-triton-cantaloupe', ground: 'mixed ices' }, { name: 'methane blades', on: { K: [25, 30, 42, 50], ch4: up(0.4, 0.7) }, pull: 3, land: 'w-pluto-blades', ground: 'methane ice' },
];
const inBox = (b: Box | undefined, v: number): number => (b ? Math.min(b[1] <= -1e8 ? 1 : smooth(b[0], b[1], v), b[2] >= 1e8 ? 1 : 1 - smooth(b[2], b[3], v)) : 1);
/** Water the air could take up in a year, mm, from the twelve monthly temperatures (Thornthwaite 1948, PRIOR; day length left out). The UNEP classes were drawn with this family of formula, so the two belong together. */
export const takeUp = (T: number, season = 0): number => { const m = (k: number) => Math.max(0, T + 0.5 * season * Math.cos(k * Math.PI / 6)); let I = 0; for (let k = 0; k < 12; k++) I += (m(k) / 5) ** 1.514; if (I < 0.5) return 80; const a = 6.75e-7 * I ** 3 - 7.71e-5 * I * I + 1.792e-2 * I + 0.49239; let s = 0; for (let k = 0; k < 12; k++) { const t = m(k); s += t > 26.5 ? -415.85 + 32.24 * t - 0.43 * t * t : 16 * (10 * t / I) ** a; } return Math.max(80, s); };
export function biomeAt(e: Env, sharp = 2, out = new Float64Array(EARTH.length)): Float64Array {
  const A = e.rain / takeUp(e.T, e.season); let sum = 0; for (let i = 0; i < EARTH.length; i++) { const b = EARTH[i]!; const w = inBox(b.T, e.T) * inBox(b.A, A) * inBox(b.season, e.season) * inBox(b.wet, e.wet) * inBox(b.slope, e.slope) * inBox(b.salt, e.salt) * inBox(b.soil, e.soil) * inBox(b.sand, e.sand) * inBox(b.lime, e.lime) * inBox(b.heat, e.heat) * inBox(b.ice, e.ice); out[i] = w > 0 ? (w * b.pull) ** sharp : 0; sum += out[i]!; }
  if (sum <= 1e-12) { let best = 1e9, k = 0; for (let i = 0; i < EARTH.length; i++) { const b = EARTH[i]!; if (b.pull > 1.7) continue; const d = off(b.T, e.T, 10) + off(b.A, Math.log2(A + 0.02), 1.5, true); if (d < best) { best = d; k = i; } } out[k] = sum = 1; } for (let i = 0; i < out.length; i++) out[i]! /= sum; return out;
}
const off = (b: Box | undefined, v: number, s: number, log = false): number => { if (!b) return 0.3; const f = (x: number) => (log ? Math.log2(Math.max(x, 0) + 0.02) : x), lo = b[1] <= -1e8 ? -1e9 : f(b[1]), hi = b[2] >= 1e8 ? 1e9 : f(b[2]); return Math.max(0, lo - v, v - hi) / s; };
export function farAt(e: Far, sharp = 2): Float64Array { const o = new Float64Array(FAR.length); let s = 0; FAR.forEach((b, i) => { let w = b.pull; for (const k in b.on) w *= inBox(b.on[k as keyof Far], e[k as keyof Far]); o[i] = w ** sharp; s += o[i]!; }); if (s > 0) for (let i = 0; i < o.length; i++) o[i]! /= s; return o; }
// source: Kiang et al. 2007 (ESTIMATE)
export const leafFor = (star: number): [number, number, number] => { const c = sat((5200 - star) / 2200), h = sat((star - 6300) / 2000); return [1 - 0.45 * c + 0.9 * h, 1 - 0.72 * c + 0.25 * h, 1 - 0.55 * c - 0.2 * h]; };
