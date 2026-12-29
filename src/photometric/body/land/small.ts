/**
 * The shape of a small body from what made it: its size, what it is of, how fast it turns, and where it was born. No shape is chosen by hand and none has a name.
 *
 *   one piece    under some 200 m: a splinter of rock, about 2 : 1.4 : 1 as splinters are (Fujiwara 1978), with flat faces; it may turn as fast as it likes
 *   a heap       everything wider: loose pieces held by their pull. It cannot be longer than its turning allows
 *   a top        a heap of rock of some km that sunlight has spun up near to that limit: what was loose ran to its equator and lies there as a ridge
 *   two lobes    two that touched so softly that both stayed whole. Two bodies meet at least as fast as their own pull draws them together, a metre a second for a comet of some km and a
 *                hundred for a body of 180 km, which crushes both: so large ones hardly ever are. Of the comets seen close by spacecraft half are (Jutzi), of small asteroids one in seven
 *                (Safrit and others, who count seven in ten of the short-period comets: we keep to those seen close). Dust falls into the neck and fills it, more with age
 *   nearly round where its own pull is stronger than its stuff: from 200 km of radius for ice and 300 for rock (Lineweaver and Norman 2010), flattened by its turning
 *
 * The numbers were read in search extracts of those papers, and are ours where nothing is named. Bowls dug over its age are part of the shape when they are wide; the lesser ones are the
 * ground maker's. Every way from the middle meets the ground once: with two lobes the middle lies where they join, and the middle of the mass is elsewhere (pull.ts).
 */
import { bellDraw, draw } from '../../../core/chain';
import { add, dot, fbm, len, noise, scale, smooth } from './noise';
import type { V3 } from '../light';

const G = 6.6743e-11;
/** `radiusM`: of the ball of its volume. `dayS`: a turn. `icy`: of ice or ice and dust. */
export interface SmallBody { seed: number; massKg: number; radiusM: number; dayS: number; ageGyr: number; from: 'belt' | 'cold' | 'comet' | 'moon'; icy: boolean }
/** The shortest day of a heap held by its own pull alone, s: at its equator the turning takes all of the pull. (Goes when exp/chain joins: universe/systems/record.ts has the same.) */
export const shortestDay = (massKg: number, radiusM: number) => 2 * Math.PI * Math.sqrt(radiusM ** 3 / (G * massKg));

export type Sort = 'one piece' | 'heap' | 'top' | 'two lobes' | 'round';
interface Egg { at: V3; half: V3 }
interface Bowl { to: V3; /** Half its width, and its depth, in radii of the body. */ half: number; deep: number }
export interface Form { sort: Sort; eggs: Egg[]; bowls: Bowl[]; faces: { to: V3; off: number }[]; ridge: number; /** Over how much of its width the neck of two lobes is filled. */ neck: number; lumps: number; seed: number; /** What brings it to the volume of its ball. */ size: number; /** Share of its ground under blocks, 0 to 1. */ blocks: number; /** The middle of its mass from the ground's middle, in radii: what goes round its orbit, and what it turns about. */ mass: V3 }

