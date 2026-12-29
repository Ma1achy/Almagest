/**
 * Astrophage from close by: the first pass's four pictures as rooms full of cells over the star (scenes_cell.py), seat for seat. One length is a cell's radius, 5 um; the star lies
 * below, along -z, and is as large as the sky. What a room holds: kinds (triangles), copies of them that never touch, stuffs, and soft glows.
 */
import { Generator } from '../../small/numpy';
import { hunter, placed } from './hunter';
import { broken, cross, dividing, dot, fbm, flake, record, relative, turnOf, unit, whole, type Mesh, type V3 } from './shell';

/** m in one length of a room. */
export const CELL_M = 5e-6;
/** Black leaves, clear flesh, plain skins, drops. */
export const LEAF = 0, FLESH = 1, SKIN = 2, DROP = 3;
export interface Stuff { type: number; R0: number; rough: number; vary: number; through: number; ior: number; sig: number; g: number; alb: V3; abs: V3; bump: number; bumpk: number }
const stuff = (s: Partial<Stuff> = {}): Stuff => ({ type: LEAF, R0: .035, rough: .42, vary: .10, through: 0, ior: 1.36, sig: 0, g: .6, alb: [1, 1, 1], abs: [0, 0, 0], bump: 0, bumpk: 1, ...s });
export type Turn = [V3, V3, V3];
export interface Copy { at: V3; r: number; turn: Turn; kind: number; stuff: number }
/** A ball of light, soft as a bell curve: middle, radius, light. */
export interface Glow { at: V3; r: number; rgb: V3 }
/** `lens`: half its width; `focus`: way to what is sharp; `fov`: degrees across; `deep`: bounces. `level`, `stops`, `contrast`: how the old picture was printed. */
export interface Room { kinds: Mesh[]; copies: Copy[]; stuffs: Stuff[]; glows: Glow[]; deep: number }
export interface RoomView { eye: V3; at: V3; fov: number; lens: number; focus: number; stops: number; contrast: number; /** Light called 1 in the old print. */ white: number; around: Around; /** Width over height of the old picture. */ shape: number; says: string; /** m in one of its lengths; the place its sheet's middle stands at; its unit of light over a white card in the star's light there. */ unit: number; middle: V3; light: number }
export type RoomId = 'four' | 'portrait' | 'two' | 'burst' | 'thousands' | 'feeding' | 'nitrogen-2' | 'nitrogen-60' | 'nitrogen-390' | 'swarm';
/** Light round a room: from above, from below, the star under it (its middle is 1) with its grain, a sun behind haze, and the haze itself: its loss a length, what it gives back, how far it throws light forward. */
export interface Around { sky: V3; earth: V3; star: number; grain: number; sun: V3; halo: number; lean: number; thick: number; haze: V3 }

