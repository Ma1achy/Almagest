/**
 * The flight outward with the clock stopped, as a film: one unbroken line of sight from here to the last scattering layer (cloud/early-universe flight.py). Each place is seen at the age its light left, so
 * flying outward is flying back in time. Slow where there is something to see and fast in between, with true motion blur: galaxies become lines, the gas eases into its even mean. Before it a spiral of our
 * own galaxy's mass is left behind; after it come the dark ages, with hydrogen at 21 cm as a labelled view, and the sky's own glow.
 */
import { chiAt, zAtChi } from '../../../universe/time/cosmology';
import { filmRgb } from '../film';
import OLD from './flight.json';
import { BLOCK, between, look, type Row } from '../view-blocks';
import type { WebObs, WebView } from './view';

/** Redshift, Mpc a frame while there, frames there; in between the speed rises and falls. */
export const STOPS = [[.004, .55, 110], [.5, 1.1, 80], [2, 1.1, 90], [4, 1, 70], [7, .8, 80], [11, .8, 70]] as const;
const CROSS = 46;
export const FPS = 24, OPENING = 84, DARK = 190, TAN = Math.tan(34 * Math.PI / 180);
/** Distance of the camera at every frame, and how many of them are lit by galaxies; the rest go in even steps of ln(1 + z) into the glow. */
export function flightWay(): { x: Float64Array; lit: number } {
  const v: number[] = [];
  STOPS.forEach(([z, s, n], i) => {
    for (let k = 0; k < n; k++) v.push(s);
    const next = STOPS[i + 1]; if (!next) return;
    const here = chiAt(z) + s * n, there = chiAt(next[0]), t = Array.from({ length: CROSS }, (_, k) => (k + .5) / CROSS), w = t.map(q => Math.sin(Math.PI * q) ** 2), base = t.map(q => s * (1 - q) + next[1] * q), sum = (a: number[]) => a.reduce((p, q) => p + q, 0), k = (there - here - sum(base)) / sum(w);
    base.forEach((b, j) => v.push(b + w[j]! * k));
  });
  const x: number[] = []; let at = chiAt(STOPS[0][0]); for (const s of v) { x.push(at); at += s; }
  const z0 = zAtChi(x[x.length - 1]! + 60), a = Math.log(1 + z0), b = Math.log(1 + 1150);
  return { x: Float64Array.from([...x, ...Array.from({ length: DARK }, (_, i) => chiAt(Math.exp(a + (b - a) * i / (DARK - 1)) - 1))]), lit: x.length };
}
/** The way with its speed, Mpc a frame, and how far the gas has melted into its mean: complete before a fast stretch starts, so that the picture never jumps. */
export interface Flight { x: Float64Array; lit: number; v: Float64Array; melt: Float64Array }
let made: Flight | undefined;
export function flight(): Flight {
  if (made) return made;
  const { x, lit } = flightWay(), n = x.length, v = x.map((_, i) => (x[Math.min(n - 1, i + 1)]! - x[Math.max(0, i - 1)]!) / (i && i < n - 1 ? 2 : 1)), raw = v.slice(0, lit).map(s => Math.min(1, Math.max(0, (s - 1.5) / 4))), melt = raw.slice(), LEAD = 14;
  for (let s = 1; s <= LEAD; s++) { let k = 1 - s / (LEAD + 1); k = k * k * (3 - 2 * k); for (let i = 0; i < lit; i++) melt[i] = Math.max(melt[i]!, k * (i + s < lit ? raw[i + s]! : 0), k * (i >= s ? raw[i - s]! : 0)); }
  return made = { x, lit, v, melt };
}
/** The film in seconds. */
export const SPAN = [-OPENING / FPS, (STOPS.reduce((n, s) => n + s[2], 0) + CROSS * (STOPS.length - 1) + DARK - 1) / FPS] as const;
const at = (a: ArrayLike<number>, i: number) => { const k = Math.min(a.length - 1, Math.max(0, i)), j = Math.min(a.length - 2, Math.floor(k)); return a[j]! + (a[j + 1]! - a[j]!) * (k - j); };
const clip = (v: number) => Math.min(1, Math.max(0, v));

