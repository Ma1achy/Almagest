/**
 * Every space-time of the metrics study behind one ray (core/, Rust; docs/ports/port-lensing.md): which ones there are, by the numbers the core reads, and the ready views of the old sheets. Units: G = c = the hole's mass = 1.
 * Those marked HYPOTHETICAL are invented forms or need matter nobody has seen: the interface says so.
 */
import { wasmCore } from '../../../engine/wasm';
import type { V3 } from '../path';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; size(): number; view_make(): number; view_rays(): void }
const core = wasmCore<Core>('space-times', () => new URL('./space-times.wasm', import.meta.url), '8591e3028900');
export const METRIC_MAKER = core.version;
/** Kinds of the core (space.rs). */
export const KIND = { pd: 0, regular: 1, sen: 2, johannsen: 3, jp: 4, krz: 5, quasiKerr: 6, static: 7, melvin: 8, wormhole: 9, weak: 20, kerrSchild: 21, vaidya: 22, binary: 23, mp: 24 } as const;
export interface Space { kind: number; p: number[]; /** Its sky is far off and at rest. */ flat: boolean; /** Of the boson star: its field at the middle, from which the core solves it. */ field?: number }
/** `slice`: +1 for an eye that stays outside, -1 for one that falls in; `sheet`: how the second sheet is folded in. */
const round = (kind: number, p: number[], slice = 1, sheet = 0, flat = true): Space => { const o = new Array<number>(28).fill(0); if (kind < 20) { o[0] = sheet; o[1] = slice; } p.forEach((v, i) => { o[2 + i] = v; }); return { kind, p: o, flat }; };
/** Plebanski and Demianski: spin a, charge Q, NUT charge l, cosmological constant, acceleration. */
export function general({ M = 1, a = 0, Q = 0, l = 0, lam = 0, acc = 0, slice = 1, sheet = 0 }: { M?: number; a?: number; Q?: number; l?: number; lam?: number; acc?: number; slice?: number; sheet?: number } = {}): Space {
  if (acc && l && !a) throw new RangeError('An accelerating NUT hole without spin is outside this family');
  const e2 = Q * Q, w = acc && !l ? a : acc ? (a * a + l * l) / a : 1, aw = acc && !l ? acc : acc * a / w, lw = acc && !l ? 0 : acc * l / w, A = a ? acc / w : 0, d = a * a - l * l, kap = (1 + 2 * lw * M - 3 * lw * lw * e2 - l * l * lam) / (1 + 3 * lw * lw * d), alone = acc !== 0 && !a;
  const X = alone ? e2 : d * kap + e2, Y = alone ? lam / 3 : A * A * X + lam / 3, eps = alone ? 1 - acc * acc * e2 : kap + 4 * lw * M - (a * a + 3 * l * l) * Y, n = l * kap - (a ? A * d * M : 0) + d * l * Y;
  const c3 = a ? -2 * A * n : 2 * acc * acc * M, c4 = a ? -(A * A * kap * d + lam / 3) : -(acc * acc + lam / 3), a3 = 2 * aw * M - 4 * aw * lw * X - 4 * lam / 3 * a * l, a4 = -aw * aw * X - lam / 3 * a * a;
  return round(KIND.pd, [X, -2 * M, eps, c3, c4, a, l, a3, a4, 1 - a3 - a4, aw, lw], slice, sheet, !(lam || acc));
}
export const kerr = (a: number, slice = 1, sheet = 0) => general({ a, slice, sheet });
export const wormhole = (b = 1, m = 0, J = 0, half = 0, W = 0) => round(KIND.wormhole, [b, half, W / 1.42953, m, J], 0, !(half || W) ? (b / 2) ** 2 : (b / 2 + half / 2 + .01) ** 2);
export const masses = (list: readonly (readonly [number, number, number, number])[], charged = false) => round(charged ? KIND.mp : KIND.weak, [list.length, ...list.flat()]);
export const vaidya = (m0: number, m1: number, t0: number, width: number, sign = 1) => round(KIND.vaidya, [m0, m1, t0, width, sign]);
/** Two holes on their way round each other; `merge`: when they meet, 0 for never. */
export const binary = ({ m1 = .5, m2 = .5, chi1 = 0, chi2 = 0, d = 10, phase = 0, mf = .95, af = .69, merge = 0 } = {}) => round(KIND.binary, [m1, m2, chi1, chi2, d, phase, mf, af, merge]);
const statics = (sub: number, ...p: number[]) => (slice: number) => round(KIND.static, [sub, 1, ...p], slice);

