/**
 * Pictures of gas lit from inside (cloud/early-universe scenes.py: _first_wide, _first_near, _bubble, _quasar): each a record of a block of gas, a source in it, up to three marches and what shines there as
 * points. One maker (first-gas.ts), one shader (first-gas.wgsl) and one camera serve them all; the draws of chance and exposures are the old program's (lit-gas.json, tools/early/lit-numbers.py).
 */
import OLD from './lit-gas.json';
import { look } from './view-blocks';

type Triple = readonly [number, number, number];
type Five = readonly [number, number, number, number, number];
/** Of the web's own matter, comoving Mpc, `cells` each way; `thin`: what the picture shows of it, after the light was counted: a share, of no more than so many means. Or the same gas everywhere, kpc across. */
type Block = { centre: Triple; across: number; level: number; cells: number; sub: 2 | 3; thin?: readonly [number, number] } | { even: number; kpc: number };
export interface March {
  steps: number; far: number; soft: number; ionised: Triple; neutral: Triple; rim: Triple; dims: Triple;
  /** Where it is not the source's own: cloud, threads and their seed. */ core?: Five; threads?: readonly [number, number]; seed?: number; /** Light everywhere so far, box units, not by its count. */ reach?: number; /** The glow halves this far out. */ fall?: number; /** Share of it in the picture. */ share?: number; /** Without the block's own gas. */ bare?: boolean;
}
export interface Lit {
  z: number; block: Block; words: string; label: string;
  source: { seed: number; threads: readonly [number, number]; core?: Five; /** Atoms a cm^3 at the mean; absent: the universe's own. */ atoms?: number; photons: number; years: number; clump: number; axis?: Triple; cosine?: number; /** The light has gone so far at least, box units. */ widen?: number; /** Its edge blurred, points down and along. */ soften?: readonly [number, number] };
  eye: [number, number, number]; at: [number, number, number]; tan: number; marches: readonly March[]; exposure: number; /** Of points: share of light in their halo. */ halo: number; depth: number;
}
const Z: Triple = [0, 0, 0], times = (v: Triple, k: number): Triple => [v[0] * k, v[1] * k, v[2] * k];
const glow = OLD.glow as unknown as Record<'star' | 'near' | 'oxygen' | 'hydrogen' | 'quasar', Triple>;
const NEAR = { z: 22, block: { even: .12, kpc: .52 }, source: { seed: 11, threads: [1.05, 5], core: [3, .16, 1.1, .17, 5], atoms: .35, photons: 1.4e50, years: 2.5e6, clump: 1, widen: .33 }, eye: [.42, .02, .58], at: [.5, .5, .5], tan: .70, halo: .05, depth: 1 } satisfies Partial<Lit>;
const nebula: March = { steps: 260, far: 1.4, soft: .08, ionised: glow.near, neutral: Z, rim: times(glow.near, .2), dims: Z };
const torn = (radius: number, seed: number, ionised: Triple): March => ({ steps: 300, far: 1.4, soft: .02, ionised, neutral: Z, rim: Z, dims: Z, core: [1e-6, 1, 1, radius, 9], threads: [1.5, 16], seed, reach: .9, bare: true });
export const LIT = {
  bubble: { z: 11, label: 'A first bubble', block: { centre: [229.22928322208764, 34.82602050898616, 24.7921149067872], across: 10, level: 12, cells: 200, sub: 2 }, source: { seed: 5, threads: [.25, 16], photons: 3.285027119652977e53, years: 1.2e8, clump: 3 },
    eye: [.455, .385, .535], at: [.5, .5, .495], tan: .95, marches: [{ steps: 220, far: 1.2, soft: .022, ionised: [.008, .008, .012], neutral: [.08, .20, .52], rim: [.75, .315, .465], dims: [2.4, 1.95, 1.5] }], /** That gives .5 to the brightest three in a hundred of the old march. */ exposure: 4.682, halo: 0, depth: 1.35,
    words: 'A first galaxy in the bubble it has cleared, redshift 11, 420 million years after the start. Labelled view: blue fog is neutral hydrogen, the pink skin is gas being ionised now.' },
  'first-star': { z: 22, label: 'A first star', block: { centre: [30.49472946, 30.59747267, 31.21299271], across: .56, level: 16, cells: 192, sub: 3 }, source: { seed: 7, threads: [.32, 22], photons: 1.4e50, years: 2.5e6, clump: 1 },
    eye: [.50, .03, .60], at: [.5, .5, .49], tan: .72, marches: [{ steps: 240, far: 1.5, soft: .035, ionised: glow.star, neutral: times([.05, .10, .30], .1 * Math.max(...glow.star)), rim: times(glow.star, .25), dims: times([1, .8, .6], .05) }], exposure: OLD.exposure['first-star'], halo: .05, depth: 1,
    words: 'A first star clears its surroundings, redshift 22, 150 million years after the start: 120 suns, at the end of its 2.5 million years. The dim blue outside is unlit gas, a labelled view: it does not shine.' },
  'first-stars': { ...NEAR, label: 'First stars', marches: [nebula], exposure: OLD.exposure['first-stars'], words: 'Inside the nebula of the first stars: hydrogen and helium only, at 22,000 K, no dust, no metals. A small cluster, its largest star 120 suns. The picture is half a kiloparsec across.' },
  // Heavy elements inside, hydrogen swept up outside: two torn shells in free flight; the first oxygen glows green, hydrogen red.
  'first-explosion': { ...NEAR, label: 'First explosion', marches: [{ ...nebula, share: .22 }, torn(.088, 23, glow.oxygen), torn(.112, 41, glow.hydrogen)], exposure: OLD.exposure['first-explosion'], words: 'The first explosion, 25,000 years after a star of 200 suns tore itself apart: oxygen inside, blue-green, and swept-up hydrogen outside, red. The old nebula fades behind.' },
  quasar: { z: 3.1, label: 'Quasar in its halo', block: { centre: OLD.quasar as unknown as Triple, across: 1.5, level: 14, cells: 200, sub: 2, thin: [.12, 25] }, source: { seed: 31, threads: [1.05, 8], core: [900, .014, .98, 0, 0], atoms: 1e-5, photons: 1e57, years: 1e6, clump: 0, axis: times([.55, -.35, .76], 1 / Math.hypot(.55, .35, .76)), cosine: .45, soften: [3, 4] },
    eye: [.42, .03, .60], at: [.5, .5, .5], tan: .66, marches: [{ steps: 260, far: 1.4, soft: .12, ionised: times(glow.quasar, 1 / OLD.quasarOver), neutral: Z, rim: Z, dims: Z, fall: .22 }], exposure: 1.1, halo: .03, depth: .9,
    words: 'A quasar lights its halo, redshift 3.1, 2.1 billion years after the start, in the colours that reach us: Lyman-alpha comes as blue-green light. Two cones are lit; the rest lies in the shadow of its torus.' },
} satisfies Record<string, Lit>;
export type LitName = keyof typeof LIT;
export const isLit = (web: unknown): web is LitName => typeof web === 'string' && Object.hasOwn(LIT, web);
/** Cells each way of the block on the card. An even gas needs no more than the old program gave it. */
export const cellsOf = (l: Lit): number => 'even' in l.block ? 8 : l.block.cells;
/** Floats of one march for the shader (struct View), `row` the first made now. */
export const VIEW_FLOATS = 48;
export function marchRow(l: Lit, m: March | undefined, w: number, h: number, row: number): number[] {
  if (!m) return new Array(VIEW_FLOATS).fill(0);
  const [r, u, f] = look(l.eye, l.at), core = m.core ?? l.source.core ?? [0, 0, 0, 0, 0], threads = m.threads ?? l.source.threads;
  return [...l.eye, m.steps, ...r, w, ...u, h, ...f, l.tan, .5, .5, .5, m.seed ?? l.source.seed, ...threads, m.far, m.soft, core[0], core[1], core[2], core[3], core[4], m.fall ?? 0, m.reach ?? 0, row, ...m.ionised, cellsOf(l), ...m.neutral, m.share ?? 1, ...m.rim, m.bare ? 0 : 1, ...m.dims, 0];
}
/** Points of light, place as shares of the picture and light of a pixel of the old one; and galaxies behind: place, size over the width, flatness, turn, light. */
export const starsOf = (n: LitName): readonly number[][] => (OLD.points as Partial<Record<LitName, number[][]>>)[n] ?? [];
export const behindOf = (n: LitName): readonly number[][] => n === 'first-explosion' ? OLD.behind['first-stars'].map(v => v.map((x, i) => i > 4 ? x * OLD.dimmer : x)) : (OLD.behind as Partial<Record<LitName, number[][]>>)[n] ?? [];
/** web_view.py, _stamps: soft discs whose light is counted, on a picture w by h; null where there are none. */
export function stamped(list: readonly number[][], w: number, h: number): Float32Array<ArrayBuffer> | null {
  if (!list.length) return null;
  const img = new Float32Array(4 * w * h);
  for (const [X, Y, S, flat, turn, r, g, b] of list as [number, number, number, number, number, number, number, number][]) {
    const x = X * w, y = Y * h, s = Math.max(S * w, .45), R = Math.min(Math.trunc(5 * s) + 2, 400), c = Math.cos(turn), n = Math.sin(turn), q = Math.max(flat, Math.min(.5 / s, 1)), x0 = Math.floor(x), y0 = Math.floor(y), at = (i: number, j: number) => { const dx = i - x, dy = j - y, u = dx * c + dy * n, v = (-dx * n + dy * c) / q; return Math.exp(-1.68 * Math.sqrt((u * u + v * v) / (s * s) + .12)); };
    let all = 0; for (let j = y0 - R; j <= y0 + R; j++) for (let i = x0 - R; i <= x0 + R; i++) all += at(i, j);
    // The list tells the light that falls on the pixels of a picture 1600 wide.
    const k = (w / 1600) ** 2 / all; for (let j = Math.max(0, y0 - R); j <= Math.min(h - 1, y0 + R); j++) for (let i = Math.max(0, x0 - R); i <= Math.min(w - 1, x0 + R); i++) { const e = at(i, j) * k, o = 4 * (j * w + i); img[o]! += r * e; img[o + 1]! += g * e; img[o + 2]! += b * e; }
  }
  return img;
}
/** All of the halo's kernel over the pixels of a picture 1600 wide (film.py, glare). */
export const HALO = (() => { let s = 0; for (let r = .5; r < 6000; r *= 1.002) { const d = r * .002; s += 2 * Math.PI * r * d * (1 + r * r / 1.44) ** -1.1 * Math.exp(-r * r / 2.56e6); } return s; })();
