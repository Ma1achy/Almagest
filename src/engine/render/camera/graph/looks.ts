import { frequencyWeight } from '../../../../core/physics/light/planck';
import type { Kelvin } from '../../../../core/units';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { CONE_XYZ, type Hydrogen } from '../../../../core/physics/light/filters/cones';
import { REC709_LUMA } from '../../../../core/physics/light/srgb.twin';

import { FILM, GREY, filmK, type FilmUse } from './film-curve';
import { HUBBLE_PORTRAIT, type FilterRecipe } from './filter-recipe';
import { hardware } from './hardware';
import { OLD_FILMS, type OldFilm, type OldFilmId } from '../../../run/config/films';

export interface Look {
  name: string;
  // source: daylight film balance at 5772 K, whole-spiral photographic balance at 5000 K
  white: White;
  atRest: boolean;
  hydrogen: Hydrogen;
  glare: number;
  reach: number;
  black: number;
  margin: number;
  key: number;
  stretch: readonly [number, number];
  contrast: number;
  shoulder: number;
  detail: number;
  edge: number;
  size: number;
  span: number;
  chroma: number;
  chromaLimit: number;
  rolloff: number;
  whiten: number;
  film?: OldFilm | OldFilmId;
  even?: true;
  sunlitStops: number;
  recipe?: FilterRecipe;
}

// source: a camera set for sunlight shows a white card in it at white. ESTIMATE, sunlitStops, how far beyond that a look may still open: an eye rests on the ground and not on the card, and sees two stops into it
export const LOOKS = {
  signature: {name:'Signature', white:5772, atRest:true, hydrogen:5, glare:.15, reach:.7, black:.9, margin:2.2, key:.072, stretch:[2.5,45],
    contrast:1.6, shoulder:2.5, detail:1, edge:.4, size:3.4, span:1.8, chroma:2.8, chromaLimit:.25, rolloff:.85, whiten:5, sunlitStops:0},
  eye: {name:'Eye without limits', white:5600, atRest:true, hydrogen:1, glare:.14, reach:.85, black:.8, margin:2.5, key:.09, stretch:[2.5,55],
    contrast:1.35, shoulder:2.2, detail:.3, edge:.5, size:3, span:1.8, chroma:1.7, chromaLimit:.17, rolloff:.7, whiten:4, sunlitStops:2},
  gallery: {name:'Hubble gallery', white:5000, atRest:true, hydrogen:5, glare:.1, reach:.75, black:.9, margin:2, key:.085, stretch:[2.5,48],
    contrast:1.5, shoulder:3, detail:.7, edge:.35, size:2.6, span:1.6, chroma:2.4, chromaLimit:.2, rolloff:.75, whiten:5, sunlitStops:0},
  portrait: {name:'Hubble portrait', white:5000, atRest:true, hydrogen:1, glare:.1, reach:.75, black:0, margin:1, key:.085, stretch:[1,1],
    contrast:1, shoulder:3, detail:0, edge:.35, size:2.6, span:1.6, chroma:1, chromaLimit:.2, rolloff:.75, whiten:5, sunlitStops:0, recipe:HUBBLE_PORTRAIT},
  night: {name:'Night', white:5600, atRest:true, hydrogen:5, glare:.2, reach:.85, black:1, margin:2.5, key:.045, stretch:[2.5,36],
    contrast:1.9, shoulder:2.2, detail:.8, edge:.4, size:3.4, span:1.8, chroma:2, chromaLimit:.17, rolloff:.85, whiten:3.5, sunlitStops:0},
  bench: {name:'Laboratory bench', white:5772, atRest:true, hydrogen:5, glare:.001, reach:.85, black:.01, margin:1.02, key:.4, stretch:[.05,.3],
    contrast:1, shoulder:9, detail:0, edge:1, size:3, span:1.8, chroma:1, chromaLimit:1.6, rolloff:.05, whiten:24, sunlitStops:0},
  world: {name:'World', white:5772, atRest:true, hydrogen:5, glare:0, reach:.75, black:0, margin:1, key:.18, stretch:[1,1],
    contrast:1, shoulder:3, detail:0, edge:.35, size:2.6, span:1.6, chroma:1, chromaLimit:.2, rolloff:.75, whiten:5, sunlitStops:0, film:'planet-surfaces', even:true},
} as const satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;
export const filmOf = (l: Look): OldFilm | undefined => typeof l.film === 'string' ? OLD_FILMS[l.film] : l.film;

export { DEFAULT_LOOK } from '../default-look';