const way = (seed: number, use: string, i = 0): V3 => { const z = 2 * draw(seed, `${use}-z`, i) - 1, a = 2 * Math.PI * draw(seed, `${use}-a`, i), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const clip = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Even ways all round. */
export const waysRound = (n: number): V3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
const ROUND = waysRound(4000), FEW = waysRound(400);
/** Lengths of three axes with a product of 1: it turns about the shortest, as all do that are left alone. */
const eggOf = (b: number, c: number): V3 => { const s = (b * c) ** (-1 / 3); return [s, b * s, c * s]; };

export function formOf(o: SmallBody): Form {
  const s = o.seed, wide = 2 * o.radiusM, slow = Math.max(1, o.dayS / shortestDay(o.massKg, o.radiusM)), spread = (use: string, mid: number, by: number, lo: number, hi: number) => clip(mid + by * bellDraw(s, `small.${use}`), lo, hi);
  const f: Form = { sort: 'heap', eggs: [], bowls: [], faces: [], ridge: 0, neck: 0, lumps: 0, seed: s, size: 1, blocks: 0, mass: [0, 0, 0] };
  const round = smooth(o.icy ? 1e5 : 1.5e5, o.icy ? 2e5 : 3e5, o.radiusM);
  // How far its own pull has drawn it in: nothing under 20 km of radius, much at a hundred.
  const drawn = smooth(2e4, 1.1e5, o.radiusM), meet = Math.sqrt(2 * G * o.massKg / o.radiusM), born = o.from === 'comet' ? .5 : o.from === 'cold' ? .35 : .14, twins = born / (1 + (meet / CRUSH) ** 2);
  // Length over width that this turn allows: the shortest day grows with its root (Pravec and Harris).
  // A quarter less, since lumps and hits make its ends reach farther than its three axes say; and near the limit the lumps themselves have gone.
  const longest = Math.max(1, .75 * slow * slow), calm = smooth(1, 1.6, slow);
  // And a flat body reaches as far out as a long one: its two lesser axes together are held to what the turning leaves.
  const held = (b: number, c: number): V3 => { const least = Math.min(.985, 1.3 / (slow * slow)); if (b * c < least) { c = Math.min(b, Math.max(c, least / b)); if (b * c < least) b = c = Math.sqrt(least); } return eggOf(b, c); };
  if (wide < 200) {
    f.sort = 'one piece'; f.eggs = [{ at: [0, 0, 0], half: eggOf(spread('width', .72, .1, .45, .95), spread('height', .5, .09, .3, .7)) }]; f.lumps = .02;
    const n = 11 + Math.floor(8 * draw(s, 'small.faces')); for (let i = 0; i < n; i++) f.faces.push({ to: way(s, 'small.face', i), off: .6 + .3 * draw(s, 'small.face-off', i) });
  } else if (round >= 1) {
    f.sort = 'round'; f.eggs = [{ at: [0, 0, 0], half: eggOf(1, clip(1 - 1.25 / (slow * slow), .5, 1)) }]; f.lumps = .004;
  } else if (draw(s, 'small.lobes') < (1 - round) * twins && longest > 1.75) {
    // Two eggs end to end, the lesser `q` as wide, sunk into each other a little: the neck is narrower than either.
    const q = spread('second', .75, .14, .45, 1), sunk = spread('sunk', .85, .035, .76, .92), a = eggOf(spread('width', .88, .07, .7, 1), spread('height', .78, .08, .6, .95)), b = eggOf(spread('width-2', .88, .07, .7, 1), spread('height-2', .8, .08, .6, .95)).map(x => x * q) as V3, lean = .18 * bellDraw(s, 'small.lean');
    f.sort = 'two lobes'; f.eggs = [{ at: [-sunk * a[0], 0, 0], half: a }, { at: [sunk * b[0] * Math.cos(lean), sunk * b[0] * Math.sin(lean), .06 * bellDraw(s, 'small.off') * q], half: b }]; f.lumps = .05; f.neck = clip(.35 + .11 * o.ageGyr + .08 * bellDraw(s, 'small.neck'), .25, 1.05) * q;
  } else if (!o.icy && wide < 6000 && slow < 1.7 && draw(s, 'small.top') < .85) {
    f.sort = 'top'; f.eggs = [{ at: [0, 0, 0], half: held(spread('width', .96, .025, .88, 1), spread('height', .88, .04, .78, .95)) }]; f.ridge = (.05 + .05 * draw(s, 'small.ridge')) * (.35 + .65 * smooth(1.05, 1.3, slow)); f.lumps = .018 + .012 * calm;
  } else {
    const b = Math.max(spread('width', .72, .12, .42, .97), 1 / longest); f.eggs = [{ at: [0, 0, 0], half: held(b, Math.min(b, spread('height', .58, .1, .36, .9))) }]; f.lumps = .035 + .04 * calm;
  }
  if (drawn > 0 && round < 1 && f.eggs.length === 1) { f.lumps *= (1 - .55 * drawn) * (1 - .85 * round); f.eggs[0]!.half = f.eggs[0]!.half.map(x => x ** ((1 - .35 * drawn) * (1 - .8 * round))) as V3; }
  // The widest hit a body stands: a tenth of its width at 330 m, nearly all of it from some 50 km on. Older ground has met more of them; a top's has run since.
  if (f.sort !== 'one piece' && f.sort !== 'round') {
    const most = clip(.1 * (wide / 330) ** .43, .06, .85), n = Math.round((f.sort === 'top' ? 1 : 2 + 5 * draw(s, 'small.hits')) * clip(o.ageGyr / 3, .3, 1.2));
    for (let i = 0; i < n; i++) { const half = most * (.5 + .5 * draw(s, 'small.bowl', i) ** 1.5); if (half > .12) f.bowls.push({ to: way(s, 'small.bowl-to', i), half, deep: half * (.22 + .12 * draw(s, 'small.bowl-deep', i)) * (1 - .55 * drawn) }); }
  }
  f.blocks = f.sort === 'one piece' ? .04 : f.sort === 'round' ? .03 : o.icy ? .08 : clip(.34 - .06 * Math.log10(wide / 300), .06, .4);
  let v = 0; const m: V3 = [0, 0, 0];
  for (const d of ROUND) { const r = bare(f, d), q = r ** 3; v += q; for (let k = 0; k < 3; k++) m[k]! += .75 * q * r * d[k]!; }
  f.size = (v / ROUND.length) ** (-1 / 3); f.mass = scale(m, f.size / v); return f;
}
/** From the origin, which lies inside, to the outside of an egg. */
function through(e: Egg, d: V3): number {
  let A = 0, B = 0, C = -1; for (let k = 0; k < 3; k++) { const h = 1 / (e.half[k]! * e.half[k]!); A += d[k]! * d[k]! * h; B -= d[k]! * e.at[k]! * h; C += e.at[k]! * e.at[k]! * h; }
  return (-B + Math.sqrt(Math.max(B * B - A * C, 0))) / A;
}
/** Meeting speed, m/s, over which two of them no longer stay whole. Ours: loose stuff is crushed by some metres a second, and the pull then draws the two into one. */
const CRUSH = 10;
/** Without its size: a unit vector's way to the ground. */
function bare(f: Form, d: V3): number {
  let r = through(f.eggs[0]!, d);
  if (f.eggs[1]) { const q = through(f.eggs[1], d), k = f.neck, x = clip(.5 + .5 * (q - r) / k, 0, 1); r = r + (q - r) * x + k * x * (1 - x); }
  // Stone does not break along a plane: a broken face is shelly, and where two meet the edge has lost chips.
  f.faces.forEach((c, i) => {
    const u = dot(d, c.to); if (!(u > .05)) return; const at = c.off / u * (1 + .05 * fbm(d, .9, 1, .8, .03, f.seed % 65536 + 700 + 31 * i, .1)), chip = .035 + .05 * Math.max(0, noise(d[0] * 7 + i, d[1] * 7, d[2] * 7, f.seed % 65536 + 40)), x = clip(.5 + .5 * (at - r) / chip, 0, 1);
    r = at + (r - at) * x - chip * x * (1 - x);
  });
  if (f.ridge) r *= 1 + f.ridge * ((1 + .35 * noise(d[0] * 1.7, d[1] * 1.7, 3.3, f.seed % 65536 + 60)) * Math.exp(-(Math.sqrt(d[2] * d[2] + .0049) - .07) / .17) - .35);
  if (f.lumps) r *= 1 + f.lumps * fbm(d, 1.1, 1, 1.15, .04, f.seed % 65536, .12);
  // Where bowls meet the deeper one stands: a later hit digs from the ground it finds, and takes its rim from the other.
  let cut = 0, rim = 0;
  for (const b of f.bowls) {
    // By how far apart the places are, not the ways to them: on a long body a bowl stays round.
    const t = len(add(scale(d, r), scale(b.to, -r))) / b.half; if (t > 1.7) continue;
    // A bowl's edge is worn: it runs out over a third of its width.
    cut = Math.max(cut, b.deep * (1 - smooth(.15, 1.15, t))); rim = Math.max(rim, .1 * b.deep * Math.exp(-(((t - 1.15) / .25) ** 2)));
  }
  return Math.max(r - cut + rim * (1 - smooth(0, .03, cut)), .08);
}
/** From the ground's middle to the ground, in radii of the ball of its volume. */
export const reach = (f: Form, d: V3): number => f.size * bare(f, d);
/** Its length over its least width, as calipers find them. */
export function longOver(f: Form): number { const at = FEW.map(d => scale(d, reach(f, d))), w = FEW.filter((_, i) => i % 5 === 0).map(u => { let a = 0, b = 0; for (const p of at) { const x = dot(p, u); a = Math.max(a, x); b = Math.min(b, x); } return a - b; }); return Math.max(...w) / Math.min(...w); }