/** Turn that sends a cell's own +x, the drive's face, toward d. */
export function face(d: V3, roll = 0): Turn { const x = unit(d), y = unit(cross([.12, .31, 1], x)), z = cross(x, y), c = Math.cos(roll), s = Math.sin(roll); return [x, y.map((v, i) => c * v + s * z[i]!) as V3, y.map((v, i) => c * z[i]! - s * v) as V3]; }
const EVEN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const put = (at: V3, r: number, turn: Turn | null, kind: number, stuff: number): Copy => ({ at, r, turn: turn ?? EVEN, kind, stuff });
interface Crowd { wild?: number; clump?: number; gap?: number }
/** `n` cells in a box, none through another. `keep`: places, with a radius, that stay clear. */
function crowd(g: Generator, n: number, lo: V3, hi: V3, kinds: readonly number[], m: number, keep: readonly [V3, number][] = [], { gap = 2.25, wild = .5, clump = 0 }: Crowd = {}): Copy[] {
  const P: V3[] = keep.map(k => k[0]), R = keep.map(k => k[1]), out: Copy[] = [];
  for (let t = 0; out.length < n && t < 400 * n; t++) {
    const p = [0, 1, 2].map(i => lo[i]! + (hi[i]! - lo[i]!) * g.random()) as V3, r = Math.min(1.06, Math.max(.72, Math.exp(-.08 + .10 * g.gauss())));
    if (clump && fbm(p[0] / clump, p[1] / clump, p[2] / clump, 1, 5, 3) < .35 + .25 * g.gauss()) continue;
    if (P.some((q, i) => { const w = R[i]! + r + gap - 2, x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2]; return x * x + y * y + z * z < w * w; })) continue;
    P.push(p); R.push(r); const kind = kinds[g.integer(kinds.length)]!, d = unit([wild * g.gauss(), wild * g.gauss(), -1 + wild * g.gauss()]); out.push(put(p, r, face(d, 6.3 * g.random()), kind, m));
  }
  return out;
}
const astro = record('astrophage');
/** Hydrogen's first three visible lines, 2.86 : 1 : .47 (thin gas), as red, green and blue of a screen. */
const KNOT: V3 = [1, .16, .52];
/** The plasma as it comes undone: a knotted ring of current that frays and shrinks. t: 0 whole, 1 gone. */
export function core(at: V3, r = 1, t = .45, seed = 3, power = .16, n = 420): Glow[] {
  const out: Glow[] = [], lit = (k: number) => KNOT.map(x => x * k) as V3;
  for (let k = 0; k < 3; k++) {
    const [a, b] = k ? [3, 2 + k] : [2, 3], R = .60 * (1 - .45 * t) * (1 - .14 * k), Q = turnOf(seed + k);
    for (let i = 0; i < n; i++) {
      const u = 2 * Math.PI * i / n, p0 = [Math.cos(a * u) * (1 + .38 * Math.cos(b * u)) * R, Math.sin(a * u) * (1 + .38 * Math.cos(b * u)) * R, .5 * Math.sin(b * u) * R], s = p0.map(x => x * 3 + k) as V3, w = p0.map((x, j) => x + (.06 + .55 * t) * R * fbm(...s, 1, 60 + j + 5 * k, 3));
      const p = [0, 1, 2].map(j => w[0]! * Q[0][j]! + w[1]! * Q[1][j]! + w[2]! * Q[2][j]!) as V3, bright = Math.exp(.9 * fbm(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 1, 80 + k, 3)) * Math.exp(-2.2 * t * Math.max(fbm(...p, 1.6, 90 + k, 2), -.3)), e = .011 * (1 + 1.2 * t) * Math.exp(.3 * fbm(...p, 4, 95, 2));
      out.push({ at: at.map((x, j) => x + p[j]! * r) as V3, r: e * r, rgb: lit(power * bright / (e / .011)) });
    }
  }
  return [...out, { at, r: .30 * r, rgb: lit(power * .035) }];
}