/** How the eye stands: at rest, carried round by space, turning at `rate`, or falling in from rest far off. */
export type Stand = 'rest' | 'carried' | 'turning' | 'fall';
export interface SpaceView {
  space: Space; /** Radius, degrees from the pole, azimuth; or a place x, y, z of the chart. */ r: number; above: number; phi?: number; x?: V3; stand?: Stand; rate?: number; boost?: V3; time?: number; tolerance?: number;
  /** A thin disc: in orbit from its own innermost stable one (or `rin`) to `rout`, or held at rest. */ disc?: { still?: true; rin?: number; rout?: number }; /** A ball in it: radius, how flat, turning. */ ball?: V3; sky?: number;
}
export const HITS = 3, ROW = 5 + 3 * HITS;
/** Ends of rays. */
export const OUT = 0, HELD = 1, OTHER_SKY = 2, ON_BALL = 3, LOST = 4;
const STANDS: Stand[] = ['rest', 'carried', 'turning', 'fall'];
const numbers = (v: SpaceView): number[] => [v.space.kind, ...v.space.p, +v.space.flat, ...v.x ?? [v.r, v.above * Math.PI / 180, v.phi ?? 0], v.time ?? 0, STANDS.indexOf(v.stand ?? 'rest'), v.stand === 'turning' ? v.rate ?? 0 : 0, ...v.boost ?? [0, 0, 0], v.tolerance ?? 1e-6, v.sky ?? 0, 3000,
  v.disc ? v.disc.still ? 2 : 1 : 0, v.disc?.rin ?? 0, v.disc?.rout ?? 18, ...v.ball ?? [0, 0, 0], v.x ? 1 : 0, v.space.field ?? 0];
/** Rays from that eye, directions in threes on its axes (outward, away from the pole, round with the spin): ROW numbers each (core/src/lib.rs), and the disc's radii and flux in twos. In a worker. Null: nobody can stand so there. */
export function spaceRays(v: SpaceView, ways: ArrayLike<number>): { rays: Float32Array<ArrayBuffer>; disc: Float32Array<ArrayBuffer> } | null {
  return core.ask(c => {
    const put = (a: ArrayLike<number>) => { const at = c.room(a.length); new Float64Array(c.memory.buffer, at, a.length).set(a); }, take = () => { const at = c.at(); return new Float32Array(c.memory.buffer.slice(at, at + 4 * c.size()) as ArrayBuffer); };
    put(numbers(v)); if (!c.view_make()) return null; const disc = take(); put(ways); c.view_rays(); return { rays: take(), disc };
  });
}
/** The two sheets of holes nobody expects, and those with no horizon: name, what it is, whether it is made up. */
export interface Named { id: string; name: string; note: string; hypothetical?: true; space: Space; disc: NonNullable<SpaceView['disc']> }
const named = (id: string, name: string, note: string, space: Space, disc: Named['disc'] = {}): Named => ({ id, name, note, space, disc }), made = (...a: Parameters<typeof named>): Named => ({ ...named(...a), hypothetical: true });
export const SPACES: readonly Named[] = [
  named('kerr0', 'Hole without spin', 'Schwarzschild', kerr(0)), named('kerr6', 'Spinning hole, 0.6', 'Kerr', kerr(.6)), named('kerr9', 'Spinning hole, 0.9', 'Kerr', kerr(.9)), named('minkowski', 'No mass', 'disc held at rest; no bending', general({ M: 0 }), { still: true, rin: 6 }),
  named('halo', 'Hole in a dark halo', '10 hole masses inside 100 lengths: exaggerated, a real halo changes nothing visible', statics(1, 10, 100)(1)), named('kds', 'Spinning hole in expanding space', 'its constant is 3 x 10^22 times the real one for M87*', general({ a: .6, lam: 3e-4 })),
  named('rn', 'Charged hole, 0.95', 'not expected in nature', general({ Q: .95 })), named('kn', 'Spinning charged hole', 'spin 0.6, charge 0.7; not expected in nature', general({ a: .6, Q: .7 })), named('nut', 'Hole with NUT charge', 'gravity with a magnetic part: sky and disc twist', general({ a: .6, l: .5 })), named('cmetric', 'Accelerating hole', 'pulled by a cosmic string, the seam below it', general({ a: .6, acc: .012 })),
  named('melvin', 'Hole in a magnetic universe', 'the field itself bends light', round(KIND.melvin, [1, .015], 1, 0, false)),
  made('bardeen', 'Bardeen hole', 'no singularity inside', round(KIND.regular, [1, 0, .75, 0])), made('hayward', 'Hayward hole', 'nearly the picture of an ordinary hole', round(KIND.regular, [1, 0, .75, 1])), made('sen', 'Kerr-Sen hole', 'charge of string theory', round(KIND.sen, [1, .6, .8])), made('johannsen', 'Johannsen hole', 'test form, larger shadow', round(KIND.johannsen, [1, .6, 3, 0, 0, 0])),
  made('jp', 'Johannsen-Psaltis hole', 'test form', round(KIND.jp, [1, .6, 2], 0)), made('krz', 'Konoplya-Rezzolla-Zhidenko hole', 'test form', round(KIND.krz, [1, .6, .6, 0, 0, .3, 0], 0)),
  made('rnnaked', 'Naked charge', 'no horizon: the sky shows through the middle', general({ Q: 1.04 })), made('kerrnaked', 'Over-spun hole, 1.05', 'no horizon; most light that nears the ring turns back out', kerr(1.05, -1, .25)), made('jnw', 'Naked singularity of a scalar field', 'no ring of light and no edge of a shadow', statics(0, .45)(1)), made('boson', 'Boson star', 'no horizon, no ring of light', { ...statics(4)(0), field: .05 }, { rin: 3 }),
  made('gravastar', 'Gravastar', 'light crosses the inside and leaves again', statics(2, 2.1)(0)), made('teo', 'Turning wormhole', 'the middle shows the sky of the far side', wormhole(2, 1, .5)), made('ellis', 'Ellis wormhole', 'no mass: disc held at rest', wormhole(3), { still: true, rin: 5 }),
];

