import { stemCover } from './cover';
import { broken } from '../../../../core/result';
// source: cloud/earth-cousins 45187b322 earth-cousins/build.ts
import { type Scene, Rand, type Vector3, hash4, mix, noise, smooth } from '../living-ground/kit.ts';
import type { Site, Spot, Stem } from '../living-ground/place.ts';
import { type Setup, scene } from '../living-ground/scenes.ts';
import { gentle } from '../../flora/places/sites';
import { starColour } from '../living-ground/light.ts';
import type { Numbers } from '../genomes/earth.ts';
import { type Cousin, taken, turf } from '../genomes/kinship.ts';
import { camera } from '../living-ground/framing';
import { WORLDS, type World, lawn, one, patches, people } from './worlds.ts';
export function hills(near: Site, seed: number, high: number, from = 160, wide = 1500, lift = 0.35): Site { const n2 = (x: number, y: number, k: number) => noise(x, y, k * 1.7 + 0.3, seed + k), f = (x: number, y: number) => { const r = Math.hypot(x, y), t = smooth(from, from * 11, r); if (t <= 0) return 0;
  const u = x / wide + 0.35 * n2(x / wide * 0.8, y / wide * 0.8, 5), v = y / wide + 0.35 * n2(x / wide * 0.8, y / wide * 0.8, 6), a = n2(u, v, 1), round = (n: number) => 1 - Math.min(1, 5 * n * n) ** 0.8, h = Math.max(0, lift + 0.8 * a + 0.35 * round(n2(u * 1.3, v * 1.3, 2)) * (0.5 + a)), spur = (round(n2(u * 3.1, v * 3.1, 3)) - 0.5) * 0.26 + (round(n2(u * 7.3, v * 7.3, 4)) - 0.5) * 0.06; return high * t * (h + (lift + a < -0.2 ? lift + a + 0.2 : 0) + h * spur); }; return { ...near, at(x, y): Spot { const p = near.at(x, y), e = 3, h = f(x, y); return { ...p, z: p.z + h, gx: p.gx + (f(x + e, y) - f(x - e, y)) / (2 * e), gy: p.gy + (f(x, y + e) - f(x, y - e)) / (2 * e), T: p.T - 0.0065 * h }; } }; }
