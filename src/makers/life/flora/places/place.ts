// source: cloud/living-places adea8756b, photoreal/tools/objects/living-ground/place.ts
// Where things grow. Every place answers from the maps and a seed alone: candidates on a jittered lattice, the fitter and larger one keeps the ground, small ones live in what is left.
import * as det from '../../../../core/math/det';
import { Rand, TAU, UNIT, type Vector3, hash4, mix, noise, sat, smooth, unit, Mesh, Scene, type Affine, along } from '../growth/kit';
import { ledger } from '../../../../core/memory/ledger';
import { stand } from '../forest/index';
import { type Place, type Skel, type Species, growing } from '../growth/grow';
import { atOnce } from '../../../cosmos/galaxy/slices';
import { BUSHES, SPECIES } from '../growth/species';
import { type Look, ready } from '../growth/tree';
import type { WindAt } from '../growth/sway';
import { type Make, PLANTS, litter, plant } from '../herbs/plants';
import { fieldStones } from './stones';
import { HERB_WANTS } from '../herbs/index';
import { keeping, spell } from './keep';

type Metres = number;
type Celsius = number;
type UnitShare = number;
export interface Spot {
  z: Metres;
  gx: number;
  gy: number;
  T: Celsius;
  wet: UnitShare;
  soil: UnitShare;
}
export interface Site {
  at(x: Metres, y: Metres): Spot;
  cover: UnitShare;
  land?: (x: Metres, y: Metres) => UnitShare;
  seed: number;
  water?: Metres;
  snags?: UnitShare;
  browse?: Metres;
}
export function life(s: { S: Species; id: number; age: number; T: number; wet: number; bush: boolean; snag?: boolean }, browse = 0): Partial<Place> { const u = (k: number) => ((s.id >>> k) & 255) / 255, tree = !s.bush && s.S.form !== 'column' && s.S.form !== 'fork', humid = smooth(0.62, 0.9, s.wet), warm = smooth(13, 21, s.T); if (s.snag && s.S.form !== 'palm' && tree) return { snag: true }; if (!tree) return {}; const o: Partial<Place> = { storm: s.age > 0.5 ? det.whole(u(5), 2) * 0.9 : 0, dieback: s.age > 0.9 && u(11) > 0.55 ? 0.7 * u(2) : 0.12 * u(2) }; if (browse) o.browse = browse; if (s.S.form === 'crown' && s.T > 5 && s.wet > 0.42 && s.T < 21 && u(17) > 0.68) o.ivy = 0.25 + 0.75 * u(8); if (humid > 0.05 && s.S.form !== 'palm') { o.epi = humid * (warm > 0.5 ? 0.55 : 0.8) * (0.3 + 0.7 * u(14)); o.T = Math.round(s.T); } if (warm * humid > 0.3 && s.S.form === 'crown') o.liana = humid * u(20); return o; }
export interface Stem { x: number; y: number; z: number; S: Species; age: number; crowd: number; side: Vector3; lean: number; yaw: number; id: number; R: number; bush: boolean; T: number; wet: number; snag?: boolean }
const u01 = (i: number, j: number, k: number, s: number) => hash4(i, j, k, s) / 4294967296, bell = (x: number) => det.exp(-0.5 * x * x);
export const suits = (S: Species, p: Spot): number => bell((p.T - S.niche.T) / S.niche.dT) * bell((p.wet - S.niche.wet) / S.niche.dw) * smooth(1.3, 0.5, det.hypot(p.gx, p.gy)) * smooth(0, 0.25, p.soil);
// source: cloud/alien-lands
export function wood(
  site: Site,
  kinds: string[],
  x0: Metres,
  y0: Metres,
  x1: Metres,
  y1: Metres,
  o: {
    large?: boolean;
    least?: Metres;
    seen?: (x: Metres, y: Metres) => boolean;
    bushes?: string[];
    dense?: number;
    young?: number;
    bushy?: number;
    about?: [Metres, Metres, Metres];
  } = {},
): Stem[] {
  const seed = site.seed, out: Stem[] = [], K = kinds.map(k => SPECIES[k]!), dens = (x: number, y: number, p: Spot) => stand(site.cover * (site.land?.(x, y) ?? 1) * (o.dense ?? 1) * smooth(0.02, 0.2, p.soil) * (site.water !== undefined ? smooth(-0.35, 0.15, p.z - site.water) : 1), x, y, det.hypot(p.gx, p.gy), seed + 40, 1);
  const pick = (x: number, y: number, p: Spot, shade: number, r: number): { S: Species; w: number } | null => { let t = 0; const w = K.map((S, q) => { const v = suits(S, p) * (0.12 + smooth(-0.35, 0.5, noise(x / 65 + q * 17, y / 65, q * 3.3, seed) + 0.5 * noise(x / 19, y / 19 + q * 11, q, seed))) * mix(1, sat(S.niche.shade * 1.6 - 0.15), shade); t += v; return v; }); if (t < 0.02) return null; r *= t; for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r <= 0) return { S: K[i]!, w: w[i]! }; } return { S: K[K.length - 1]!, w: 0.1 }; };
  const big = Math.max(...K.map(S => S.R)), CL = [{ d: big * 1.12, age: [0.75, 1.15], p: 0.92, k: 1 }, { d: big * 0.62, age: [0.28, 0.6], p: 0.55, k: 0.9 }, { d: Math.max(1.6, big * 0.28), age: [0.05, 0.2], p: 0.4, k: 0.7 }];
  const cells = new Map<string, Stem[]>(), G = big * 1.2;
  const near = (x: number, y: number, f: (s: Stem) => void) => {
    const a = Math.floor(x / G), b = Math.floor(y / G);
    for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) for (const s of cells.get(`${a + i},${b + j}`) ?? []) f(s);
  };
  CL.forEach((c, q) => { if (q === 2 && o.large || o.least && q && c.d < o.least) return; const i0 = Math.floor((x0 - big) / c.d), i1 = Math.ceil((x1 + big) / c.d), j0 = Math.floor((y0 - big) / c.d), j1 = Math.ceil((y1 + big) / c.d), cand: { s: Stem; rank: number }[] = [];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const x = (i + u01(i, j, 1 + 9 * q, seed)) * c.d, y = (j + u01(i, j, 2 + 9 * q, seed)) * c.d; if (o.seen && !o.seen(x, y)) continue; const p = site.at(x, y), D = dens(x, y, p); if (u01(i, j, 3 + 9 * q, seed) > (q ? c.p * (o.young ?? 1) * (0.10 + 0.9 * sat(3.2 * D * (1.25 - D))) : c.p) * det.pow(smooth(0.02, 0.5, D), (q ? 0.6 : 1.1))) continue; const s = pick(x, y, p, q ? D * 0.85 : 0, u01(i, j, 4 + 9 * q, seed)); if (!s) continue; const e = 6, close = !o.about || det.hypot(x - o.about[0], y - o.about[1]) < o.about[2], gx = !close ? 0 : dens(x + e, y, site.at(x + e, y)) - dens(x - e, y, site.at(x - e, y)), gy = !close ? 0 : dens(x, y + e, site.at(x, y + e)) - dens(x, y - e, site.at(x, y - e)), g = det.hypot(gx, gy), age = mix(c.age[0]!, c.age[1]!, u01(i, j, 5 + 9 * q, seed)) * (1 + 0.28 * noise(x / 90, y / 90, 6.6, seed)) * mix(0.75, 1, smooth(0.1, 0.6, D)); cand.push({ rank: age * (0.6 + 0.6 * u01(i, j, 6 + 9 * q, seed)) * (0.5 + s.w), s: { x, y, z: p.z, S: s.S, age, crowd: sat(smooth(0.35, 0.95, D) * (q === 2 ? 0.7 : 1)), side: g > 0.02 ? [-gx / g, -gy / g, 0] : [0, 0, 0], lean: sat(g * 1.6), T: p.T, wet: p.wet, snag: q < 2 && u01(i, j, 151 + q, seed) < (site.snags ?? 0.05), yaw: u01(i, j, 7 + 9 * q, seed) * TAU, id: hash4(i, j, 8 + 9 * q, seed), R: s.S.R * Math.min(1, det.pow(age, 0.7)) * (1 - 0.45 * smooth(0.35, 0.95, D)), bush: false } }); }
    cand.sort((a, b) => b.rank - a.rank); for (const { s } of cand) { let ok = true; near(s.x, s.y, t => { const d = det.hypot(t.x - s.x, t.y - s.y); if (d < (q === 0 ? 0.80 * (s.R + t.R) : q === 1 ? 0.45 * (s.R + t.R) : 0.35 + 0.18 * t.R)) ok = false; }); if (!ok) continue; const k = `${Math.floor(s.x / G)},${Math.floor(s.y / G)}`, l = cells.get(k); if (l) l.push(s); else cells.set(k, [s]); if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s); } });
  for (const [bi, b] of (o.bushes ?? []).entries()) { const S = BUSHES[b] ?? SPECIES[b]!, d = S.R * 2.6; for (let j = Math.floor(y0 / d); j < y1 / d; j++) for (let i = Math.floor(x0 / d); i < x1 / d; i++) { const x = (i + u01(i, j, 61 + bi, seed)) * d, y = (j + u01(i, j, 71 + bi, seed)) * d, p = site.at(x, y), D = dens(x, y, p); let light = 1; near(x, y, t => { if (det.hypot(t.x - x, t.y - y) < t.R * 0.9) light *= 0.6; }); const edge = det.exp(-(det.whole(((D - 0.35) / 0.25), 2))); if (site.water !== undefined && p.z < site.water + 0.2) continue; if (u01(i, j, 81 + bi, seed) > suits(S, p) * mix(light, 0.35 + 0.65 * light, S.niche.shade) * (0.18 + 0.75 * edge) * smooth(-0.1, 0.5, noise(x / 14, y / 14, bi * 7, seed)) * 1.6 * (o.bushy ?? 1)) continue; const age = 0.3 + 0.8 * u01(i, j, 91 + bi, seed); out.push({ x, y, z: p.z, S, age, crowd: 0, side: [0, 0, 0], lean: 0, T: p.T, wet: p.wet, yaw: u01(i, j, 95 + bi, seed) * TAU, id: hash4(i, j, 99 + bi, seed), R: S.R * det.pow(age, 0.7), bush: true }); } }
  return out;
}
// source: measured in a rainforest arrival, some 200 bytes for each node of a skeleton
const memo = ledger.map<string, Skel>('skeletons of trees', K => 200 * K.P.length);
export const grown = (S: Species, E: Place): Skel => atOnce(growingKept(S, E));
export function* growingKept(S: Species, E: Place): Generator<undefined, Skel> { const k = S.name + JSON.stringify(E); let K = memo.get(k); if (!K) { K = yield* keeping('skel2' + spell(S) + spell(E), function* () { const G = yield* growing(S, E); return { ...G, n: G.n } as Skel;   }); memo.set(k, K); } return K; }
export interface Draw {
  eye: Vector3;
  near?: [Metres, Metres, Metres, Metres?];
  look?: Look;
  looks?: (s: Stem) => Look;
  place?: Partial<Place>;
  fine?: Metres;
  blend?: boolean;
  browse?: Metres;
  wind?: { at: WindAt; t: number };
}
// source: cloud/buildings 18d744f11 living-ground/place.ts
export function treeDistanceM(s: Stem, distanceM: Metres, horizontalM: Metres, blend = false): Metres {
  const edge = blend || s.bush ? 1 : sat(1 - 0.7 * s.R / Math.max(1, horizontalM)) + 0.02;
  return distanceM * edge * (s.bush ? 2.2 : 1) * (0.86 + 0.28 * ((s.id >>> 3) & 255) / 255);
}
export function sharedForm(s: Pick<Stem, 'S' | 'bush' | 'id' | 'age' | 'crowd' | 'T' | 'wet' | 'snag'>, L: number, o: Pick<Draw, 'browse' | 'blend' | 'place'>) {
  const ag = s.bush ? 1 : Math.min(3, Math.floor(s.age * 3.2)), cr = s.crowd > 0.45 ? 1 : 0, dead = !!life(s, o.browse).snag, v = s.id % (s.bush ? 2 : L >= 3 || o.blend ? 4 : 3), mid = s.bush ? 0.8 : [0.12, 0.45, 0.8, 1.05][ag]!, E: Place = { age: mid, seed: v * 37 + ag + 5, crowd: cr * 0.8, ...(dead ? { snag: true } : ag > 1 && !s.bush ? life({ S: s.S, id: Math.imul(v * 7 + ag, 0x9E3779B1) >>> 0, age: mid, T: s.T, wet: Math.round(s.wet * 5) / 5, bush: false }, o.browse) : {}), ...(o.place ?? {}) }, f = Math.max(0.8, Math.min(1.25, det.pow((s.age / mid), 0.4)));
  const far = dead ? 24 + ag : s.bush ? v : ag * 6 + cr * 3 + v;
  return { ag, cr, dead, v, E, f, far };
}
export const WANTS: Record<string, {
  n: number;
  wet: [UnitShare, UnitShare];
  light: [UnitShare, UnitShare];
  T: [Celsius, Celsius];
  patch: Metres;
  s?: number;
}> = {
  lawn: { n: 26, wet: [0.5, 0.22], light: [1, 0.35], T: [11, 7], patch: 3, s: 1.2 }, fescue: { n: 20, wet: [0.36, 0.17], light: [1, 0.45], T: [10, 8], patch: 2.5 }, meadow: { n: 22, wet: [0.52, 0.18], light: [1, 0.35], T: [12, 7], patch: 5 }, tussock: { n: 1.4, wet: [0.72, 0.2], light: [0.9, 0.4], T: [8, 7], patch: 4 }, feathergrass: { n: 7, wet: [0.2, 0.09], light: [1, 0.3], T: [21, 9], patch: 5, s: 1.25 }, sedge: { n: 3, wet: [0.84, 0.10], light: [0.8, 0.45], T: [12, 9], patch: 4 },
  reed: { n: 7, wet: [1.0, 0.06], light: [1, 0.35], T: [13, 9], patch: 9 }, cattail: { n: 1.4, wet: [0.99, 0.05], light: [1, 0.3], T: [14, 8], patch: 6 }, bracken: { n: 2.4, wet: [0.5, 0.15], light: [0.45, 0.25], T: [10, 6], patch: 11 }, fern: { n: 1.6, wet: [0.72, 0.17], light: [0.12, 0.28], T: [12, 6], patch: 6 }, moss: { n: 9, wet: [0.7, 0.2], light: [0.05, 0.3], T: [8, 8], patch: 2, s: 1.1 }, heather: { n: 7, wet: [0.36, 0.15], light: [1, 0.3], T: [6, 4], patch: 9 },
  daisy: { n: 1.8, wet: [0.5, 0.16], light: [1, 0.25], T: [12, 6], patch: 3 }, poppy: { n: 1.6, wet: [0.42, 0.1], light: [1, 0.2], T: [14, 5], patch: 4 }, buttercup: { n: 2.4, wet: [0.6, 0.14], light: [1, 0.3], T: [11, 6], patch: 4 }, bluebell: { n: 9, wet: [0.55, 0.16], light: [0.35, 0.42], T: [10, 3.5], patch: 16 }, parsley: { n: 0.7, wet: [0.58, 0.14], light: [0.75, 0.3], T: [11, 6], patch: 5 }, lupin: { n: 0.8, wet: [0.5, 0.15], light: [0.9, 0.25], T: [8, 6], patch: 5 }, clover: { n: 3.2, wet: [0.5, 0.15], light: [1, 0.3], T: [12, 6], patch: 3 }, dandelion: { n: 0.8, wet: [0.5, 0.2], light: [1, 0.3], T: [12, 7], patch: 4 }, thistle: { n: 0.10, wet: [0.42, 0.15], light: [1, 0.25], T: [13, 7], patch: 6 },
  'dusk-fern': { n: 0.5, wet: [0.58, 0.18], light: [0.6, 0.5], T: [12, 9], patch: 7 }, lichen: { n: 3, wet: [0.45, 0.3], light: [0.9, 0.5], T: [8, 10], patch: 3 },
  bramble: { n: 0.35, wet: [0.5, 0.18], light: [0.5, 0.25], T: [11, 5], patch: 8 }, nettle: { n: 0.9, wet: [0.62, 0.12], light: [0.55, 0.3], T: [11, 5], patch: 5 }, agave: { n: 0.035, wet: [0.13, 0.05], light: [1, 0.25], T: [20, 6], patch: 12 }, stonecrop: { n: 0.12, wet: [0.18, 0.08], light: [1, 0.3], T: [16, 8], patch: 4 }, barrel: { n: 0.018, wet: [0.10, 0.05], light: [1, 0.25], T: [21, 5], patch: 15 }, toadstool: { n: 0.10, wet: [0.68, 0.15], light: [0.05, 0.25], T: [9, 5], patch: 3 }, seedling: { n: 0.7, wet: [0.55, 0.2], light: [0.35, 0.3], T: [11, 7], patch: 4 }, twigs: { n: 1.3, wet: [0.5, 0.5], light: [0.0, 0.32], T: [12, 14], patch: 3 },
};
Object.assign(WANTS, HERB_WANTS, { fireweed: { n: 1.6, wet: [0.42, 0.22], light: [1, 0.42], T: [5, 8], patch: 8 } });
PLANTS.fireweed = PLANTS.loosestrife!;
// source: OURS, a place chooses among these and no others; adopt() adds the herbs of alien worlds as they are opened
export const EARTH_HERBS: readonly string[] = Object.keys(WANTS).sort();
export function adopt(name: string, make: Make, want: (typeof WANTS)[string]): void { PLANTS[name] = make; WANTS[name] = want; }
export const wants = (name: string): (typeof WANTS)[string] => WANTS[name]!;
export const shadeRadiusM = (radiusM: Metres): Metres => radiusM * 1.02;
export function shade(stems: Stem[], x0: number, y0: number, n: number): (x: number, y: number) => number { const g = new Float32Array(n * n).fill(1); for (const s of stems) { const R = shadeRadiusM(s.R), t = s.bush ? 0.5 : 0.30; for (let j = Math.floor(s.y - R - y0); j <= s.y + R - y0; j++) for (let i = Math.floor(s.x - R - x0); i <= s.x + R - x0; i++) { if (i < 0 || j < 0 || i >= n || j >= n) continue; const d = det.hypot(i + 0.5 + x0 - s.x, j + 0.5 + y0 - s.y) / R; if (d < 1) g[j * n + i]! *= mix(1, t, smooth(1, 0.6, d) * sat(s.S.lai / 4)); } } return (x, y) => { const i = Math.floor(x - x0), j = Math.floor(y - y0); return i < 0 || j < 0 || i >= n || j >= n ? 1 : g[j * n + i]!; }; }
export interface Floor {
  eye: Vector3;
  reach?: Metres;
  kinds: string[];
  light: (x: Metres, y: Metres) => UnitShare;
  look?: Look;
  more?: number;
  much?: Record<string, number>;
  clear?: Metres;
  appear?: UnitShare;
  sway?: (x: Metres, y: Metres, h: Metres) => [number, number];
  cone?: { dir: Vector3; cos: number };
  blend?: boolean;
}
export function floor(sc: Scene, site: Site, o: Floor): Map<string, number> {
  const out = new Map<string, number>(), reach = o.reach ?? 90, bands: [number, number, number][] = [[0, 9, 1], [9, 26, 2], [26, 60, 4], [60, reach, 7]], look: Look = { star: o.look?.star, autumn: Math.min(o.look?.autumn ?? 0, 0.55), ...(o.look?.turf ? { turf: o.look.turf } : {}) };
  o.kinds.forEach((name, q) => { const W = WANTS[name]!, few = W.n < 1.2; for (const [r0, r1, f] of bands) { const rim = Math.min(r1, reach); if (rim <= r0) continue; const thin = few ? 1 : f, size = few ? 1 : Math.min(2.4, det.pow(f, 0.55)), n = W.n * (o.more ?? 1) * (o.much?.[name] ?? 1) / (few ? 1 : size * size), d = 1 / Math.sqrt(n * 1.6), i0 = Math.floor((o.eye[0] - rim * 1.15) / d), i1 = Math.ceil((o.eye[0] + rim * 1.15) / d), j0 = Math.floor((o.eye[1] - rim * 1.15) / d), j1 = Math.ceil((o.eye[1] + rim * 1.15) / d);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const h = hash4(i, j, 300 + q * 7 + f, site.seed), x = (i + 1.2 * ((h & 1023) / 1023 - 0.5)) * d, y = (j + 1.2 * (((h >>> 10) & 1023) / 1023 - 0.5)) * d, ex = x - o.eye[0], ey = y - o.eye[1], r = det.hypot(ex, ey); const wd = o.blend ? 0.14 : 0, s0 = r0 ? sat((r / r0 - 1 + wd) / (2 * wd + 1e-9)) : 1, s1 = sat((r / rim - 1 + wd) / (2 * wd + 1e-9)); if (s0 <= 0 || s1 >= 1 || r < (o.clear ?? 0) * (W.n > 20 ? 0.6 : 1)) continue; const share: [number, number] = [0, 1]; if (wd) { if (s0 < 1) share[0] = 1 - s0; else if (s1 > 0) share[1] = 1 - s1; } if (o.appear !== undefined && o.appear < 1) { share[0] *= o.appear; share[1] *= o.appear; } if (o.cone && r > 3 && (ex * o.cone.dir[0] + ey * o.cone.dir[1]) / r < o.cone.cos) continue; const p = site.at(x, y); if (site.water !== undefined && p.z < site.water - 0.02 && W.wet[0] < 0.97) continue; if (site.water !== undefined && p.z < site.water - (name === 'water-lily' ? 1.3 : 0.7)) continue; if (name === 'water-lily') { if (site.water === undefined || p.z > site.water - 0.12) continue; p.z = site.water; p.gx = p.gy = 0; } const l = o.light(x, y), sl = det.hypot(p.gx, p.gy), u = hash4(j, i, 301 + q * 7 + f, site.seed), k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((l - W.light[0]) / W.light[1]) * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.22, p.soil) * smooth(1.6, 0.8, sl), pt = smooth(-0.25, 0.4, noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, site.seed + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, site.seed + 6)); if ((u & 65535) / 65535 > 0.625 * 1.6 * k * (0.12 + 0.88 * pt) * smooth(reach, 0.5 * reach, r)) continue;
      const s = size * (W.s ?? 1) * (0.7 + 0.6 * ((u >>> 16) & 255) / 255) * (0.6 + 0.4 * smooth(0.05, 0.5, k)), a = (u >>> 8 & 4095) / 4095 * TAU, id = plant(sc, name, h >>> 21 & 3, few ? (f > 2 ? 2 : 1) : thin > 4 ? 4 : thin, look), nz = 1 / Math.sqrt(1 + sl * sl), up = unit([-p.gx * nz * 0.5, -p.gy * nz * 0.5, 1]), b = along(up, [det.cos(a), det.sin(a), 0], [x, y, p.z - 0.004], s); if (o.sway) { const w = o.sway(x, y, 0.5 * s); b[2]! += w[0] * s; b[6]! += w[1] * s; b[10]! *= Math.sqrt(Math.max(0.1, 1 - w[0] * w[0] - w[1] * w[1])); } const t = 0.86 + 0.28 * ((h >>> 23) & 255) / 255, y2 = noise(x / 6, y / 6, 3, 77); sc.put(id, b, [t * (1 + 0.14 * y2), t, t * (1 - 0.1 * y2)], share); out.set(name, (out.get(name) ?? 0) + 1); } } });
  return out;
}
export function lying(sc: Scene, site: Site, stems: Stem[], o: { eye: Vector3; reach?: number; stones?: number; litter?: number; look?: Look; col?: Vector3; appear?: number }): void { const seen: [number, number] = [0, o.appear ?? 1];
  const reach = o.reach ?? 30, seed = site.seed, e = o.eye, light = shade(stems, e[0] - reach - 5, e[1] - reach - 5, Math.ceil(2 * reach + 10)), rest = (x: number, y: number, a: number, s: number, dz = 0): Affine => { const p = site.at(x, y), up = unit([-p.gx, -p.gy, 1]); return along(up, [det.cos(a), det.sin(a), 0], [x, y, p.z + dz], s); };
  if ((o.litter ?? 1) > 0 && stems.length) { const by = new Map<string, { S: Species; id: number[] }>(), around = stems.filter(s => !s.bush && det.hypot(s.x - e[0], s.y - e[1]) < reach + 45); for (let j = Math.floor(e[1] - reach); j < e[1] + reach; j++) for (let i = Math.floor(e[0] - reach); i < e[0] + reach; i++) { const r = det.hypot(i - e[0], j - e[1]); if (r > reach) continue; const l = light(i, j); if (l > 0.92 - 0.3 * u01(i, j, 5, seed) && (o.litter ?? 1) < 2) continue; let best: Stem | null = null, bd = 1e9; for (const s of around) { const d = det.hypot(s.x - i, s.y - j) / (s.R + 1) * (0.7 + 0.6 * u01(i, j, s.id & 255, seed)); if (d < bd) { bd = d; best = s; } } if (!best || (bd > 1.5 && (o.litter ?? 1) < 2)) continue; const S = best.S, L: Look = { ...o.look, autumn: S.evergreen ? 0 : 0.85 }, k2: Look = { ...o.look, autumn: S.evergreen ? 0 : Math.max(0.6, o.look?.autumn ?? 0) }; let b = by.get(S.name); if (!b) { const kA = ready(sc, S, { star: L.star, autumn: 0.92, skin: 4 }), kB = ready(sc, S, { star: k2.star, autumn: 0.68, skin: 4 }), m = S.evergreen ? [kA.dry] : [kA.leaf, kA.dry, kA.dry, (o.look?.autumn ?? 0) > 0.3 ? kB.leaf : kA.dry], c = S.leaf.shape === 'needle' ? 3000 : Math.min(900, Math.round(1.25 / Math.max(0.0009, det.whole(Math.min(S.leaf.L, 0.2), 2) * (S.leaf.shape === 'fan' ? 0.75 : S.leaf.W / S.leaf.L * 0.7)))); b = { S, id: [0, 1, 2].map(q => litter(sc, S.leaf, m, q, c, 1.5)) }; by.set(S.name, b); } sc.put(b.id[hash4(i, j, 3, seed) % 3]!, rest(i + u01(i, j, 11, seed), j + u01(i, j, 12, seed), u01(i, j, 13, seed) * TAU, 1), [1, 1, 1], seen); } }
  const placeStone = fieldStones(sc, o.col, seed => u01(0, 0, 26, seed));
  const dn = o.stones ?? 0.5; for (const [sz, dd] of [[1.1, 9], [0.45, 3.2], [0.17, 1.1], [0.06, 0.45]] as const) { const rr = sz < 0.1 ? Math.min(reach, 10) : sz < 0.3 ? reach : reach * 3; for (let j = Math.floor((e[1] - rr) / dd); j < (e[1] + rr) / dd; j++) for (let i = Math.floor((e[0] - rr) / dd); i < (e[0] + rr) / dd; i++) { const u = u01(i, j, 21 + sz * 100 | 0, seed), x = (i + u01(i, j, 22, seed + sz * 100 | 0)) * dd, y = (j + u01(i, j, 23, seed + sz * 100 | 0)) * dd, p = site.at(x, y), sl = det.hypot(p.gx, p.gy); if (u > dn * (0.12 + 0.8 * smooth(0.5, 0.05, p.soil) + 0.5 * smooth(0.25, 0.7, sl)) * smooth(-0.3, 0.5, noise(x / 11, y / 11, sz * 9, seed))) continue; if (det.hypot(x - e[0], y - e[1]) < sz + 0.4) continue; const s = sz * (0.55 + 0.9 * det.whole(u01(i, j, 24, seed), 2)); sc.put(placeStone(hash4(i, j, 25, seed)), rest(x, y, u01(i, j, 27, seed) * TAU, s, s * 0.02), [1, 1, 1], seen); } }
  let logs = 0; for (const s of stems) { if (s.bush || logs > 12 || (s.id >>> 11) % 9 !== 0 || det.hypot(s.x - e[0], s.y - e[1]) > reach + 10 || s.S.form !== 'crown' && s.S.form !== 'whorl') continue; logs++; const a = s.yaw * 3, x = s.x + det.cos(a) * s.R * 0.6, y = s.y + det.sin(a) * s.R * 0.6; log(sc, site, s.S, x, y, a + 1, s.S.D * (0.22 + 0.4 * ((s.id >>> 5) & 15) / 15), 2.5 + ((s.id >>> 9) & 7), s.id, o.look); }
}
export function log(sc: Scene, site: Site, S: Species, x: number, y: number, a: number, r: number, L: number, id: number, look?: Look, shelves = true): void { const k = ready(sc, { ...S, bark: { ...S.bark, moss: 0.62 } }, { star: look?.star, skin: 512, bare: 0.999 }), M = new Mesh(), R = new Rand(id), n = 40, sd = Math.max(14, Math.round(r * 160)), reps = Math.max(1, Math.round(TAU * r / S.bark.cell)); let prev = -1; const end = sc.material('endgrain', () => ({ kind: 4, refl: [0.16, 0.115, 0.075], rough: 0.9 })); for (let i = 0; i <= n; i++) { const t = i / n, px = x + det.cos(a) * L * (t - 0.5), py = y + det.sin(a) * L * (t - 0.5), z = site.at(px, py).z + r * 0.62, rr = r * (1 - 0.3 * t), b = M.nv, v = L * t / S.bark.cell; for (let q = 0; q <= sd; q++) { const w = TAU * (q % sd) / sd, h = (k.read(reps * q / sd, v) - 0.5) * S.bark.depth, nn: Vector3 = [-det.sin(a) * det.cos(w), det.cos(a) * det.cos(w), det.sin(w)], g = rr * (1 + 0.05 * noise(t * 5, w, id % 97, 3)) + h; M.vert([px + nn[0] * g + (i === 0 || i === n ? det.cos(a) * 0.12 * r * noise(w * 2, i, 3, 5) : 0), py + nn[1] * g, z + nn[2] * g], nn, reps * q / sd, v, [1, 1, 1], 0.8); } if (prev >= 0) for (let q = 0; q < sd; q++) { M.tri(prev + q, prev + q + 1, b + q + 1, k.bark); M.tri(prev + q, b + q + 1, b + q, k.bark); } if (i === 0 || i === n) { const e = i ? 1 : -1, c = M.vert([px, py, z], [e * det.cos(a), e * det.sin(a), 0], 0, 0); for (let q = 0; q < sd; q++) { const A = M.at(b + q), B = M.at(b + q + 1), nv: Vector3 = [e * det.cos(a), e * det.sin(a), 0]; M.tri(c, M.vert(A, nv, 0, 0), M.vert(B, nv, 0, 0), end); } } prev = b; } sc.put(sc.single(M), UNIT);
  if (shelves) for (let i = 0; i < 9; i++) if (R.u() < 0.75) { const t = 0.88 * (R.u() - 0.5), sd = i % 2 ? 1 : -1, px = x + det.cos(a) * L * t, py = y + det.sin(a) * L * t, rr = r * (1 - 0.3 * (t + 0.5)), e = 0.15 + 0.55 * R.u(), n0 = unit([-det.sin(a) * sd * det.cos(e), det.cos(a) * sd * det.cos(e), det.sin(e)]), yv: Vector3 = [det.sin(a) * sd, -det.cos(a) * sd, 0], c: Vector3 = [px, py, site.at(px, py).z + r * 0.62]; sc.put(plant(sc, 'bracket', i % 4), [det.cos(a) * sd, yv[0], 0, c[0] + n0[0] * rr * 0.95, det.sin(a) * sd, yv[1], 0, c[1] + n0[1] * rr * 0.95, 0, 0, 1, c[2] + n0[2] * rr * 0.95].map((v, q) => q % 4 === 3 ? v : v * 1.1)); }
  for (let i = 0; i < 7; i++) { const t = 0.9 * (R.u() - 0.5), px = x + det.cos(a) * L * t, py = y + det.sin(a) * L * t; sc.put(plant(sc, i % 2 ? 'feather-moss' : 'moss', i % 4), along([0, 0, 1], [det.cos(a + i), det.sin(a + i), 0], [px, py, site.at(px, py).z + r * 0.62 + r * (1 - 0.3 * (t + 0.5)) * 0.98], Math.min(1, r * 5))); } }
export const thick = (site: Site, x: number, y: number, p: Spot, fp = 1): number => stand(site.cover * (site.land?.(x, y) ?? 1) * smooth(0.02, 0.2, p.soil) * (site.water !== undefined ? smooth(-0.35, 0.15, p.z - site.water) : 1), x, y, det.hypot(p.gx, p.gy), site.seed + 40, fp);
