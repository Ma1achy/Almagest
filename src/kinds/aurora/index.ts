/**
 * Aurora, for any ball with air: where electrons fall and what light the air makes of them, by the maker of cloud/planet-aurora in Rust (core/), whole. Here: what may be asked for, the work for the
 * crew, and how its light goes into a picture's bands. How a ray gathers it: engine/body/shaders/aurora.wgsl. Build of the maker: zsh tools/aurora/build-core.sh.
 */
import type { JobSource } from '../../engine/jobs';
import { wasmCore, type Exports } from '../../core/wasm';
import type { Bands } from '../../core/light/bands';
import type { V3 } from '../../core/light/sunlight';
import type { Own } from './field';
import { linesIn } from '../planet/giants/night';
import type { Sphere } from '../../engine/worlds/scene';
import { standing, inFrame } from '../../engine/level/stand';
import { direction } from '../../core/math/cube';

interface Core extends Exports { room(n: number): number; at(): number; size(): number; level(k: number): void; veil(): void; lines(): void; globe(which: number): void }
const core = wasmCore<Core>('aurora', () => new URL('./aurora.wasm', import.meta.url), 'f94319640675');

/**
 * Curtains over a place, on a flat map about it, km: x east, y poleward (scenes.py, world). `minutes` after a storm broke; `near`, `size`: km a point and points a side of the fine map about `centre`;
 * `far`: first point x and y, points across and up and km a point of the coarse one; `expose`: s the picture was open; `ages`: how long ago the slow red light began that still shines, s.
 * `at`: where on the map the eye stands; `t`: the clock of the faint ripples.
 */
export interface Curtains { seed: number; minutes: number; near: number; size?: number; centre?: readonly [number, number]; far?: readonly [number, number, number, number, number]; expose?: number; ages?: readonly number[]; /** Many rayed sheets close together. */ crowded?: boolean; /** Even light: flux, middle, half width, share of dark gaps. Left out: by the storm's clock. */ even?: readonly [number, number, number, number]; at: readonly [number, number]; t: number; /** An eye far up sees cloud and snow below lit by it: the widest cloud, km. */ below?: number }
/** The pictures of the old program (scenes.py, VIEWS), and that of planet-effects (shots.rs, its aurora). */
export const CURTAINS = {
  breakup: { seed: 2, minutes: 4, near: 0.2, at: [0, -128], t: 240 },
  quiet: { seed: 5, minutes: -12, near: 0.2, centre: [20, -30], at: [20, -340], t: 0 },
  corona: { seed: 11, minutes: 12, near: 0.12, size: 1800, crowded: true, even: [1.2, -20, 90, 0], at: [0, 0], t: 0 },
  ribbon: { seed: 5, minutes: 10, near: 0.12, size: 1800, at: [0, -12], t: 0 },
  plane: { seed: 5, minutes: 6, near: 0.2, at: [0, -190], t: 360, below: 14 },
  orbit: { seed: 2, minutes: 9, near: 0.45, size: 2000, far: [-1500, -700, 1900, 1100, 1.6], expose: 0.2, at: [-420, -900], t: 540, below: 330 },
  snow: { seed: 2, minutes: 5, near: 0.35, size: 1000, expose: 0.2, ages: [0, 15, 45], far: [-900, -500, 1200, 860, 1.5], at: [0, -70], t: 300 },
} as const satisfies Record<string, Curtains>;
export type CurtainName = keyof typeof CURTAINS;

/**
 * Ovals of whole balls (worlds.py), on the axes of the ball's ground, lengths in its radii. `star`: the way to it; `cam`, `look`, `fov`: the old camera, degrees across; `sends`: which air shines;
 * `z`: lowest and highest height of it, km; `peak`, `fades`: of hydrogen's light at 10 keV; `back`, `thick`: share of light sent back by what lies below, and depth of the air over it.
 */
