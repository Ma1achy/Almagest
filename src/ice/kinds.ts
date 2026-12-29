/** What a planet's rings are made of close by, and how it moves: swarm.py and swarmviews.py (`Place`) of cloud/rings-ice-2. Metres, seconds; x outward, y along the orbit, z to the pole. */
import { Dice } from '../photometric/body/giants/dice';

/** rmax: largest piece; q: law of sizes; ncl: classes, each half the size of the last; sig, sigz: swing in and through the plane (rms); wake: strength of the ropes, lam: from one to the next; pile: share of the smaller pieces stuck to larger ones; spin: turns an orbit of the largest; wear: 0 a fresh break to 1 rounded; frost: grains lying on it; rock: 1 rock; clear: clean ice in fresh faces; dirt: unevenness; ell: how far light creeps; trans: light let through a thin edge; eta: mean outline over that of its ball, by rays. */
interface Pieces { rmax: number; q: number; ncl: number; sig: number; sigz: number; wake: number; lam: number; pile: number; spin: number; wear: number; frost: number; rock: 0 | 1; clear: number; dirt: number; ell: number; trans: number; eta: number }
export type IceKind = 'A' | 'B' | 'C' | 'CD' | 'uranus' | 'rock' | 'young';
export const ICE: Readonly<Record<IceKind, Pieces>> = {
  A: { rmax: 5, q: 2.9, ncl: 5, sig: 3.2, sigz: 2.6, wake: .70, lam: 55, pile: .74, spin: .9, wear: .42, frost: .55, rock: 0, clear: .15, dirt: .38, ell: .035, trans: .5, eta: .535917 },
  B: { rmax: 3.5, q: 2.9, ncl: 5, sig: 3, sigz: 4.2, wake: .38, lam: 46, pile: .68, spin: .9, wear: .50, frost: .62, rock: 0, clear: .12, dirt: .32, ell: .04, trans: .5, eta: .532892 },
  C: { rmax: 4, q: 3.1, ncl: 9, sig: 2.6, sigz: 2.2, wake: 0, lam: 50, pile: .45, spin: .9, wear: .55, frost: .35, rock: 0, clear: .05, dirt: .55, ell: .012, trans: .3, eta: .530225 },
  CD: { rmax: 5, q: 2.8, ncl: 8, sig: 3, sigz: 2.4, wake: .12, lam: 50, pile: .50, spin: .9, wear: .50, frost: .40, rock: 0, clear: .06, dirt: .50, ell: .016, trans: .35, eta: .532892 },
  uranus: { rmax: 5, q: 2.9, ncl: 5, sig: 2.6, sigz: 3.6, wake: .40, lam: 40, pile: .5, spin: .9, wear: .55, frost: .35, rock: 0, clear: 0, dirt: .10, ell: .002, trans: 0, eta: .530225 },
  rock: { rmax: 4, q: 2.9, ncl: 6, sig: 2.6, sigz: 2.4, wake: .55, lam: 45, pile: .45, spin: 1, wear: .35, frost: .15, rock: 1, clear: 0, dirt: .16, ell: .001, trans: 0, eta: .547092 },
  young: { rmax: 8, q: 2.6, ncl: 7, sig: 4, sigz: 5, wake: .6, lam: 70, pile: .35, spin: 2.5, wear: .10, frost: .12, rock: 0, clear: .75, dirt: .14, ell: .12, trans: .8, eta: .5507 },
};
/** The planet: pull times mass (m3 s-2), bulge J2, radius (m). */
export interface About { gm: number; j2: number; radiusM: number }
/** Numbers of a ring as the core reads them (core/src/place.rs, Kind). `way`: 1 with the planet's turn, -1 against it. */
export function kindWords(k: IceKind, depth: number, a: About, r: number, way: 1 | -1 = 1, seed = 7, eta: number = ICE[k].eta): Float64Array<ArrayBuffer> {
  const p = ICE[k], n = Math.sqrt(a.gm / r ** 3), j = a.j2 * (a.radiusM / r) ** 2;
  return new Float64Array([depth, p.rmax, p.q, p.ncl, p.sig, p.sigz, p.wake, p.lam, n * (1 + .75 * j), 1 - 1.5 * j, 1 + 1.5 * j, way, p.pile, p.spin, seed, eta, p.wear, p.frost, p.rock, p.clear, 2.3, 0]);
}
/** What of it is wanted (core/src/lib.rs, want_of): the eye, its heading in the plane, half the angle kept past `near`, the angle of a pixel, how far; sizes in pixels at which a piece begins and is whole. */
export interface Wanted { eye: readonly [number, number, number]; heading: readonly [number, number]; half: number; near: number; pixel: number; far: number; fade: readonly [number, number] }
export const wantWords = (w: Wanted) => new Float64Array([...w.eye, ...w.heading, w.half < Math.PI ? Math.cos(Math.min(w.half, Math.PI)) : -2, w.near, w.pixel, w.far, ...w.fade]);
/** Layers drawn as pieces: under these nothing is seen from above, and a deeper pile would not fit into the ring's thickness. */
export const CAP = 2.4;
/** Ropes leave gaps: how much more ice is needed for the same mean open sky, by the ring's crowding in 24 even parts (`crowds`). */
export function filled(depth: number, crowds: readonly number[]): number {
  if (crowds.length < 2) return 1; const open = (f: number) => crowds.reduce((s, q) => s + Math.exp(-f * depth * q), 0) / crowds.length; let lo = 1, hi = 4, f = 1;
  for (let i = 0; i < 30; i++) { f = .5 * (lo + hi); if (open(f) > Math.exp(-depth)) lo = f; else hi = f; } return Math.min(f, 1.6);
}
/** The places at which the old maker asked how crowded it is. */
export function askedAt(): [x: Float64Array, y: Float64Array] { const g = new Dice(3), draw = () => Float64Array.from({ length: 12000 }, () => g.between(-3e3, 3e3)); return [draw(), draw()]; }
export const parts24 = (c: ArrayLike<number>): number[] => { const s = Float64Array.from(c).sort(); return Array.from({ length: 24 }, (_, i) => s[250 + 500 * i]!); };
/** Tint of one piece: paler than the ring, for light that goes from piece to piece deepens the colour; and in thin rings lighter, for rough bodies shade themselves. `share`: what the ring's stones send back, red, green, blue on a screen. */
export function pieceTint(k: IceKind, share: readonly [number, number, number]): [number, number, number] {
  const c = share.map(x => Math.min(Math.max(x, .003), .95)), y = .2126 * c[0]! + .7152 * c[1]! + .0722 * c[2]!, up = k === 'C' ? 1.3 : k === 'CD' ? 1.12 : 1; return c.map(x => Math.min((y + (x - y) * .8) * up, .95)) as [number, number, number];
}