/** Leaving home: how much of its width a picture shows, and the light of home and of the first view of the flight. Null once it is left. */
export function leaving(moment: number | undefined): { zoom: number; share: number; neighbours: number } | null {
  if (moment === undefined || moment >= 0) return null;
  const i = Math.max(0, moment * FPS + OPENING), k = clip((i - OPENING + 20) / 20);
  return { zoom: .55 * Math.exp(Math.log(110) * (i / (OPENING - 1)) ** 1.5), share: 1 - k, neighbours: (.25 + .75 * i / OPENING) * (1 - k) };
}
/** The galaxy it starts from, 100 kpc across the still. */
export const HOME = { label: 'Home', words: 'A spiral of the Milky Way\'s mass in this universe, today', g: OLD.home.g, incl: 52, az: 30, width: 100, exposure: OLD.home.exposure, behind: [] as number[][] } as const;

/** What the picture of the dark needs: how far along it is, colour of the hydrogen and of the sky's glow, and how much of the ripples the glow shows. */
export interface DarkLook { /** Mpc gone since the last galaxies. */ gone: number; /** Which of the frames, for the spread of the field. */ frame: number; share: number; fog: Row; glow: Row; ripple: number }
/** The sky's own light as an eye there sees it: colour and brightness of a black body. */
export const skyGlow = (z: number): Row => { const T = 2.7255 * (1 + z); return filmRgb(um => um < .36 || um > .78 ? 0 : 1 / (um ** 3 * Math.expm1(Math.min(14387.8 / (um * T), 600)))); };
const bright = (c: Row) => .21 * c[0] + .72 * c[1] + .07 * c[2];
export function darkLook(i: number, x: number, share = 1): DarkLook {
  const z = zAtChi(x), strength = Math.min(1, Math.abs(at(OLD.cold, i)) / 42) ** .6, dim = clip(1 - (z - 250) / 250), glow = skyGlow(z), ref = bright(skyGlow(1089));
  // the camera opens up in the dark and stops down as the sky turns bright
  const seen = bright(glow) / ref, k = .9 / ref / (seen + 2e-9) ** .86 * clip((z - 60) / 200) ** 2, fog = .16 * strength * dim;
  return { gone: 230 * i / DARK, frame: i, share, fog: [.16 * fog, .55 * fog, .85 * fog], glow: glow.map(c => c * k) as Row, ripple: .03 * clip((z - 500) / 500) };
}