export interface Globe { which: number; radiusKm: number; star: V3; cam: V3; look: V3; fov: number; sends: 'air' | 'hydrogen' | 'carbon dioxide'; z: readonly [number, number]; peak?: number; fades?: readonly [number, number]; back: number; thick: number }
const DEG = Math.PI / 180, ball = (lat: number, lon: number, r = 1): V3 => [r * Math.cos(lat * DEG) * Math.cos(lon * DEG), r * Math.cos(lat * DEG) * Math.sin(lon * DEG), r * Math.sin(lat * DEG)];
/** A star nearly behind the ball, `off` degrees from it toward `about`. */
function behind(cam: V3, off: number, about: V3): V3 { const l = Math.hypot(...cam), c = cam.map(x => x / l), s = c.reduce((a, x, i) => a + x * about[i]!, 0), p = about.map((x, i) => x - c[i]! * s), q = Math.hypot(...p); return c.map((x, i) => -Math.cos(off * DEG) * x + Math.sin(off * DEG) * p[i]! / q) as unknown as V3; }
const EARTH = { radiusKm: 6371, sends: 'air', z: [80, 480], back: 0.3, thick: 0.14 } as const;
/** Its field leans 59 degrees and lies off the middle; each camera looks past one end of it. */
const URANUS = { which: 3, radiusKm: 25559, look: [0, 0, 0] as V3, fov: 41, sends: 'hydrogen', peak: 700, fades: [160, 420], z: [220, 3220], back: 0.5, thick: 0.14 } as const;
export const GLOBES = {
  earth: { ...EARTH, which: 0, star: ball(-23.4, 72), cam: ball(38, -104, 3.4), look: ball(66, -95, 0.5), fov: 33 },
  flare: { ...EARTH, which: 1, star: behind(ball(24, 28), 16, ball(0, -60)), cam: ball(24, 28, 4.4), look: [0, 0, 0], fov: 42 },
  jupiter: { which: 2, radiusKm: 71492, star: behind(ball(52, 172), 14, ball(0, 260)), cam: ball(52, 172, 3.4), look: ball(76, 168, 0.78), fov: 32, sends: 'hydrogen', peak: 250, fades: [60, 180], z: [70, 1330], back: 0.45, thick: 0.14 },
  'uranus-north': { ...URANUS, star: [-0.556590146323, 0.822257158371, 0.118745840029], cam: [1.70734430013, -4.44778396592, -0.584972848345] },
  'uranus-south': { ...URANUS, star: [0.402365776889, -0.907745122303, 0.118745840029], cam: [-2.8671800891, 3.8048764899, -0.584972848345] },
  mars: { which: 4, radiusKm: 3390, star: behind(ball(-38, -112), 7, ball(0, 0)), cam: ball(-38, -112, 4.2), look: [0, 0, 0], fov: 44, sends: 'carbon dioxide', z: [90, 300], back: 0.16, thick: 0.14 },
} as const satisfies Record<string, Globe>;
export type GlobeName = keyof typeof GLOBES;

/** On a ball: `place` on the ground's cube below the eye of the picture, and `east`, the bearing of the map's x there, radians from the place's own x to its y (engine/level/stand.ts). */
export interface CurtainsOver { show: CurtainName; place: readonly [face: number, u: number, v: number]; east: number }
/** Of a world with numbers of its own (field.ts, ovalOf). */
export type OwnGlobe = Globe & { own: Own };
export type AuroraOver = CurtainsOver | { globe: GlobeName | OwnGlobe };
export const globeNamed = (g: GlobeName | OwnGlobe): Globe => typeof g === 'string' ? GLOBES[g] : g;