type Metres = number;
type Radians = number;
export interface View { site: (w: World) => Site; eye: [number, number]; high: number; to: [number, number]; fov: number; reach: number; herb: number; open: number; sun: [number, number]; band: [Metres, Metres]; herds: number; most: number; flyers?: number; walkers?: number; far?: number; lens?: number; more?: Partial<Setup>; light?: Record<string, number | number[]>; pose?: boolean; who?: number }
const base = (w: World, o: Partial<Parameters<typeof gentle>[1]> = {}) => gentle(w.seed, { T: w.T, wet: w.wet, relief: 2.4, cover: 0.86, open: mix(-0.25, 0.32, w.open), patch: 120, ...o });
const wide = (o: Partial<View> = {}): View => ({ site: w => hills(base(w, { relief: 3.4 }), w.seed, 125), eye: [0, 0], high: 11, to: [70, -3.5], fov: 58, reach: 900, herb: 75, open: 30, sun: [150, 32], band: [15, 60], herds: 2, most: 16, flyers: 7, walkers: 3, far: 5200, ...o });
const eye = (o: Partial<View> = {}): View => ({ site: w => hills(base(w), w.seed, 105), eye: [0, 0], high: 1.65, to: [70, 0.5], fov: 48, reach: 520, herb: 85, open: 26, sun: [165, 30], band: [5.5, 15], herds: 2, most: 6, flyers: 4, walkers: 2, far: 3600, ...o });
const close = (o: Partial<View> = {}): View => ({ ...eye(), open: 22, high: 1.35, to: [70, -1.0], fov: 27, reach: 380, herb: 50, band: [4, 14], herds: 1, most: 3, pose: true, flyers: 0, walkers: 0, lens: 0.012, far: 2400, ...o });
const shore = (w: World, az: number, fall: number, level: number, high: number, lift: number, o: Parameters<typeof base>[1] = {}): Site => hills(base(w, { tilt: [-fall * Math.cos(az * Math.PI / 180), -fall * Math.sin(az * Math.PI / 180), 0], water: level, ...o }), w.seed, high, 220, 1500, lift);
const OWN: Record<string, Record<string, Partial<View>>> = {
  ember: { wide: { site: w => shore(w, 70, 0.026, -2.4, 95, 0.12, { relief: 2.2, open: -0.05, patch: 60 }), high: 6.5, open: 11, to: [70, -2.2], sun: [128, 17], more: { body: [0.55, 0.36, 0.42] }, light: { haze: 0.2 } }, eye: { sun: [150, 21], who: 1, band: [7, 18] }, close: { sun: [60, 22], to: [340, -1], who: 1 } },
  stilt: { wide: { high: 5, to: [70, 5], fov: 64, sun: [140, 38] }, eye: { to: [70, 7], fov: 58, band: [9, 18] }, close: {} },
  deepair: { wide: { high: 9, to: [70, 3.5], open: 70, flyers: 9, sun: [118, 24] }, eye: { open: 55, to: [70, 5.5], fov: 56, flyers: 6, sun: [130, 34] } },
  longwinter: { wide: { sun: [212, 19], open: 70, high: 8, light: { haze: 0.08, expose: 0.6 } }, eye: { sun: [205, 19], open: 46, high: 1.8, to: [70, -1.5], band: [17, 34], light: { haze: 0.07, cloud: 0.15, expose: 0.6 } }, close: { sun: [165, 19], light: { haze: 0.08, expose: 0.55 } } },
  fowlisle: { wide: { site: w => shore(w, 70, 0.030, -2.6, 100, -0.02), high: 6, open: 12, to: [70, -1.8], sun: [150, 36], more: { body: [0.42, 0.10, 0.075] }, band: [12, 60] }, eye: { site: w => shore(w, 70, 0.045, -1.9, 100, -0.02), more: { body: [0.42, 0.10, 0.075] }, herds: 3, most: 5 }, close: {} },
  goldlea: { wide: { sun: [135, 27], high: 6, to: [70, -2], band: [11, 45] }, eye: { sun: [140, 26] }, close: { sun: [160, 30] } } };