export function lookFor(o: ObsState): Look | undefined {
  return o.look && o.presentMode === 1 && !o.pressProcessing && !o.tonemapMode &&
    (!o.filmDevice || o.filmDevice === 'telescope') ? LOOKS[o.look] : undefined;
}

type Mat3 = readonly (readonly number[])[];
const times = (a: Mat3, b: Mat3) => a.map(r => b[0]!.map((_, j) => r.reduce((s, v, k) => s + v*b[k]![j]!, 0)));
const apply = (a: Mat3, v: readonly number[]) => a.map(r => r.reduce((s, x, i) => s + x*v[i]!, 0));
type Triple = readonly [number, number, number];
type Square = readonly [Triple, Triple, Triple];
export function inverse(m: Square | Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m as Square;
  const A = e*i-f*h, B = f*g-d*i, C = d*h-e*g, det = a*A+b*B+c*C;
  return [[A, c*h-b*i, b*f-c*e], [B, a*i-c*g, c*d-a*f], [C, b*g-a*h, a*e-b*d]].map(r => r.map(x => x/det));
}
const BRADFORD: Square = [[.8951, .2664, -.1614], [-.7502, 1.7135, .0367], [.0389, -.0685, 1.0296]];
export const LUMA: readonly [number, number, number] = [REC709_LUMA[0]!, REC709_LUMA[1]!, REC709_LUMA[2]!];
export const RGB_XYZ: Square = [[.4123908, .3575843, .1804808], LUMA, [.0193308, .1191948, .9505322]];

/** Planckian locus, Kim et al. (2002) cubic fit, 1667-25000 K. */
export function planckXyz(kelvin: number) {
  const t = 1000/kelvin;
  const x = kelvin < 4000 ? ((-.2661239*t-.2343589)*t+.8776956)*t+.17991 : ((-3.0258469*t+2.1070379)*t+.2226347)*t+.24039;
  const y = kelvin < 2222 ? ((-1.1063814*x-1.3481102)*x+2.18555832)*x-.20219683
    : kelvin < 4000 ? ((-.9549476*x-1.37418593)*x+2.09137015)*x-.16748867
    : ((3.081758*x-5.8733867)*x+3.75112997)*x-.37001483;
  return [x/y, 1, (1-x-y)/y];
}

export type White = Kelvin | 'screen' | { card: readonly [number, number, number] };
export function lookMatrix(white: White): number[][] {
  const screen = apply(RGB_XYZ, [1, 1, 1]), from = apply(BRADFORD, typeof white === 'number' ? planckXyz(white) : screen), to = apply(BRADFORD, screen);
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? to[i]!/from[i]! : 0));
  const xyz = times(inverse(BRADFORD), times(gain, times(BRADFORD, CONE_XYZ)));
  const m = times(inverse(RGB_XYZ), xyz);
  if (typeof white === 'object') {
    const own = m.map(r => r.reduce((t, v, c) => t + v*white.card[c]!, 0)), light = own.reduce((t, v, i) => t + v*LUMA[i]!, 0);
    m.forEach((r, i) => r.forEach((v, c) => { r[c] = v*light/own[i]!; }));
  }
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((a, b) => a+b, 0), 0);
  return m.map(r => r.map(v => v/y));
}

// source: measured on accepted galaxy look (K)
export const SUNLIGHT = 5772, STARLIGHT = 4400;
const CAMERA_WHITE = 5900;

export const whiteAsked = (o: ObsState): Kelvin | undefined => ({
  sunlight: SUNLIGHT,
  starlight: STARLIGHT,
  kelvin: Math.min(25000, Math.max(1700, o.whiteKelvin ?? SUNLIGHT)),
  auto: undefined })[o.whiteBalance ?? 'auto'];

export function whiteFor(o: ObsState): { to: number; auto: boolean; matrix: number[][] } | undefined {
  const look = lookFor(o);
  if (o.darkMatter) return undefined;
  if (!look && !(o.presentMode === 1 && o.cameraPreset === 'ideal_space' && !o.pressProcessing && !o.bandPalette?.length && (!o.filmDevice || o.filmDevice === 'telescope')
    && o.bandIds.join() === hardware.human_eye.join())) return undefined;
  const from = typeof look?.white === 'number' ? look.white : CAMERA_WHITE, set = o.whiteBalance ?? 'auto', auto = set === 'auto';
  if (look && auto) return undefined;
  const to = set === 'sunlight' ? SUNLIGHT : auto || set === 'starlight' ? STARLIGHT : Math.min(25000, Math.max(1700, o.whiteKelvin ?? SUNLIGHT));
  return to === from ? undefined : { to, auto, matrix: look ? rebalance(from, to) : filterBalance(o.bandWavelengthsUm, from, to) };
}