const asked = (c: Curtains): number[] => [c.seed, c.minutes, 0, c.near, c.size ?? 1500, ...c.centre ?? [0, 0], ...c.far ?? [-900, -500, 1800, 1300, 1], c.expose ?? 0.8, Number(!!c.crowded), ...c.even ?? [-1, 0, 0, 0], ...c.ages ?? [0, 6, 15, 30, 55, 90]];
/** A map as it goes to the shader: points across and up, first point x and y, km a point; then words. */
export interface AuroraMap { words: Uint32Array<ArrayBuffer>; /** What lights the ground (`LAMP_WAYS` of them): of each, the way to its middle on the axes at the eye, km, then how much light the air makes there by `SORTS`. */ lamps: Float32Array<ArrayBuffer>; /** The same light on level cloud, for each point of a net 40 km wide (`NET`), over pi. */ below: Float32Array<ArrayBuffer> }
export const NET = { nx: 81, ny: 76, x0: -1600, y0: -1500, dx: 40 };
/** Sorts of light in a lamp: a beam by energy, then rays, diffuse, red, the air's own. */
export const BEAMS = 25, SORTS = BEAMS + 4, LAMP_WAYS = 24, LAMP = 3 + SORTS, ROWS = 256;
/** Heights of the rows of the tables, km. */
export const HIGH = Array.from({ length: ROWS }, (_, i) => 60 + Math.exp(Math.log(18) + (Math.log(560) - Math.log(18)) * i / (ROWS - 1)));
const RADIUS = 6371;
/** The axes at a place of the map, on the map's own (scenes.py, standing): columns east, poleward, up. */
export function axesAt([x, y]: readonly [number, number], R = RADIUS): V3[] { const a = x / R, b = y / R, s = Math.sin, c = Math.cos; return [[c(a), -s(a) * s(b), s(a) * c(b)], [0, c(b), s(b)], [-s(a), -c(a) * s(b), c(a) * c(b)]]; }
const half = (x: number) => { const e = x >> 10; return e ? (1 + (x & 1023) / 1024) * 2 ** (e - 15) : (x & 1023) * 2 ** -24; };
/** What a block of a map holds of each sort; false: nothing. */
function sorted(words: Uint32Array, k: 1 | 2, i: number, j: number, step: number, sort: Float64Array): boolean {
  const nx = words[0]!; sort.fill(0); let any = false;
  for (let q = 0; q < step * step; q++) { const w = words[5 + (j + Math.floor(q / step)) * nx + i + q % step]!; if (!w) continue; any = true;
    if (k === 1) { const s = 2 ** ((w >>> 27) - 24), flux = (w & 511) * s, e = Math.min(BEAMS - 1, Math.max(0, Math.round((w >>> 9 & 511) * s / Math.max(flux, 1e-6) * 4))); sort[e]! += flux; sort[BEAMS]! += (w >>> 18 & 511) * s; } else { sort[BEAMS + 1]! += half(w & 65535); sort[BEAMS + 2]! += half(w >>> 16); } }
  if (k === 2) sort[BEAMS + 3] = step * step; return any || k === 2;
}
/** The sky seen from `at` in parts, three rings of eight: each block of the map is a source of light that goes evenly all ways. */
function lampsOf(words: Uint32Array, k: 1 | 2, at: readonly [number, number]): Float32Array<ArrayBuffer> {
  const f = new Float32Array(words.buffer), nx = words[0]!, ny = words[1]!, x0 = f[2]!, y0 = f[3]!, dx = f[4]!, out = new Float32Array(LAMP_WAYS * LAMP), M = axesAt(at), weight = new Float64Array(LAMP_WAYS), step = k === 1 ? 4 : 2, sort = new Float64Array(SORTS);
  for (let j = 0; j + step <= ny; j += step) for (let i = 0; i + step <= nx; i += step) {
    if (!sorted(words, k, i, j, step, sort)) continue;
    const X = (x0 + (i + step / 2) * dx) / RADIUS, Y = (y0 + (j + step / 2) * dx) / RADIUS, h = k === 1 ? 115 : 130, up: V3 = [Math.sin(X) * Math.cos(Y), Math.sin(Y), Math.cos(X) * Math.cos(Y)], p = up.map(v => v * (RADIUS + h)), q = [0, 1, 2].map(c => M[0]![c]! * p[0]! + M[1]![c]! * p[1]! + M[2]![c]! * p[2]! - (c === 2 ? RADIUS : 0)), d2 = q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2, d = Math.sqrt(d2);
    if (q[2]! < 0.02 * d) continue;
    const ring = Math.min(2, Math.floor(3 * (1 - Math.asin(q[2]! / d) / (Math.PI / 2)))), way = 8 * ring + Math.floor(((Math.atan2(q[1]!, q[0]!) / (2 * Math.PI) + 1) % 1) * 8) % 8, o = way * LAMP, share = dx * dx / d2; let all = 0;
    for (let s = 0; s < SORTS; s++) { out[o + 3 + s]! += sort[s]! * share; all += sort[s]! * share; }
    for (let c = 0; c < 3; c++) out[o + c]! += all * q[c]! / d; weight[way]! += all;
  }
  for (let w = 0; w < LAMP_WAYS; w++) for (let c = 0; c < 3; c++) out[w * LAMP + c]! /= weight[w] || 1;
  return out;
}
/** What comes down on cloud 3 km up at each point of the net, sort by sort. */
function belowOf(words: Uint32Array, k: 1 | 2): Float32Array<ArrayBuffer> {
  const f = new Float32Array(words.buffer), nx = words[0]!, ny = words[1]!, dx = f[4]!, step = k === 1 ? 8 : 6, h = k === 1 ? 115 : 130, out = new Float32Array(NET.nx * NET.ny * SORTS), sort = new Float64Array(SORTS), dir = (x: number, y: number, r: number): V3 => [Math.sin(x / RADIUS) * Math.cos(y / RADIUS) * r, Math.sin(y / RADIUS) * r, Math.cos(x / RADIUS) * Math.cos(y / RADIUS) * r];
  const nodes = Array.from({ length: NET.nx * NET.ny }, (_, i) => dir(NET.x0 + i % NET.nx * NET.dx, NET.y0 + Math.floor(i / NET.nx) * NET.dx, RADIUS + 3));
  for (let j = 0; j + step <= ny; j += step) for (let i = 0; i + step <= nx; i += step) {
    if (!sorted(words, k, i, j, step, sort)) continue; const p = dir(f[2]! + (i + step / 2) * dx, f[3]! + (j + step / 2) * dx, RADIUS + h), has = [...sort.keys()].filter(s => sort[s]! > 0), much = has.map(s => sort[s]! * dx * dx / Math.PI);
    nodes.forEach((n, o) => { const x = p[0] - n[0], y = p[1] - n[1], z = p[2] - n[2], d2 = x * x + y * y + z * z; if (d2 > 1.7e6) return; const up = (x * n[0] + y * n[1] + z * n[2]) / (RADIUS + 3); if (up <= 0) return; const w = up / (d2 * Math.sqrt(d2)); for (let q = 0; q < has.length; q++) out[o * SORTS + has[q]!]! += w * much[q]!; });
  }
  return out;
}
/** Work of the shared crew, kept between visits: the fine map (0), the coarse one (1), the unsharp one (2). */
/** A map of a whole ball: points round and from pole to pole, a half of flux and a half of log2 of keV each; the dipole's way and its middle; and its flux again, spread some 250 km, 250 by 125 points. */
export interface GlobeMap { words: Uint32Array<ArrayBuffer>; ax: V3; off: V3; wide: Float32Array<ArrayBuffer> }
function globeOf(name: GlobeName | OwnGlobe): GlobeMap {
  const g = globeNamed(name), o = typeof name === 'string' ? null : name.own, ask = [...g.star, ...o ? [g.radiusKm, g.z[0] / g.radiusKm, o.seed, o.colat, o.width, o.flux, o.energy, o.noon, o.stormS, o.broad, 0, ...o.g.flatMap((x, i) => [x, o.h[i]!])] : []], raw = core.ask(c => { const at = c.room(ask.length); new Float32Array(c.memory.buffer, at, ask.length).set(ask); c.globe(g.which); const o = c.at(); return new Uint32Array(c.memory.buffer.slice(o, o + 4 * c.size())); }); core.drop();
  const f = new Float32Array(raw.buffer), nx = raw[0]!, ny = raw[1]!, step = nx / WIDE[0], low = new Float64Array(WIDE[0] * WIDE[1]), words = raw.slice(8);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) low[Math.min(WIDE[1] - 1, Math.floor(j / step)) * WIDE[0] + Math.floor(i / step)]! += half(words[j * nx + i]! & 65535) / step ** 2;
  // Blurred as the old one: by 250 km from pole to pole and 1.4 times that round.
  const s = 250 / g.radiusKm * WIDE[1] / Math.PI, bell = (v: number) => { const r = Math.ceil(4 * v), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / v) ** 2)), all = w.reduce((a, b) => a + b); return w.map(x => x / all); }, up = bell(Math.max(s / 1.4, 0.05)), round = bell(Math.max(s, 0.05)), one = new Float64Array(low.length), wide = new Float32Array(low.length), [W, H] = WIDE;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let a = 0; up.forEach((w, k) => { a += w * low[Math.min(H - 1, Math.max(0, j + k - (up.length >> 1))) * W + i]!; }); one[j * W + i] = a; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let a = 0; round.forEach((w, k) => { a += w * one[j * W + (i + k - (round.length >> 1) + 4 * W) % W]!; }); wide[j * W + i] = a; }
  return { words, ax: [f[2]!, f[3]!, f[4]!], off: [f[5]!, f[6]!, f[7]!], wide };
}
export const WIDE = [250, 125] as const, GLOBE_ROWS = 120;
export const auroraSource: JobSource & { jobs: { globe: { estimateMs: number; keep: string; run(r: { globe: GlobeName | OwnGlobe }): GlobeMap }; map: { estimateMs: number; keep: string; run(r: { show: CurtainName; map: 0 | 1 | 2 }): AuroraMap } } } = { id: 'aurora', jobs: { globe: { estimateMs: 60000, keep: `aurora-${core.version}`, run: r => globeOf(r.globe) }, map: { estimateMs: 40000, keep: `aurora-${core.version}`, run: ({ show, map }) => {
  const c: Curtains = CURTAINS[show], a = asked(c), words = core.ask(w => { const at = w.room(a.length); new Float32Array(w.memory.buffer, at, a.length).set(a); if (map === 2) w.veil(); else w.level(map); const o = w.at(); return new Uint32Array(w.memory.buffer.slice(o, o + 4 * w.size())); });
  core.drop(); return { words, lamps: map ? lampsOf(words, map, c.at) : new Float32Array(0), below: map && c.below ? belowOf(words, map) : new Float32Array(0) };
} } } };