/** The studies of several holes, of holes that grow and of stars with a surface (scenes.py: neutron, masses, merger, changing), each as its old picture had it. `half`: GM/c^2 from its middle to its edge; no disc. */
export interface Study extends Omit<Named, 'disc'> { r: number; above: number; half: number; /** The eye looks outward. */ back?: true; view: Pick<SpaceView, 'phi' | 'time' | 'ball' | 'tolerance' | 'x'> }
/** Two equal holes 10 lengths apart meet after so long (GM/c^3). */
export const MEET = 5 / 256 * 10 ** 4 / .25;
const study = (id: string, name: string, note: string, space: Space, r: number, above: number, half: number, view: Study['view'] = {}): Study => ({ id, name, note, space, r, above, half, view }), squashed = (a: number, eps: number) => round(KIND.quasiKerr, [1, a, eps], 0), pair = [[-6, 0, 0, .5], [6, 0, 0, .5]] as const;
const merging = (id: string, name: string, share: number, note: string) => study(id, name, note, binary({ d: 10, mf: .952, af: .686, merge: MEET, phase: .4 }), 50, 60, 13, { time: share * MEET + 50, tolerance: 1e-5 }), star = (id: string, name: string, note: string, R: number, a: number, eps: number, turns = 0, flat = 0) => study(id, name, note, a || eps ? squashed(a, eps) : kerr(0), 60, 75, 14, { ball: [R, flat, turns] });
/** Through an Ellis wormhole of throat 1 (scenes.py: wormhole): the eye's own distance from the throat, below 0 on the far side, whence it looks back. */
const through = (n: number, l: number): Study => { const rho = (l + Math.sqrt(l * l + 1)) / 2, r = Math.max(.1, Math.abs(l)); return { ...study(`wormhole-${n}`, `Through a wormhole, ${n}`, 'Ellis wormhole, throat 1; the bluer sky is that of the far side', wormhole(1), r, 1.35 * 180 / Math.PI, r * Math.tan(56 * Math.PI / 180), { x: [rho * Math.sin(1.35), 0, rho * Math.cos(1.35)] }), ...(l < 0 ? { back: true as const } : {}) }; };
export const STUDIES: readonly Study[] = [
  ...[12, 4, 1, 0, -1, -4].map((l, i) => through(i + 1, l)),
  study('masses-rest', 'Two holes at rest', '12 lengths apart, by the sum of their weak fields: errors of second order near each', masses(pair), 50, 80, 16, { phi: 1.2 }), study('masses-charged', 'Two charged holes at rest', 'exact: charge balances gravity; not expected in nature', masses(pair, true), 50, 80, 16, { phi: 1.2 }), study('masses-orbit', 'Two holes in orbit', 'approximate, 12 lengths apart: light sees them move while it passes', binary({ d: 12, phase: -1.2 }), 50, 80, 16),
  merging('merger-1', 'Holes merging, 1', 0, 'two equal holes, 10 lengths apart'), merging('merger-2', 'Holes merging, 2', .9, 'closer than 8 lengths: only a sketch'), merging('merger-3', 'Holes merging, 3', .985, 'close together: only a sketch'), merging('merger-4', 'Holes merged, 4', 1.2, 'one hole of spin 0.69; the brief ringing after they meet is left out'),
  study('growing', 'Hole that grows', 'from 1 to 1.6 masses while the light passes', vaidya(1, 1.6, 15, 4), 50, 80, 16, { time: 60 }), study('shrinking', 'Hole that shrinks', 'from 1.6 to 0.8 masses while the light passes: a made-up speed', vaidya(1.6, .8, 8, 4, -1), 50, 80, 16, { time: 60 }),
  star('neutron-small', 'Neutron star, small', 'radius 3.6 lengths; a grid every 15 degrees: far more than half of the surface shows', 3.6, 0, 0), star('neutron-turning', 'Neutron star, turning', 'radius 4.5 lengths, a little flat; the side that comes is bluer', 4.5, .25, .4, .025, -.1), star('neutron-flat', 'Neutron star, flattened', 'radius 6 lengths, its mass far from round', 6, .25, 3, .02, -.12),
  study('neutron-plain', 'The same star without gravity', 'radius 4.5 lengths; exactly half of the surface shows', general({ M: 0 }), 60, 75, 14, { ball: [4.5, 0, 0] }),
];