function filterBalance(um: readonly number[], from: number, to: number): number[][] {
  const planck = (k: number) => um.map(w => frequencyWeight(w, k)), a = planck(from), b = planck(to), g = a.map((v, i) => v/b[i]!);
  const y = g.reduce((s, v, i) => s + v*LUMA[i]!, 0);
  return g.map((v, i) => [0, 1, 2].map(j => i === j ? v/y : 0));
}

export function rebalance(from: number, to: number): number[][] {
  const a = apply(BRADFORD, planckXyz(from)), b = apply(BRADFORD, planckXyz(to));
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? a[i]!/b[i]! : 0));
  const m = times(inverse(RGB_XYZ), times(inverse(BRADFORD), times(gain, times(BRADFORD, RGB_XYZ))));
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((p, q) => p+q, 0), 0);
  return m.map(r => r.map(v => v/y));
}

export const contrastLevels = (height: number) => Math.max(2, Math.floor(Math.log2(height/7.5)));
export const lookLevels = (height: number) => contrastLevels(height)+2;

export function lookWeights(l: Look, height: number) {
  const octave = Array.from({length: lookLevels(height)}, (_, i) => i+1-Math.log2(height/945));
  const glare = octave.map(o => l.reach**o), sum = glare.reduce((a, b) => a+b, 0);
  return octave.map((o, i) => [glare[i]!/sum, i < contrastLevels(height) ? Math.exp(-.5*((o-l.size)/l.span)**2) : 0] as const);
}

export const LOOK_FLOATS = 80;
const RECIPE_FORM = 4, COUPLED = 2;

function setFilm(out: Float32Array, film: OldFilm) {
  film.mix.forEach((row, i) => out.set(row, 32 + 4*i));
  const { curve } = film;
  out[39] = film.glare ?? 0;
  if (!curve) { out[12] = film.power; out[51] = Number(!!film.meter); }
  else if ('deep' in curve) out.set([curve.contrast, curve.deep, 0, 0, 0, curve.gain, COUPLED, 1], 44);
  else { const { a, b, c, d, e, gain, wide } = curve; out.set([a, b, c, d, e, gain, Number(!!wide), 1], 44); }
}
function setRecipe(out: Float32Array, { white, softness, hueGain, blackShare, exposure }: FilterRecipe, peak: number) {
  white.forEach((gain, c) => { out[5*c] = gain; });
  out[3] = RECIPE_FORM;
  out[7] = peak;
  out.set([softness, hueGain, blackShare], 12);
  out[17] = 1;
  out.set(exposure.electronsPerNmgy, 52);
  out.set(exposure.skyNmgyArcsec2, 56);
  out[60] = exposure.readElectrons2;
}
export function lookUniform(
  look: Look | undefined,
  height: number,
  peak: number,
  white?: ReturnType<typeof whiteFor>,
  world?: Look,
  lit?: FilmUse & { metered?: boolean },
  glareMost = 0
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(LOOK_FLOATS);
  if (white) { white.matrix.forEach((row, i) => out.set(row, 20 + 4*i)); out[23] = white.auto ? 2 : 1; }
  if (!look) return out;
  if (look.recipe) { setRecipe(out, look.recipe, peak); return out; }
  const m = lookMatrix(look.white);
  m.forEach((row, i) => out.set(row, 4*i));
  const film = filmOf(look), beside = world && filmOf(world);
  if (look.even) out[35] = 1;
  out[63] = glareMost;
  if (film) { out[3] = 3; out[7] = peak; setFilm(out, film); return out; }
  if (world && beside) { setFilm(out, beside); lookMatrix(world.white).forEach((row, i) => out.set(row, 52 + 4*i)); out[55] = 1; if (world.even) out[59] = 1; }
  out[3] = 1 + look.rolloff;
  out[7] = peak;
  out[11] = look.glare;
  out.set([look.contrast, look.shoulder, look.chroma, look.chromaLimit,
    look.detail, look.edge, look.whiten, lookWeights(look, height)[0]![1]], 12);
  if (lit && lit.share > 0) {
    lookMatrix(FILM.white).forEach((row, i) => out.set([...row, [lit.share, FILM.contrast, filmK(FILM)][i]!], 64 + 4*i));
    out.set([GREY*2**FILM.latitude, FILM.toe, FILM.glare, lit.metered === false ? 0 : GREY*2**lit.zone], 76);
  }
  return out;
}
