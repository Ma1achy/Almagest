/**
 * The weather, from the slow map (globe.ts): a picture of the globe for the shaders, and columns of cloud for the pages of the cloud passes
 * (planet/data.ts). A column is three layers: heaped cloud near the ground, layered or towering cloud, and ice. Cover, not shape, comes from
 * the climate; the shape of fields comes from noise carried round by whirls, and lumps nearer than a page's texel from the cloud march.
 */
import { readPage, type PageData } from '../../planet/data';
import { add, clamp, cross, dot, hash4, mix, noise, sat, scale, smooth, unit } from '../land/noise';
import type { V3 } from '../light';
import { A, N, broad, eastOf, large, lapse, meanWind, readAt, cellEdge, type Globe } from './globe';
import { wet, type Planet } from './record';
import { fogAt, type Fog, type SunWay } from './fog';
import { LandUnder } from './under';
import { valleyFog } from '../../../land-makers/one-world/valley-fog';
void N; void meanWind;

export const MAP = [512, 256] as const;
/** Two layers, 8 bits: heaped, layered and high cloud, sea ice; warmth over 400 K, rain over 8 m, wind over 40 m/s, full. Longitude by sine of latitude. */
export function weatherMap(p: Planet, g: Globe): Uint8Array<ArrayBuffer> {
  const [W, H] = MAP, out = new Uint8Array(W * H * 8), c = (x: number) => Math.round(255 * sat(x));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = 2 * (y + 0.5) / H - 1, a = 2 * Math.PI * ((x + 0.5) / W - 0.5), r = Math.sqrt(1 - z * z), d: V3 = [r * Math.cos(a), r * Math.sin(a), z], o = 4 * (y * W + x), T = readAt(g.warmth, A, d);
    // Strong winds are some 1.6 of the mean's size and the storms' own.
    const wind = 1.25 * Math.hypot(readAt(g.east, A, d), readAt(g.north, A, d)) + 2;
    const ice = wet(p) ? smooth(271.5, 266, T + 1.5 * noise(d[0] * 14, d[1] * 14, d[2] * 14, p.seed + 830) + noise(d[0] * 45, d[1] * 45, d[2] * 45, p.seed + 831)) : 0;
    out.set([c(readAt(g.heaps, A, d)), c(readAt(g.decks, A, d)), c(readAt(g.high, A, d)), c(ice)], o);
    out.set([c(T / 400), c(readAt(g.rain, A, d) / 8), c(wind / 40), 255], o + 4 * W * H);
  }
  return out;
}

/** Whirls of the storm belts and of warm seas: where, which way round, how wide, how strong. */
export interface Whirl { at: V3; e: V3; n: V3; wide: number; turn: number; eye: boolean }
export function whirls(p: Planet, g: Globe, hours: number): Whirl[] {
  const out: Whirl[] = [], edge = cellEdge(p), spun = clamp(86164 / p.day, 0, 3);
  if (!wet(p) || spun < 0.08) return out;
  const COUNT = 26;
  for (let k = 0; k < COUNT; k++) {
    const u = (i: number) => hash4(k, i, 7, p.seed) / 2 ** 32, warm = k % 5 === 4, side = k % 2 ? 1 : -1, lat = side * (warm ? 0.3 + 0.35 * u(0) : 1.25 + 0.85 * u(0)) * edge;
    // They drift with the wind of their belt, a turn of the globe in two to four weeks.
    const lon = 2 * Math.PI * (u(1) + (warm ? -1 : 1) * hours / 24 / (14 + 14 * u(2)));
    if (Math.abs(lat) > 1.45) continue;
    const at: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    if (warm && (readAt(g.warmth, A, at) < 299 || u(4) < 0.35)) continue;
    const e = eastOf(at);
    out.push({ at, e, n: cross(at, e), wide: (warm ? 0.05 : 0.13 + 0.12 * u(3)) / Math.max(spun, 0.5) ** 0.5, turn: -side * (warm ? 5 : 2.4 + 1.6 * u(5)), eye: warm });
  }
  return out;
}