export const VIEWS: Record<string, Record<string, View>> = Object.fromEntries(Object.keys(WORLDS).map(k => [k, { wide: wide(OWN[k]!.wide), eye: eye(OWN[k]!.eye), close: close(OWN[k]!.close) }]));
export interface Spotted { c: Cousin<Numbers>; x: number; y: number; head: number; i: number; doing: string; up: number }
function clear(site: Site, stems: Stem[], e: Vector3, x: number, y: number, z: number, padM: Metres = 0): boolean { const d = Math.hypot(x - e[0], y - e[1]); for (let k = 1; k < 30; k++) { const t = k / 30; if (site.at(mix(e[0], x, t), mix(e[1], y, t)).z > mix(e[2], z, t) + 0.05) return false; } for (const s of stems) { const u = ((s.x - e[0]) * (x - e[0]) + (s.y - e[1]) * (y - e[1])) / (d * d); if (u <= 0.02 || u > 1.02) continue; const m = Math.hypot(e[0] + u * (x - e[0]) - s.x, e[1] + u * (y - e[1]) - s.y); if (m < (s.bush ? s.R * (padM ? 1.05 : 0.8) : 0.35 + 0.5 * s.S.D) + padM * u) return false; } return true; }
// source: counted on five bird kinds (0.21-0.26 kg^(1/3), 0.24 used; m)
export const back = (c: Cousin<Numbers>): { up: number; long: number } => c.sort === 'beast' ? { up: c.body.h!, long: 0.95 * c.body.h! } : { up: 1.75 * c.body.shank! + 0.24 * c.mass ** (1 / 3), long: 0.24 * c.mass ** (1 / 3) };
export const crown = (c: Cousin<Numbers>): number => c.sort === 'beast' ? c.body.h! * (0.62 * (c.body.leg! - 1) + Math.max(0.90 + 0.58 * c.body.neck! + 1.1 * Math.max(c.body.horn ?? 0, c.body.horn2 ?? 0), 1.05 + 1.25 * (c.body.sail ?? 0))) : back(c).up + 0.9 * c.body.neck! * back(c).long + 2 * c.body.head! + 0.7 * c.body.crest!;
export function party(w: World, site: Site, stems: Stem[], c: Cousin<Numbers>, e: Vector3, az: number, half: number, band: [number, number], most: number, salt: number, there: Spotted[], doing?: string, seenRad: [Radians, Radians] = [-1.5, 1.5], padM: Metres = 0): Spotted[] {
  band = [Math.max(band[0], 3.4 * back(c).up), Math.max(band[1], 7 * back(c).up)]; const inside = (x: number, y: number, z: number): boolean => { const d = Math.hypot(x - e[0], y - e[1]); return Math.atan2(z - e[2], d) > seenRad[0] && Math.atan2(z + 1.9 * back(c).up - e[2], d) < seenRad[1]; };
  const R = new Rand(w.seed * 71 + salt * 17 + c.seed), B = back(c), L = c.sort === 'beast' ? B.long : 1.5 * B.long, tall = 1.1 * B.up;
  const coverAt = stemCover(stems, L);
  const fit = (x: number, y: number, p: Spot): number => {
    const deep = site.water === undefined ? -1 : site.water - p.z;
    if (deep > Math.min(c.needs.wades, 0.25 * tall)) return 0;
    if (Math.hypot(p.gx, p.gy) > (c.sort === 'beast' ? 0.30 : 0.5)) return 0;
    const cover = coverAt(x, y);
    if (cover === undefined) return 0;
    return Math.exp(-0.5 * ((Math.min(1, cover) - c.needs.cover[0]) / (c.needs.cover[1] * 1.3)) ** 2) * (c.needs.wades > 0 && site.water !== undefined ? smooth(-1.5, -0.1, deep) : 1);
  };
  let at: [number, number] | null = null, bs = 0; for (let k = 0; k < 700; k++) { const r = band[0] + (band[1] - band[0]) * R.u() ** 1.2, a = az + half * 0.72 * (2 * R.u() - 1), x = e[0] + r * Math.cos(a), y = e[1] + r * Math.sin(a), p = site.at(x, y), s = fit(x, y, p) * (0.4 + 0.6 * R.u()) * mix(1, 0.5, (r - band[0]) / (band[1] - band[0])); if (s > bs && !there.some(t => Math.hypot(t.x - x, t.y - y) < 5 * L + 2) && inside(x, y, p.z) && clear(site, stems, e, x, y, p.z + 0.35 * tall, padM)) { bs = s; at = [x, y]; } } if (!at) return [];
  const n = Math.max(1, Math.min(most, Math.round(c.needs.group * (0.5 + R.u())))), out: Spotted[] = [], face = R.u() * 6.283, gap = L * (2.1 + 1.6 * R.u()); for (let k = 0; k < 900 && out.length < n; k++) { const q = k === 0 ? 0 : gap * Math.sqrt(k * 0.45) * (0.5 + R.u()), a = R.u() * 6.283, x = at[0] + q * Math.cos(a), y = at[1] + 0.8 * q * Math.sin(a), p = site.at(x, y), d = Math.hypot(x - e[0], y - e[1]); if (d < band[0] * 0.85 || fit(x, y, p) < 0.12 || [...there, ...out].some(t => Math.hypot(t.x - x, t.y - y) < gap * 0.75) || !inside(x, y, p.z) || !clear(site, stems, e, x, y, p.z + 0.3 * tall)) continue; const u = R.u(); out.push({ c, x, y, up: 0, i: out.length + salt * 40, head: face + 1.5 * (R.u() + R.u() - 1), doing: doing ?? (c.sort === 'beast' ? (out.length % 4 === 1 ? 'alert' : u < 0.55 ? 'graze' : u < 0.8 ? 'look' : 'go:' + (0.32 * Math.sqrt(9.81 * w.g * c.body.h!)).toFixed(2)) : u < 0.38 ? 'graze' : u < 0.62 ? 'stand' : u < 0.9 ? 'walk' : 'sleep') }); }
  return out; }