/** Slabs of 64 Mpc along the line, each at one redshift. */
export const SLAB = 64;
const slabZ = (k: number) => +zAtChi(Math.max(0, (k + .5) * SLAB)).toFixed(6);
/** Contrast of the gas along the flight. */
export const flightBoost = (z: number): number => between(z, [0, 4, 7, 11, 14], [1, 1, 1.6, 2.6, 3]);
export function flightView(o: WebObs, seed: number, grow: number): WebView {
  const f = flight(), film = o.webMoment !== undefined, i = film ? Math.max(0, o.webMoment! * FPS) : 0, x = film ? at(f.x, i) : Math.max(8, o.webGone ?? f.x[0]!), v = film ? at(f.v, i) : 0, dark = film && i >= f.lit, home = leaving(o.webMoment);
  const eye: Row = [x, 34, 34], a = .1 * Math.sin(x / 700), z = zAtChi(x), fast = v > 9, shut = v < 2 ? 0 : .4 * v;
  const rows = look(eye, [x + 1, 34 + .06 * Math.sin(x / 90), 34 + .05 * Math.cos(x / 75)], [0, Math.sin(a), Math.cos(a)]), share = home ? 1 - home.share : dark ? 0 : film ? clip((f.lit - i) / 30) : 1;
  const subs = v < 2 ? 1 : Math.floor(Math.min(12, Math.max(3, shut / 1.2))), melt = film && !dark ? fast ? 1 : at(f.melt, i) : 0, e0 = 1.35 * between(z, [0, 1.5], [2, 1]);
  const slabs: number[] = []; if (share > 0) for (let k = Math.floor((x - 2) / SLAB); k <= Math.floor((x + 55 + shut) / SLAB); k++) slabs.push(k);
  return { seed, eye, rows, tan: TAN, near: 2.5, nearest: 1.2, far: 55, fade: 34, soft: fast || z > 4 ? 1 : .75, sub: 1, refine: 2, knots: v < 6, redshift: c => slabZ(Math.floor((c[0] + .5) * BLOCK / SLAB)), mean: 29, boost: flightBoost(z), lift: .36, floor: .015,
    exposure: dark ? 1 : e0, sat: dark ? 1.1 : home ? 1.35 - .15 * share : 1.2, melt, grow, unit: 1e-25 * (shut ? 4 : 1), share, shut,
    eyes: share === 0 || melt >= 1 ? [] : Array.from({ length: subs }, (_, s) => [x + (subs > 1 ? shut * (s + .5) / subs : 0), 34, 34] as Row),
    dark: film && i > f.lit - 30 ? darkLook(Math.max(0, i - f.lit), at(f.x, Math.max(i, f.lit)), dark ? 1 : 1 - share) : undefined, neighbours: home ? home.neighbours * 1.35 / e0 : undefined,
    people: slabs.map(k => ({ seed, z: slabZ(k), at: [(k + .5) * SLAB, 34, 34] as Row, radius: 58, from: k * SLAB, to: (k + 1) * SLAB })) };
}
/** The neighbours round home, for a view's camera: far enough to stay put while home shrinks. */
export const neighbourRows = (v: Pick<WebView, 'eye' | 'rows' | 'tan'>) => discRows(v, OLD.near, 1280);
/** Discs of a flat picture `wide` points wide as rows of early-stamps.wgsl: place in shares of a picture 16 by 9, half-light radius in its points, flatness, roll, light. */
export function discRows(v: Pick<WebView, 'eye' | 'rows' | 'tan'>, list: readonly (readonly number[])[], wide: number): Float32Array<ArrayBuffer> {
  const [right, up, ahead] = v.rows, foc = wide / 2 / v.tan, D = 40, out = new Float32Array(12 * list.length);
  list.forEach(([px, py, size, q, roll, r, g, b], i) => {
    const X = (2 * px! - 1) * v.tan, Y = (1 - 2 * py!) * v.tan * 9 / 16, d = [0, 1, 2].map(c => (ahead[c]! + X * right[c]! + Y * up[c]!) * D), l = Math.hypot(...d), e = d.map(c => c / l);
    // its axis: the long side of the disc lies along `roll`, turned from the right downwards
    const n0 = [0, 1, 2].map(c => Math.cos(roll!) * right[c]! - Math.sin(roll!) * up[c]!), on = n0.reduce((s, c, k) => s + c * e[k]!, 0), n1 = n0.map((c, k) => c - on * e[k]!), ln = Math.hypot(...n1), n = n1.map(c => c / ln), t = Math.sqrt(1 - q! * q!);
    const m = [n[1]! * e[2]! - n[2]! * e[1]!, n[2]! * e[0]! - n[0]! * e[2]!, n[0]! * e[1]! - n[1]! * e[0]!];
    out.set([...d.map((c, k) => c + v.eye[k]!), size! * D / foc, ...m.map((c, k) => q! * e[k]! + t * c), 0, r! * D * D, g! * D * D, b! * D * D, 0], 12 * i);
  });
  return out;
}
/** What a moment of the film shows. */
export function flightWords(moment: number): string {
  if (moment < 0) return `today: a spiral of the Milky Way's mass, view ${Math.round(100 * leaving(moment)!.zoom).toLocaleString('en')} kpc wide`;
  const f = flight(), i = moment * FPS, z = zAtChi(at(f.x, i));
  if (i < f.lit) return `z = ${z < 20 ? z.toFixed(2) : z.toFixed(0)}` + (at(f.v, i) > 6 ? ', at speed: galaxies as streaks, gas blurred to its mean' : z > 5 ? ', gas contrast raised' : '');
  const T = Math.round(2.7255 * (1 + z)); return `z = ${z.toFixed(0)}, ` + (z < 250 ? `dark ages: an eye sees nothing. Blue-green: hydrogen at 21 cm, ${Math.round(at(OLD.cold, i - f.lit))} mK` : z < 1000 ? `the sky itself glows: ${T} K` : `last scattering: ${T} K`);
}