/** Eddies that draw cloud out, wide to small: turns on the globe, how far they carry (radii of the planet), their noise. */
const FLOW = [[2.1, 0.055, 40], [5.3, 0.02, 43]] as const;
/** heaped base, top (km), depth (1/km); layered base, top, depth; ice base, top, depth; how heaped the second and the first are; rain. As planet-clouds/export writes them. */
export function column(p: Planet, g: Globe, W: readonly Whirl[], d: V3, texelKm: number, radiusKm: number, hours: number, o: Float32Array, at: number): void {
  const s = p.seed + 900, c0 = readAt(g.heaps, A, d), k0 = readAt(g.decks, A, d), h0 = readAt(g.high, A, d), rain = readAt(g.rain, A, d), T = readAt(g.warmth, A, d);
  // The place that the air here came from: turned round every whirl near by, and slid with the hours.
  let q = d, deep = 0, clear = 0, band = 0;
  for (const w of W) {
    const x = dot(d, w.e), y = dot(d, w.n), r = Math.hypot(x, y) / w.wide;
    if (r > 3.2 || dot(d, w.at) < 0) continue;
    const a = w.turn * Math.exp(-r * r * 0.7) / (0.35 + r), ca = Math.cos(a), sa = Math.sin(a), back: V3 = unit(add(scale(w.at, dot(d, w.at)), add(scale(w.e, ca * x - sa * y), scale(w.n, sa * x + ca * y))));
    // Whirls that overlap add their turning, and at its rim each fades to none: no cut in the cloud.
    const fade = smooth(3.2, 2.4, r); q = unit(add(q, scale(add(back, scale(d, -1)), fade)));
    // Arms: a comma of cloud that winds out from the middle.
    const phi = Math.atan2(y, x) * Math.sign(-w.turn), arm = Math.cos(phi - 2.2 * Math.log(r + 0.12) - 1.2), core = Math.exp(-((r / (w.eye ? 0.7 : 0.55)) ** 2));
    deep = Math.max(deep, w.eye ? smooth(0.05, 0.12, r) * (core + 0.7 * smooth(0.1, 0.8, arm) * Math.exp(-((r / 1.3) ** 2))) : core * 0.8 + smooth(0.05, 0.75, arm) * Math.exp(-(((r - 0.8) / 0.75) ** 2)));
    clear = Math.max(clear, w.eye ? 0 : 0.8 * smooth(0, -0.7, arm) * Math.exp(-(((r - 0.7) / 0.5) ** 2)));
    band = Math.max(band, Math.exp(-r));
  }
  // The air has drawn its cloud out: every place looks back along the flow that brought it, wide eddies first, then smaller ones on what those left. Fields that
  // were spots become streaks and hooks. Towards the equator the wind blows along the circles of latitude, and so do the streaks.
  for (const [f, far, k] of FLOW) { const a = 0.00012 * hours * f, x = q[0] * f + a, y = q[1] * f - 0.6 * a, z = q[2] * f; q = unit(add(q, scale(cross(q, [noise(x, y, z, s + k), noise(x, y, z, s + k + 1), noise(x, y, z, s + k + 2)]), far))); }
  const flat = 1 + 1.3 * smooth(0.62, 0.2, Math.abs(d[2])); q = [q[0], q[1], q[2] * flat];
  const drift = 0.00012 * hours, n = (f: number, k: number) => noise(q[0] * f + drift * f, q[1] * f - drift * f * 0.6, q[2] * f, s + k), fine = (km: number, k: number) => { const f = radiusKm / km, a = sat(km / texelKm / 2 - 0.6); return a > 0 ? a * noise(d[0] * f, d[1] * f, d[2] * f, s + k) : 0; };
  const wide = 0.5 * n(2.3, 15) + 0.55 * n(5.5, 0) + 0.45 * n(12, 1) + 0.36 * n(27, 2) + 0.3 * n(61, 3), small = 0.36 * fine(52, 4) + 0.33 * fine(23, 5) + 0.3 * fine(10, 6) + 0.26 * fine(4.4, 7) + 0.2 * fine(1.9, 8), all = wide + small;
  // Cover to a threshold of a field of about unit spread; the share above it is the cover.
  const over = (cover: number, x: number, soft: number) => smooth(-soft, soft, x + 2.05 * Math.log(Math.max(cover, 1e-3) / Math.max(1 - cover, 1e-3)) / 3.3 - 0);
  // Heaps stand together in clusters, along lines and rings, with wide clear air between; what a texel cannot part is thinner, as the mean is.
  const parted = sat(5 / texelKm), cells = 0.45 * n(3.1, 16) + 0.5 * n(9, 9) + 0.45 * n(21, 10) + 0.5 * fine(38, 11) + 0.55 * fine(15, 12) + 0.5 * fine(6, 13) + 0.42 * fine(2.6, 14), base = Math.max(0.35 + 0.012 * Math.max(T - 283, 0) * 3, 0.3), dry = 1 - clear;
  const lowK = c0 * dry, low = over(lowK, cells + 0.3 * wide, 1.15 - 0.8 * parted), tall = 0.5 + 1.9 * sat(0.5 + 0.35 * cells) * (0.55 + 0.45 * smooth(280, 300, T));
  // Layers of the belts and the storms' arms; towers where it rains in the warm.
  const storm = sat(deep), layer = Math.max(over(k0 * dry * (1 - 0.35 * band), all, 0.75) ** 1.4, storm * smooth(-1.1, 0.5, all + 1.5 * storm - 0.5)), towers = smooth(292, 299, T) * smooth(1.2, 3.2, rain) * smooth(0.75, 1.7, 0.75 * wide + 0.6 * cells);
  const second = Math.max(layer, towers), high = over(sat(h0 * dry + 0.35 * storm), 0.8 * wide + 0.6 * n(18, 20) + 0.35 * small, 0.9), H = p.gases.h2 ? 3 : clamp(8.4 * 9.81 / p.gravity / 8.4, 0.5, 2);
  // A cloud is lower at its rim than in its middle. Seen from so far that its lumps are gone, one height to the very edge would stand there as a box.
  // None below a fiftieth, and from there on from nothing.
  const grown = (share: number) => Math.max(share - 0.02, 0) / 0.98, rise = (share: number) => 0.25 + 0.75 * Math.sqrt(share);
  o[at] = base * H; o[at + 1] = (base + tall * rise(low)) * H; o[at + 2] = (2.2 + 20 * parted) * grown(low) ** (1.5 - 0.5 * parted);
  // Where a layer gives way to towers, one passes into the other: a switch would cut the cloud there.
  const up = smooth(-0.08, 0.08, towers - layer);
  o[at + 3] = mix(1.5 + 0.8 * sat(0.5 + 0.4 * n(9, 21)), 0.9, up) * H; o[at + 4] = o[at + 3]! + mix(0.7 + 3.6 * storm + 0.7 * sat(all * 0.5 + 0.5), 5 + 6 * towers, up) * rise(second) * H; o[at + 5] = mix(11, 9, up) * grown(second) ** 1.3;
  o[at + 6] = 8.2 * H; o[at + 7] = (9.2 + 1.4 * high) * H; o[at + 8] = 0.42 * grown(high) ** 1.6;
  o[at + 9] = mix(0.25 * sat(cells), 0.9, up); o[at + 10] = sat(0.9 - 0.5 * k0); o[at + 11] = rain * second;
}
void lapse; void broad; void large;