function aloft(w: World, site: Site, c: Cousin<Numbers>, e: Vector3, az: number, half: number, n: number, salt: number): Spotted[] { const R = new Rand(w.seed * 19 + salt), glide = c.body.glide! > 0.6, b = c.body.span!, way = az + (R.u() < 0.5 ? 1 : -1) * (0.9 + 0.7 * R.u()), out: Spotted[] = []; for (let k = 0; k < n; k++) { const d = b * mix(3.2, 15, R.u() ** 1.1) + 5, a = az + half * 0.85 * (2 * R.u() - 1), x = e[0] + d * Math.cos(a), y = e[1] + d * Math.sin(a), z = e[2] + d * (0.05 + 0.20 * R.u()) - site.at(x, y).z; out.push({ c, x, y, up: Math.max(3, z), i: k + salt * 40, head: way + 0.5 * (R.u() - 0.5), doing: glide || R.u() < 0.3 ? 'glide' : 'fly' }); } return out; }
function blocks(s: Stem, v: View, eye: Vector3): boolean { const a = v.to[0] * Math.PI / 180, x = s.x - eye[0], y = s.y - eye[1], u = x * Math.cos(a) + y * Math.sin(a), d = Math.abs(-x * Math.sin(a) + y * Math.cos(a)); if (Math.hypot(x, y) < s.R + (s.bush ? 3.5 : 1.5)) return true; return s.bush && u > 0 && u < v.band[0] + 0.55 * (v.band[1] - v.band[0]) && d < s.R + 1 + 0.30 * u && ((s.id >>> 4) & 7) !== 0; }
const deg = (a: number) => (a * 180 / Math.PI).toFixed(1);
export function line(w: World, a: Spotted, t = ''): string { const nums = Object.entries(one(a.c, a.i)).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => `${k}=${+v.toPrecision(4)}`).join(' '), sd = (hash4(a.i, a.c.seed, 5, w.seed) % 9973) + 1; return a.c.sort === 'beast' ? `beast ${a.doing} ${a.x.toFixed(3)} ${a.y.toFixed(3)} ${deg(a.head)} ${(sd % 97) + 1} g=${w.g} ${nums} ${t}` : `bird ${a.doing} ${a.x.toFixed(3)} ${a.y.toFixed(3)} ${a.up.toFixed(2)} ${deg(a.head)} ${sd} kind=${a.c.of.replace(/ /g, '_')} g=${w.g} air=${w.air} phase=${((sd * 0.618) % 1).toFixed(3)} bank=${a.up ? (0.7 * (((sd * 0.37) % 1) - 0.5)).toFixed(2) : 0} ${nums} ${t}`; }
export const drowned = (site: Site, stems: Stem[]): number => site.water === undefined ? 0 : stems.filter(s => s.z < site.water! && s.S.niche.wet < 0.97).length;
export const relief = (r: number) => (x: number, y: number) => r * (noise(x * 1.7, y * 1.7, 1, 5) + 0.5 * noise(x * 5.1, y * 5.1, 3, 6));
export interface Built { scene: Scene; view: Record<string, number | number[]>; cast: Spotted[]; height: (x: Metres, y: Metres) => Metres }
function compose<T extends ReturnType<typeof camera>>(wn: string, vn: string, over: Record<string, string>, stage: (o: Setup) => T) {
  const w = WORLDS[wn]!, v = { ...VIEWS[wn]![vn]! }, P = people(w), site = v.site(w), rel = 0.012; for (const n of ['herb', 'reach', 'high', 'fov', 'open'] as const) if (over[n]) v[n] = +over[n]!; for (const n of ['to', 'sun', 'band', 'eye'] as const) if (over[n]) v[n] = over[n]!.split(',').map(Number) as [number, number];
  const set: Setup = { site, trees: P.trees, bushes: P.bushes, herbs: P.herbs, much: P.much, eye: v.eye, high: v.high, to: v.to, fov: v.fov, reach: v.reach, herb: v.herb, open: v.open, far: v.far, look: { star: w.star, turf: turf(w, taken(w.kinship)) }, grass: lawn(w), tint: patches(w), litter: w.wet > 0.4 ? 0.8 : 0.2, stones: 0.12, clear: v.high > 4 ? 5 : 2.2, relief: rel, ...v.more, keep: (s, eye) => (site.water === undefined || s.S.niche.wet >= 0.97 || site.at(s.x, s.y).z > site.water + 0.12) && (v.more?.keep?.(s, eye) ?? true) && !blocks(s, v, eye), view: { sun: v.sun, star: starColour(w.star), thick: w.air, haze: 0.13, cloud: 0.28, ...(w.snow > 0.4 ? { snow: 0.5 } : {}), auto: 1, ...v.light } };
  const r = stage(set), V = r.view as Record<string, number | number[]>, e = V.eye as Vector3, az = v.to[0] * Math.PI / 180, half = v.fov * Math.PI / 360, cast: Spotted[] = [], tilt = v.to[1] * Math.PI / 180, up = Math.atan(Math.tan(half) * 0.625), seen: [number, number] = v.pose ? [-1.5, 1.5] : [tilt - up * 0.93, tilt + up * 0.96];
  for (let h = 0; h < v.herds; h++) { const c = P.herd[(h + +(over.who ?? v.who ?? 0)) % P.herd.length]; if (!c) continue; const far = 0.60 * crown(c) / (Math.tan(half) * 0.625) + 0.4 * back(c).long, got = party(w, site, r.stems, c, e, az, half * (v.pose ? 0.6 : 1), v.pose ? [far, far * 1.7] : v.band, v.most, h + 1, cast, undefined, seen, v.pose ? 0.85 * back(c).long : 0); if (v.pose && got[0]) { got[0].doing = c.sort === 'beast' ? 'alert' : 'stand'; got[0].head = az + Math.PI / 2 * (w.seed % 2 ? 1 : -1) + (w.seed % 2 ? 0.45 : -0.45); got.slice(1).forEach((a, i) => { a.doing = i % 2 ? 'look' : 'graze'; a.head += 0.9; }); } cast.push(...got); } if (v.walkers) P.walkers.forEach((c, h) => cast.push(...party(w, site, r.stems, c, e, az, half, [v.band[0] * 0.8, v.band[1] * 0.8], v.walkers!, h + 11, cast, undefined, seen))); if (v.flyers && P.flyers[0]) cast.push(...aloft(w, site, P.flyers[0], e, az, half, v.flyers, 21));
  if (over.go) cast.forEach((a, i) => { if (a.up) return; a.doing = a.c.sort === 'beast' ? 'go:' + (0.36 * Math.sqrt(9.81 * w.g * a.c.body.h!) * +over.go!).toFixed(2) : 'walk'; a.head = az + Math.PI / 2 * (w.seed % 2 ? 1 : -1) + 0.25 * Math.sin(i * 2.4); });
  if (drowned(site, r.stems)) broken('trees stand in the water');
  if (v.lens && cast[0]) { const a = cast[0], L = back(a.c).up, z = site.at(a.x, a.y).z + crown(a.c) * 0.54; V.look = [a.x + 0.25 * L * Math.cos(a.head), a.y + 0.25 * L * Math.sin(a.head), z]; V.lens = v.lens; V.focus = Math.hypot(a.x - e[0], a.y - e[1], z - e[2]); }
  return { r, view: V, cast, site, rel };
}

export function build(wn: string, vn: string, over: Record<string, string> = {}): Built {
  const { r, view, cast, site, rel } = compose(wn, vn, over, scene), bump = relief(rel);
  return { scene: r.scene, view, cast, height: (x, y) => site.at(x, y).z + bump(x, y) };
}

export function cameraOf(world: string, name: string) {
  return compose(world, name, {}, camera).view;
}