const OVER_STAR: Around = { sky: [2e-5, 2e-5, 2e-5], earth: [0, 0, 0], star: 1, grain: .35, sun: [0, 0, 1], halo: 0, lean: .7, thick: 0, haze: [1, 1, 1] };
/** Inside a cloud like those of Venus: light from all round, more from above, blue taken by the haze. */
const IN_CLOUD: Around = { sky: [1.05, .93, .66], earth: [.030, .021, .013], star: 0, grain: 0, sun: unit([.45, .55, .75]), halo: .020, lean: .8, thick: .0015, haze: [.999, .99, .96] };
/** The same hunter in more and more nitrogen, a day on (scenes_cell.py, nitrogen): how sick it is. */
export const SICK = { 'nitrogen-2': 0, 'nitrogen-60': .5, 'nitrogen-390': 1 } as const;
const ill: Omit<RoomView, 'around' | 'says' | 'unit' | 'middle' | 'light'> = { eye: [0, -15.5, 14.5], at: [0, 0, 0], fov: 32, lens: 0, focus: 21.22, stops: 2.6, contrast: 1.1, white: 1, shape: .8 };
const SAYS: Readonly<Record<RoomId, string>> = {
  four: 'Four cells of Astrophage: starlight on black shells, their own heat at 8 µm, the line of their drives at 26 µm',
  portrait: 'A cell of Astrophage, 10 µm across: a black carbon shell over plasma, and the dish of its drive', two: 'A cell dividing: new leaves of carbon over the waist', burst: 'An old shell gives way; the plasma goes out', thousands: 'Astrophage over its star, thousands of cells',
  feeding: 'Taumoeba in a cloud: one shell in its cup, two dissolving inside', 'nitrogen-2': 'Taumoeba in 0.002 bar of nitrogen: alive', 'nitrogen-60': 'Taumoeba in 0.06 bar of nitrogen: half are alive after a day', 'nitrogen-390': 'Taumoeba in 0.39 bar of nitrogen: dead after a day', swarm: 'Swarms of Astrophage in the upper cloud of the world they quarry',
};
/** The light that a twelfth of the old picture passed (develop.py, meter .08). */
const WHITE_INSIDE = .8918;
const VIEWS: Readonly<Record<RoomId, Omit<RoomView, 'around' | 'white' | 'shape' | 'says' | 'unit' | 'middle' | 'light'> & Partial<RoomView>>> = {
  portrait: { eye: [-.5, -7.6, .55], at: [.42, 0, .12], fov: 33, lens: .10, focus: 6.9, stops: 1.75, contrast: 1.15 },
  // scenes_cell.py, bands: the same cells in visible light, at 8 um and in the drive's line.
  four: { eye: [0, -9, .3], at: [.05, 0, .1], fov: 32, lens: 0, focus: 9, stops: 1.75, contrast: 1.15, shape: 1, around: { ...OVER_STAR, grain: .3 } },
  two: { eye: [-.2, -8.6, .75], at: [.1, 0, .18], fov: 31, lens: .09, focus: 8.2, stops: 1.9, contrast: 1.15 },
  burst: { eye: [.35, -9.6, 1.3], at: [.35, 0, .32], fov: 37, lens: .08, focus: 8.9, stops: 1.9, contrast: 1.15 },
  thousands: { eye: [0, -10, 2.2], at: [1.5, 12, 1.6], fov: 52, lens: .07, focus: 15, stops: 2.5, contrast: 1.05 },
  feeding: { eye: [-.6, -15.5, 14.5], at: [-.5, 0, .1], fov: 50, lens: .20, focus: 22, stops: 2.8, contrast: 1.1, white: 1, around: IN_CLOUD },
  'nitrogen-2': { ...ill, around: IN_CLOUD }, 'nitrogen-60': { ...ill, around: IN_CLOUD }, 'nitrogen-390': { ...ill, around: IN_CLOUD },
  // Not cells but swarms, marched (swarm.wgsl; quarry.py, inside). Lengths in km; the sun's light on a face was 3.4.
  swarm: { eye: [0, 0, 1.2], at: [3.2, 10, 1.9], fov: 62, lens: 0, focus: 10, stops: 1.55, contrast: 1.1, white: WHITE_INSIDE, around: { ...IN_CLOUD, sun: unit([5.2, 10, 3.1]) }, unit: 1000, middle: [3.2, 10, 1.9], light: Math.PI / 3.4 },
};
export const ROOMS = Object.fromEntries(Object.entries(VIEWS).map(([id, v]) => [id, { white: .30, around: OVER_STAR, shape: 1.6, unit: CELL_M, middle: [0, 0, 0], light: 1, says: SAYS[id as RoomId], ...v }])) as Readonly<Record<RoomId, RoomView>>;
/** How finely the first cell of a picture is cut, and all others: edges of three to four points on a picture 1600 wide (ladder.ts of the first pass); the old pictures had one step more in the first. */
export const FINE = 7, PLAIN = 6;
/** `grid`: places along the longest side of a hunter's body, 1 the old picture's. */
export function room(id: RoomId, fine = FINE, plain = PLAIN, grid = 1): Room {
  const kinds: Mesh[] = [], stuffs: Stuff[] = [], add = (m: Mesh) => kinds.push(m) - 1, of = (s: Partial<Stuff>) => stuffs.push(stuff(s)) - 1, more = (n = 5) => Array.from({ length: n }, (_, i) => add(whole(relative(astro, 100 + i), plain)));
  if (id === 'portrait') {
    const g = new Generator(5), hero = add(whole(astro, fine)), others = more(), m = of({ rough: .20, vary: .07, bump: .012, bumpk: 26 });
    const copies = [put([0, 0, 0], 1, face([.62, -.70, .16], .4), hero, m), ...crowd(g, 46, [-13, 3, -5], [13, 34, 9], others, m, [[[0, 0, 0], 2.2]]), put([-3, -3.4, -1.3], .95, face([0, 0, -1]), others[1]!, m), put([3.55, .9, 1.15], .9, face([-.4, -.6, -.7], 1), others[2]!, m)];
    return { kinds, stuffs, copies, glows: [], deep: 6 };
  }
  if (id === 'four') {
    const m = of({ rough: .20, vary: .07, bump: .012, bumpk: 26 }), ks = [add(whole(astro, fine)), ...more(3)];
    return { kinds, stuffs, copies: [put([-.55, 0, .35], 1, face([.35, -1, .1], .4), ks[0]!, m), put([1.45, .7, -.75], .95, face([-.75, -.35, .55], 1), ks[1]!, m), put([.95, 1.6, 1.75], .9, face([.3, 1, .3], 1), ks[2]!, m), put([-1.7, 1.3, -1.45], .9, face([-1, -.5, -.6], 2), ks[3]!, m)], glows: [], deep: 6 };
  }
  if (id === 'two') {
    const g = new Generator(8), m = of({ rough: .20, vary: .07, bump: .010, bumpk: 26 }), a = add(dividing(record('young'), fine)), others = more();
    return { kinds, stuffs, copies: [put([0, 0, 0], 1.25, face([.93, -.30, .24], .3), a, m), ...crowd(g, 40, [-14, 3, -5], [14, 34, 9], others, m, [[[0, 0, 0], 3]]), put([-4.6, 1.2, 1.6], .95, face([.5, -.7, -.7]), others[3]!, m)], glows: [], deep: 6 };
  }
  if (id === 'burst') {
    const g = new Generator(6), m = of({ rough: .20, vary: .07, bump: .012, bumpk: 26 }), thin = of({ rough: .22, vary: .08, through: .38, bump: .02, bumpk: 18 }), a = add(broken(astro, fine, 5, 1.15, [.42, -1, .62])), others = more(), torn = Array.from({ length: 7 }, (_, i) => add(flake(i, plain))), sight = unit([.35, -8.4, .9]);
    const copies = [put([0, 0, 0], 1.25, null, a, thin), ...crowd(g, 34, [-14, 5, -5], [14, 34, 9], others, m, [[[0, 0, 0], 3]])];
    for (let i = 0; i < 26; i++) {
      const d = unit([.55 + .5 * g.gauss(), -.55 + .5 * g.gauss(), .75 + .5 * g.gauss()]), k = 1.9 + 2.6 * g.random() ** .8, p = d.map(x => x * k) as V3, off = cross(p, sight);
      // What lies between the eye and the core is left out: framing.
      if (dot(off, off) < 1.5 ** 2 && d[1] < 0) continue;
      copies.push(put(p, .35 + .5 * g.random(), turnOf(i + 40), torn[i % 7]!, thin));
    }
    return { kinds, stuffs, copies, glows: core([0, 0, 0], 1.25), deep: 7 };
  }
  if (id === 'feeding') {
    // A hunter in a cloud of a quarry world: one shell in its cup, two dissolving inside, others beyond reach.
    const g = new Generator(3), m = of({ rough: .20, vary: .07, bump: .012, bumpk: 26 }), ks = [add(whole(astro, fine)), ...more()], eaten = of({ rough: .25, vary: .08, through: .5 }), torn = [0, 1].map(i => add(broken(relative(astro, 5 + i), Math.min(7, fine), 2 - i, 1.25 + .3 * i, [-.4 + i, -1, .4])));
    const cup = { at: [4.9, -1.5, 1] as V3, r: 1, close: .66 }, h = placed(hunter(), [0, 0, 0], EVEN, { prey: [{ at: [-1.5, -1, .35], r: .95 }, { at: [.55, -.75, -1.25], r: .9 }], cup: [cup], n: Math.round(190 * grid), shells: torn.map(k => [k, eaten] as const), kinds: kinds.length, stuffs: stuffs.length }); kinds.push(...h.kinds); h.stuffs.forEach(of);
    const copies = [...h.copies, put(cup.at, 1, face([.4, -.75, .5], .6), ks[0]!, m), ...crowd(g, 34, [-17, 4, -26], [19, 34, -5], ks.slice(1), m), put([8.4, -.6, 3], .98, face([.6, .2, .8], 1), ks[2]!, m), put([10.2, 1.2, -3.7], .9, face([.6, -.8, .1], 2), ks[3]!, m), put([-7.2, -2.5, 3.6], .95, face([.2, -.8, .5], 2), ks[4]!, m)];
    return { kinds, stuffs, copies, glows: [], deep: 24 };
  }
  if (id === 'nitrogen-2' || id === 'nitrogen-60' || id === 'nitrogen-390') {
    const g = new Generator(3), m = of({ rough: .20, vary: .07, bump: .012, bumpk: 26 }), ks = more(), h = placed({ ...hunter(), grains: 160 }, [0, 0, 0], EVEN, { sick: SICK[id], n: Math.round(130 * grid), kinds: kinds.length, stuffs: stuffs.length }); kinds.push(...h.kinds); h.stuffs.forEach(of);
    return { kinds, stuffs, copies: [...h.copies, ...crowd(g, 26, [-15, 4, -26], [15, 34, -5], ks, m)], glows: [], deep: 24 };
  }
  if (id === 'swarm') throw new Error('Swarms are marched, they have no cells');
  // The growth from inside: a slanting sheet of cells that thins out toward the light.
  const g = new Generator(4), ks = more(6), one = add(dividing(record('young'), plain)), m = of({ rough: .21, vary: .08 });
  return { kinds, stuffs, copies: crowd(g, 4200, [-60, 1.5, -13], [60, 130, 19], [...ks, one], m, [[[0, -4, 0], 5.5]], { gap: 2.3, wild: .6, clump: 13 }), glows: [], deep: 6 };
}