/** Pages of columns, finest first. The last sees half the globe; the first has texels as fine as the height of the eye asks for. */
export const CLOUD_PAGES = 4;
/** Texel of the finest page, km, for an eye this high: in steps of two, so that it changes seldom. */
export const finestKm = (altKm: number, radiusKm: number, side: number) => Math.min(0.3 * 2 ** Math.max(0, Math.floor(Math.log2(Math.max(altKm, 1e-3) * 6e-4 / 0.3) + 0.5)), radiusKm / side);
/** Where the pages lie: the middle of the finest three as an angle from the point under the eye, along the way it looks, and the finest texel, km. An eye near the
 *  ground may turn quickly and has its pages about itself; from high up they lie where the middle of the picture meets the ground, or short of the horizon, and
 *  the finest is as wide as the picture is there. `climb`: sine of the look over the level. */
export function aimed(altKm: number, climb: number, halfFov: number, radiusKm: number, side: number): { turn: number; finest: number } {
  const r = radiusKm + altKm, near = finestKm(altKm, radiusKm, side), w = smooth(15, 60, altKm); if (w <= 0) return { turn: 0, finest: near };
  const edge = Math.acos(radiusKm / r), c = -r * climb, q = c * c - (r - radiusKm) * (r + radiusKm);
  const hit = climb < 0 && q > 0 ? Math.asin(clamp((c - Math.sqrt(q)) * Math.sqrt(1 - climb * climb) / radiusKm, 0, 1)) : edge, turn = Math.min(hit, 0.85 * edge);
  // Distance to that place, and half the picture's width there.
  const far = Math.sqrt(Math.max(r * r + radiusKm * radiusKm - 2 * r * radiusKm * Math.cos(turn), 0)), wide = 1.2 * far * Math.tan(halfFov);
  return { turn: w * turn, finest: Math.min(Math.max(near, 0.3 * 2 ** Math.ceil(Math.log2(Math.max(w * 2 * wide / side / 0.3, 1)) - 0.25)), radiusKm / side) };
}
/** `cells`: which pages of which states of the weather, a whole number of steps (WEATHER_STEP_H); at: the middle of each page on the ground's axes. */
/** `way`: the sun's course by the clock; without it no fog is laid, which hangs on night and day. */
export interface CloudJob { cells: { step: number; page: number }[]; at: V3[]; side: number; finest: number; way?: SunWay }
/** Pages of coarser texels have no fog: its hollows are smaller than they are. */
export const FOG_TEXEL_KM = 2;
let land: { of: Globe; under: LandUnder } | null = null;
/** The land under the clouds of the planet at hand, kept from page to page. */
export const underOf = (p: Planet, radiusM: number, g: Globe) => (land?.of === g ? land : land = { of: g, under: new LandUnder({ planet: p, radiusM, globe: g }) }).under;
export const WEATHER_STEP_H = 0.5;
/** How many steps apart the two states lie that a running clock mixes: half an hour, an hour, three, twelve, a day, four days. */
export const STRIDES = [1, 2, 6, 24, 48, 192] as const;
/** Seconds the worker may take for the four pages of a state, on a slow machine. */
const STATE_S = 2.5;
/** By the clock's speed alone, hours a second: so far apart that the next state is made before it is needed. At rest and at the usual speeds the half hours. */
export const strideFor = (speed: number) => STRIDES.find(n => n * WEATHER_STEP_H >= Math.abs(speed) * STATE_S) ?? STRIDES.at(-1)!;
export const widthKm = (i: number, radiusKm: number, side: number, finest: number) => { const last = 2 * radiusKm / side; return i === CLOUD_PAGES - 1 ? last : finest * (last / finest) ** (i / (CLOUD_PAGES - 1)); };
/** Fog takes the place of the heaps' layer, by the depth each has: a column holds three layers, and heaps seldom stand over fog. */
export function layFog(f: Fog, o: Float32Array, at: number): void {
  if (f.thick <= 0) return;
  const heap = o[at + 2]!, w = f.thick ** 2 / (f.thick ** 2 + heap ** 2);
  o[at] = mix(o[at]!, f.base, w); o[at + 1] = mix(o[at + 1]!, f.top, w); o[at + 2] = mix(heap, f.thick, w); o[at + 10] = mix(o[at + 10]!, 0, w);
}
/** Without skip maps: they hang on all pages of a moment (skipMaps in planet/data.ts). */
export function cloudPages(p: Planet, g: Globe, radiusM: number, job: CloudJob): PageData[] {
  const R = radiusM / 1e3, n = job.side, LAND = 2, storms = new Map<number, Whirl[]>();
  return job.cells.map(({ step, page: i }) => {
    const hours = step * WEATHER_STEP_H, W = storms.get(step) ?? whirls(p, g, hours), c = job.at[i]!; storms.set(step, W);
    const texel = widthKm(i, R, n, job.finest), e = eastOf(c), m = cross(c, e), file = new ArrayBuffer(96 + n * n * 48 + LAND * LAND * 32), h = new Float64Array(file, 0, 12), a = new Float32Array(file, 96, n * n * 12);
    const under = job.way && wet(p) && texel <= FOG_TEXEL_KM ? underOf(p, radiusM, g) : null;
    h.set([...c, ...e, ...m, texel, n, LAND]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = ((x + 0.5) / n - 0.5) * texel * n / R, v = ((y + 0.5) / n - 0.5) * texel * n / R, w = 1 - u * u - v * v;
      if (w <= 1e-4) continue;
      const d = add(add(scale(e, u), scale(m, v)), scale(c, Math.sqrt(w))), o = (y * n + x) * 12; column(p, g, W, d, texel, R, hours, a, o);
      if (p.pool && texel <= FOG_TEXEL_KM) layFog(valleyFog(d, radiusM), a, o);
      else if (job.way && under) layFog(fogAt(g, under, job.way, hours, d, texel), a, o);
    }
    return readPage(file);
  });
}