/** Wavelengths, um, of the lines of the tables, and of what the air always sends. */
const LINES = [.5577, .4278, .3914, .4709, .6450], RED = .6300, GLOW = [.5577, .6300, .5893, .68, .52];
/** One kilorayleigh of a line: W m-2 sr-1. */
const kiloR = (um: number) => 1e13 / (4 * Math.PI) * 6.62607015e-34 * 299792458 / (um * 1e-6);
export const auroraHere = (onHere?: () => void): boolean => core.here(onHere);
/** Rows of light by height in the bands of a picture, a km: 25 beams, rays, diffuse, red, the air's own; and all of each row, straight up. */
export function auroraTables(bands: Bands, /** One kilorayleigh of a line in the picture's channels. */ of = (um: number): V3 => linesIn(bands, [[um, kiloR(um)]])): { rows: Float32Array; sums: Float32Array } {
  const raw = core.ask(c => { c.lines(); const o = c.at(); return new Float32Array(c.memory.buffer.slice(o, o + 4 * c.size())); }), fast = LINES.map(of), red = of(RED), glow = GLOW.map(of), rows = new Float32Array(3 * SORTS * ROWS), sums = new Float32Array(3 * SORTS), n = 5 * ROWS, redAt = (BEAMS + 2) * n, glowAt = redAt + ROWS;
  for (let s = 0; s < SORTS; s++) for (let r = 0; r < ROWS; r++) for (let c = 0; c < 3; c++) {
    const lines = s === BEAMS + 3 ? glow : fast, at = s === BEAMS + 3 ? glowAt + 5 * r : s * n + 5 * r, v = s === BEAMS + 2 ? raw[redAt + r]! * red[c]! : lines.reduce((a, l, k) => a + raw[at + k]! * l[c]!, 0);
    rows[3 * (s * ROWS + r) + c] = v; if (r) sums[3 * s + c]! += 0.5 * (v + rows[3 * (s * ROWS + r - 1) + c]!) * (HIGH[r]! - HIGH[r - 1]!);
  }
  return { rows, sums };
}
/** Light by energy and height over a whole ball, a km: 25 rows of `GLOBE_ROWS` for beams, then the air's own (globe.py, earth_tables, giant_tables, mars_tables). Hydrogen: its red and blue lines, a weak blue and red glow, and, for bands that see it, the far ultraviolet, where methane takes the short waves from hard electrons. */
export function globeTables(g: Globe, bands: Bands, of = (um: number): V3 => linesIn(bands, [[um, kiloR(um)]])): Float32Array {
  const N = GLOBE_ROWS, out = new Float32Array(3 * (BEAMS + 1) * N), z = Array.from({ length: N }, (_, i) => g.z[0] + (g.z[1] - g.z[0]) * i / (N - 1)), put = (r: number, i: number, k: number, c: V3) => { for (let q = 0; q < 3; q++) out[3 * (r * N + i) + q]! += k * c[q]!; };
  if (g.sends === 'air') {
    const raw = core.ask(c => { c.lines(); const o = c.at(); return new Float32Array(c.memory.buffer.slice(o, o + 4 * c.size())); }), n = 5 * ROWS, redAt = (BEAMS + 2) * n, glowAt = redAt + ROWS, muchAt = glowAt + n, fast = LINES.map(of), glow = GLOW.map(of), red = of(RED);
    z.forEach((h, i) => { let k = 0; while (k < ROWS - 2 && HIGH[k + 1]! <= h) k++; const f = Math.min(1, (h - HIGH[k]!) / (HIGH[k + 1]! - HIGH[k]!)), at = (o: number, wide: number) => raw[o + wide * k]! * (1 - f) + raw[o + wide * (k + 1)]! * f; for (let e = 0; e < BEAMS; e++) { fast.forEach((c, l) => put(e, i, at(e * n + l, 5), c)); put(e, i, raw[muchAt + e]! * at(redAt, 1), red); } glow.forEach((c, l) => put(BEAMS, i, at(glowAt + l, 5), c)); });
    return out;
  }
  const even = (q: number[]) => { const all = q.reduce((a, v, i) => i ? a + 0.5 * (v + q[i - 1]!) * (z[i]! - z[i - 1]!) : 0, 0); return q.map(v => v / all); }, sum = (l: readonly (readonly [number, number])[]) => l.reduce<V3>((a, [um, k]) => { const c = of(um); return [a[0] + k * c[0], a[1] + k * c[1], a[2] + k * c[2]]; }, [0, 0, 0]);
  const far = sum([[.6563, 1.1], [.4861, .16], ...[.41, .43, .45, .47, .49].map(l => [l, .016] as const), ...[.60, .615, .63].map(l => [l, .06] as const), [.1625, 2.6], [.1465, 3.6]]), short = of(.1265), carbon = sum([[.5577, .30], [.63, .05], [.42, .10], [.38, .05]]);
  for (let e = 0; e < BEAMS; e++) {
    const E = 2 ** (-1 + e / 4), pk = (g.peak ?? 0) - 60 * Math.log2(E / 10) * 0.35, [a, b] = g.fades ?? [9, 18], q = even(z.map(h => g.sends === 'hydrogen' ? h < pk ? Math.exp(-(((h - pk) / a) ** 2)) : Math.exp(-(h - pk) / b) * (1 - 0.35 * Math.exp(-(h - pk) / 40)) : h < 130 ? Math.exp(-(((h - 130) / a) ** 2)) : Math.exp(-(h - 130) / b)));
    q.forEach((v, i) => { if (g.sends === 'hydrogen') { put(e, i, v, far); put(e, i, 6.7 * Math.exp(-((E / 45) ** 1.2)) * v, short); } else put(e, i, v, carbon); });
  }
  return out;
}
/** Three numbers of 0 and more in a word (door.rs, nines). */
export function nines(a: number, b: number, c: number): number { const top = Math.max(a, b, c); if (!(top > 0)) return 0; let e = Math.max(Math.floor(Math.log2(top)), -16) + 1; if (Math.round(top * 2 ** (9 - e)) >= 512) e++; const k = 2 ** (9 - e), q = (x: number) => Math.min(511, Math.round(Math.max(x, 0) * k)); return (q(a) | q(b) << 9 | q(c) << 18 | e + 15 << 27) >>> 0; }

export function mapAxes(a: NonNullable<Sphere['aurora']>): V3[] {
  if ('globe' in a) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const turn = standing(direction(...a.place), a.east), M = axesAt(CURTAINS[a.show].at), here = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(v => inFrame(turn, v));
  return M.map(m => [0, 1, 2].map(k => m[0]! * here[0]![k]! + m[1]! * here[1]![k]! + m[2]! * here[2]![k]!) as unknown as V3);
}
