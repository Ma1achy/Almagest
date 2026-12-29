import type { ObsState } from '../photometric/types';
import { CONE_XYZ, type Hydrogen } from '../photometric/physics/cones';
import type { FilmLens } from './film-lens';
import { hardware } from './hardware';

// Developed looks: one display stage, driven only by these numbers. The
// input is the telescope's linear image through the eye's three cone
// responses, so stars, dust and every spectral line keep their own colour.
// One row serves every view. The meter sets black, white and stretch.
export interface Look {
  name: string;
  /** Colour temperature (K) that renders neutral. 5772 is sunlight, as film and cameras are balanced for the daytime sun; the chroma gain
   *  turns what lies either side of it into colour. 5000 is the press habit of balancing on a whole spiral galaxy, which makes sunlight blue. */
  white: White;
  /** Colour the scene's galaxies as if at rest with the viewer (ObsState.showAtRest). */
  atRest: boolean;
  /** Show H-alpha and [N II] stronger than the eye sees them (cones.ts HYDROGEN), as published pictures do; 1: as the eye. */
  hydrogen: Hydrogen;
  /** Fraction of all light scattered by the lens or eye, and its weight per octave of radius. */
  glare: number;
  reach: number;
  /** Black as a fraction of the frame's 2 % level; white as a multiple of its 99.5 % level. */
  black: number;
  margin: number;
  /** Display level (linear) of the log mean of the lit part of the frame, and the range of asinh stretches allowed for it. */
  key: number;
  stretch: readonly [number, number];
  /** Contrast exponent after the stretch, and hardness of the highlight shoulder. */
  contrast: number;
  shoulder: number;
  /** Local contrast: gain, log-step that counts as an edge, and its scale (octaves above one pixel at 945 rows). */
  detail: number;
  edge: number;
  size: number;
  span: number;
  /** Oklab chroma gain, the chroma where that gain ends and highlights start to pale, the share of that limit lost at white, and how late highlights turn white. */
  chroma: number;
  chromaLimit: number;
  rolloff: number;
  whiten: number;
  /** Its light goes through this film in place of all the above but `white`. */
  film?: OldFilm | OldFilmId;
  /** Shows brightness, so a flat picture does not darken toward its corners; without it, light is counted a pixel, as a camera does. */
  even?: true;
}

export const LOOKS = {
  signature: {name:'Signature', white:5772, atRest:true, hydrogen:5, glare:.15, reach:.7, black:.9, margin:2.2, key:.072, stretch:[2.5,45],
    contrast:1.6, shoulder:2.5, detail:1, edge:.4, size:3.4, span:1.8, chroma:2.8, chromaLimit:.25, rolloff:.85, whiten:5},
  eye: {name:'Eye without limits', white:5600, atRest:true, hydrogen:1, glare:.14, reach:.85, black:.8, margin:2.5, key:.09, stretch:[2.5,55],
    contrast:1.35, shoulder:2.2, detail:.3, edge:.5, size:3, span:1.8, chroma:1.7, chromaLimit:.17, rolloff:.7, whiten:4},
  gallery: {name:'Hubble gallery', white:5000, atRest:true, hydrogen:5, glare:.1, reach:.75, black:.9, margin:2, key:.085, stretch:[2.5,48],
    contrast:1.5, shoulder:3, detail:.7, edge:.35, size:2.6, span:1.6, chroma:2.4, chromaLimit:.2, rolloff:.75, whiten:5},
  night: {name:'Night', white:5600, atRest:true, hydrogen:5, glare:.2, reach:.85, black:1, margin:2.5, key:.045, stretch:[2.5,36],
    contrast:1.9, shoulder:2.2, detail:.8, edge:.4, size:3.4, span:1.8, chroma:2, chromaLimit:.17, rolloff:.85, whiten:3.5},
  // As the instrument hands it over: straight light, its own colours, nothing scattered or sharpened. The pictures of the small world (docs/ports/port-inner-zoom.md) are finished
  // ones, and the looks for galaxies would lift their black and grey their colours. The same bands as the gallery's, so that going over to it makes nothing anew.
  bench: {name:'Laboratory bench', white:5772, atRest:true, hydrogen:5, glare:.001, reach:.85, black:.01, margin:1.02, key:.4, stretch:[.05,.3],
    contrast:1, shoulder:9, detail:0, edge:1, size:3, span:1.8, chroma:1, chromaLimit:1.6, rolloff:.05, whiten:24},
  // How the old programs showed their worlds, and what a world gets when nobody has chosen a look (observe/scene-exposure.ts). The film does all of it, with the light of the world's own sun as white; the other numbers are not used.
  world: {name:'World', white:5772, atRest:true, hydrogen:5, glare:0, reach:.75, black:0, margin:1, key:.18, stretch:[1,1],
    contrast:1, shoulder:3, detail:0, edge:.35, size:2.6, span:1.6, chroma:1, chromaLimit:.2, rolloff:.75, whiten:5, film:'planet-surfaces', even:true},
} as const satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;
/** The film of a look, by its numbers. */
export const filmOf = (l: Look): OldFilm | undefined => typeof l.film === 'string' ? OLD_FILMS[l.film] : l.film;

/** The look a fresh session opens with, for galaxies, nebulae and holes; worlds are seen in `world` until a look is chosen (ObsState.lookChosen). The Ideal camera stays a choice. */
export const DEFAULT_LOOK: LookId = 'gallery';

/** Whether a camera with film in it takes the picture. */
export const onFilm = (o: Pick<ObsState, 'filmDevice'>): boolean => !!o.filmDevice && o.filmDevice !== 'telescope';
/** The look in force. A film body or a tone curve chosen by hand replaces it. */
export function lookFor(o: ObsState): Look | undefined {
  return o.look && o.presentMode === 1 && !o.pressProcessing && !o.tonemapMode &&
    !onFilm(o) ? LOOKS[o.look] : undefined;
}

type Mat3 = readonly (readonly number[])[];
const times = (a: Mat3, b: Mat3) => a.map(r => b[0]!.map((_, j) => r.reduce((s, v, k) => s + v*b[k]![j]!, 0)));
const apply = (a: Mat3, v: readonly number[]) => a.map(r => r.reduce((s, x, i) => s + x*v[i]!, 0));
function inverse(m: Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m as number[][] as [[number, number, number], [number, number, number], [number, number, number]];
  const A = e*i-f*h, B = f*g-d*i, C = d*h-e*g, det = a*A+b*B+c*C;
  return [[A, c*h-b*i, b*f-c*e], [B, a*i-c*g, c*d-a*f], [C, b*g-a*h, a*e-b*d]].map(r => r.map(x => x/det));
}
const BRADFORD: Mat3 = [[.8951, .2664, -.1614], [-.7502, 1.7135, .0367], [.0389, -.0685, 1.0296]];
const RGB_XYZ: Mat3 = [[.4123908, .3575843, .1804808], [.212639, .7151687, .0721923], [.0193308, .1191948, .9505322]];
export const LUMA = [.212639, .715169, .072192] as const;

/** Planckian locus, Kim et al. (2002) cubic fit, 1667-25000 K. */
export function planckXyz(kelvin: number) {
  const t = 1000/kelvin;
  const x = kelvin < 4000 ? ((-.2661239*t-.2343589)*t+.8776956)*t+.17991 : ((-3.0258469*t+2.1070379)*t+.2226347)*t+.24039;
  const y = kelvin < 2222 ? ((-1.1063814*x-1.3481102)*x+2.18555832)*x-.20219683
    : kelvin < 4000 ? ((-.9549476*x-1.37418593)*x+2.09137015)*x-.16748867
    : ((3.081758*x-5.8733867)*x+3.75112997)*x-.37001483;
  return [x/y, 1, (1-x-y)/y];
}

/**
 * How an old program developed its pictures, as numbers from its own file: linear light in the screen's colours, the light of a white card in full sun being `card` at EV 0; a mix of the three layers;
 * then on each layer 1 - exp(-x^power). A scene from such a picture names it (body/scene.ts `film`). Its glare, red halo and grain are its `lens`.
 */
export interface OldFilm { mix: readonly (readonly [number, number, number])[]; card: number;
  /** The exponent, or 0 with `curve`: x is multiplied by `gain`, then x(ax+b)/(x(cx+d)+e). `wide`: the layers are the primaries of BT.2020. */
  power: number; curve?: { gain: number; a: number; b: number; c: number; d: number; e: number; wide?: true; /** Shown by a power of 1 / 2.2 in place of the screen's own curve. */ gamma?: true };
  /** Another curve in its place, by its four numbers (sky-and-lensing/films.wgsl). */ print?: { kind: 'print' | 'clear' | 'cine' | 'photo' | 'giant' | 'dark'; numbers: readonly [number, number, number, number] };
  /** What it shows as white, against the light of a sun of 5772 K above the air as the old program had it: a gain on each of the screen's colours. */ tint?: readonly [number, number, number];
  /** How a flat picture darkens toward its corners: the power of (1 + r^2), 0 not at all. */ corners?: number;
  /** It is exposed for a card at the place, or for the picture against it. */ here?: HereMeter; /** Moonlight as eyes report it, 0 to 1 (living-places/film.py `night`). */ night?: number;
  /** Its glare, red halo and grain (film-lens.ts). */ lens?: FilmLens;
  /** Its exposure is read from the picture: the light below which `share` of the pixels lie becomes `key`. Only those with light count, or `all` of them. */
  meter?: { key: number; share: number; all?: true } }
/**
 * A meter at the place. `card`: a grey card in the sun and sky there, the sun's height not counted under `floor`, and the whole sun `sun` times. `log`: the mean stop of the picture, the more the nearer to (.5, `y`) within
 * `wide` and `high` of the picture, what is brighter than the `top` share counting `over`. `lit`: of all within three stops under the 98th hundredth. `whole`: of all, or the 98.5th hundredth at `white` where that is darker. It becomes `grey`.
 */
export type HereMeter = { floor: number; sun: number; grey: number; stops: number; by: 'card' } | { floor: number; sun: number; grey: number; stops: number; by: 'log'; y: number; wide: number; high: number; top: number; over: number; /** How far it goes by the picture; the rest by the card. Absent: all the way. */ share?: number }
  | { floor: number; sun: number; grey: number; stops: number; by: 'lit' } | { floor: number; sun: number; grey: number; stops: number; by: 'whole'; white: number };
const PLAIN = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const, ACES = { a: 2.51, b: .03, c: 2.43, d: .59, e: .14 } as const;
/** Light of 5772 K over that of 3000 K at the three wavelengths, the middle one 1. */
const FAR = [[2.2, .40, 1.5], [14, .35, 1.5], [90, .25, 1.5]] as const;
/** living-ground/develop.py `glare`, held to 60 cards at .45 of a stop over; cinematic-light/develop.py `lens` and `grain`. */
const LIVING_LENS = { glare: .035, lobes: [[2, 1, 1.25]], most: 82 } as const, CINE_LENS = { glare: .012, lobes: FAR, most: 64, halo: .003, grain: .008 } as const;
const ROCK_WHITE = (() => { const g = [.62, .55, .465].map(um => Math.expm1(14387.8 / um / 3000) / Math.expm1(14387.8 / um / 5772)); return [g[0]! / g[1]!, 1, g[2]! / g[1]!] as const; })();
export const OLD_FILMS = {
  // photoreal/tools/objects/planet-clouds/develop.py: mix and key in line 18, curve in lines 14 to 16. Its star gives 133,289 lux (the sum of its air table), so a card has a pi-th of that, cd/m2.
  'planet-clouds': { mix: [[.90, .08, .02], [.04, .92, .04], [.02, .08, .90]], power: 1.38, card: 133289/Math.PI*1.30/28000, lens: { glare: .035, lobes: [[1.25, .55, 1], [23, .45, 1.5]], most: 64 } },
  // cloud/planet-surfaces, planet-surfaces/draw.ts: curve in `tone`, exposure in the line of `s.pct`; planet-land-2 has the same. A white card has a pi-th of the star's light, which is 1 (render.ts, mats and `one`).
  'planet-surfaces': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .72 }, card: 1/Math.PI, meter: { key: .6, share: .95 } },
  // cloud/landforms-dry, landforms/camera.ts `tone` and landforms/draw.ts, the line of `s.pct`.
  'landforms': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .72 }, card: 1/Math.PI, meter: { key: .74, share: .95, all: true }, lens: { glare: .045, lobes: [[9.8, .5], [39, .3], [167, .2]], most: 64 } },
  // cloud/landforms-water, landforms-water/draw.ts `develop`: the curve is the same at .52. Exposed for a grey card at the place; the scenes say how much that is. Without its quarter step toward the card's colour.
  'landforms-water': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .52 }, card: 1, lens: { glare: .046, lobes: [[8, .48], [27.7, .30], [99.6, .22]], most: 40 } },
  // cloud/planet-lava, planet-lava/develop.ts `develop`: each layer sees 3.5 % of the others. The scenes name the light that becomes middle grey.
  'planet-lava': { mix: [[.93, .035, .035], [.035, .93, .035], [.014, .035, .951]], power: 0, curve: { ...ACES, gain: .82, wide: true }, card: 1, lens: { glare: .06, lobes: [[2.2, .45, 1.5], [14, .30, 1.5], [90, .25, 1.5]], most: 64 } },
  // cloud/planet-geology, planet-geology/src/optics.rs `film`. A white card that faces the star is 1 (view.rs line 122).
  'planet-geology': { mix: PLAIN, power: 0, curve: { gain: 1.05, a: 1.506, b: .06, c: 1.458, d: .59, e: .1 }, card: 1 },
  // cloud/port-living-planet, tests/living/alone.ts lines 72 to 84: brightness over that of a white wall in the sun.
  'living-planet': { mix: PLAIN, power: 0, curve: { gain: 1, a: 1/6, b: 1, c: 0, d: .72, e: 1, gamma: true }, card: 1, meter: { key: .95, share: .97 } },
  // cloud/living-ground, living-ground/develop.py `film`, as its first pictures had it; its sun is [20, 19.6, 18.4] (draw/src/main.rs, `star`). A card's light over 1.5 becomes 1 at .45 of a stop over.
  'living-ground-1': { mix: PLAIN, power: 0, print: { kind: 'print', numbers: [1.06, .012, .3, 0] }, tint: [20/19.6, 1, 18.4/19.6], card: 1, here: { by: 'card', floor: .5, sun: 1, grey: 1, stops: .45 }, lens: LIVING_LENS },
  // The same file in cloud/alien-lands, wild-worlds, alien-beasts and living-places: a shorter toe. Its shadow setting `local`, .2 to .22, is left out.
  'living-ground': { mix: PLAIN, power: 0, print: { kind: 'print', numbers: [1.03, .004, .3, 0] }, tint: [20/19.6, 1, 18.4/19.6], card: 1, here: { by: 'card', floor: .5, sun: 1, grey: 1, stops: .45 }, lens: LIVING_LENS },
  // Of wild-worlds, whose air and suns are its own: a sun of 5800 K is white, and its height counts from .35 (draw/src/main.rs, `sky.e`, with 1 in the header where others have that height).
  'wild-worlds': { mix: PLAIN, power: 0, print: { kind: 'print', numbers: [1.03, .004, .3, 0] }, card: 1, here: { by: 'card', floor: .35, sun: 1, grey: 1, stops: .45 }, lens: LIVING_LENS },
  // cloud/ground-close, develop.py and stops.txt.
  'ground-close': { mix: PLAIN, power: 0, print: { kind: 'print', numbers: [1.06, .012, .3, 0] }, tint: [20/19.6, 1, 18.4/19.6], card: 1, here: { by: 'card', floor: .5, sun: 1, grey: 1, stops: 0 }, lens: LIVING_LENS },
  // cloud/studio-life, other-life/develop.py: three wavelengths as they are, .61, .55 and .465 um, by the light of a sun of 5772 K there.
  'other-life': { mix: PLAIN, power: 0, print: { kind: 'clear', numbers: [0, 0, 0, 0] }, tint: [.9363, 1, 1.0049], card: 1, here: { by: 'log', floor: .5, sun: 1, grey: .13, stops: 0, y: .55, wide: .45, high: .4, top: .92, over: .4 }, lens: { glare: .03, lobes: [[1.6, 1, 1.3]], most: 64 } },
  // cloud/cinematic-light, develop.py: contrast 1.4, white 5.5 stops over grey, foot .0012; its daylight white [1.04, .999, .89]. It never lifted shadows.
  'cinematic-light': { mix: PLAIN, power: 0, print: { kind: 'cine', numbers: [1.4, 5.5, .0012, 1] }, tint: [20/19.6/1.0402, 1/.9992, 18.4/19.6/.8901], card: 1, here: { by: 'lit', floor: .5, sun: 1, grey: .18, stops: 0 }, lens: CINE_LENS },
  // The same step for light of photo-real, whose sun is white: its own daylight white [1.055, .990, .935]. And with the white of space: develop.py WHITE, `space` and `orbit`.
  'cinematic-photo': { mix: PLAIN, power: 0, print: { kind: 'cine', numbers: [1.4, 5.5, .0012, 1] }, tint: [1/1.0552, 1/.9902, 1/.9352], card: 1, here: { by: 'lit', floor: .5, sun: 1, grey: .18, stops: 0 }, lens: CINE_LENS },
  'cinematic-space': { mix: PLAIN, power: 0, print: { kind: 'cine', numbers: [1.4, 5.5, .0012, 1] }, tint: [1, 1, 1], card: 1, here: { by: 'lit', floor: .5, sun: 1, grey: .18, stops: 0 }, lens: CINE_LENS },
  // The same step after studio-worlds, whose suns are measured against one of 5800 K.
  'studio-worlds': { mix: PLAIN, power: 0, print: { kind: 'cine', numbers: [1.4, 5.5, .0012, 1] }, tint: [1/1.0402, 1/.9992, 1/.8901], card: 1, here: { by: 'lit', floor: .35, sun: 1, grey: .18, stops: 0 }, lens: CINE_LENS },
  // cloud/planet-giants, planet-giants/light.py `film`, and cloud/ringed-giants, which uses it: knee .45, colour 1. A scene's `exposed` is log2 of its `ev`, the exposure of a white face in the sun; without one, kinds of giants had .62
  // over the 85th hundredth (beyond.py).
  'planet-giants': { mix: PLAIN, power: 0, print: { kind: 'giant', numbers: [.45, 1, 0, 0] }, card: 1, meter: { key: .62, share: .85 }, lens: { glare: .035, lobes: [[6.15, .45, 1.5], [30.8, .35, 1.5], [135, .20, 1.5]], most: 64 } },
  // cloud/rock-world, film/develop.py `eye`, for the light of melt: three wavelengths, .62, .55 and .465 um, over those of 6500 K, with a black body of 3000 K as white. The 75th hundredth becomes .18.
  'rock-world': { mix: [[.86, .14, 0], [.02, .93, .05], [0, .07, .93]], power: 0, print: { kind: 'dark', numbers: [.35, .3, 1.15, .10] }, tint: ROCK_WHITE, card: 1, meter: { key: .18, share: .75 }, lens: { glare: .07, lobes: [[5, .5], [22, .29], [90, .21]], most: 64 } },
  // cloud/photo-real, camera.py: its curve, .32 of it on each layer and .68 on brightness; three quarters of the light's own colour taken out; half a lens's fall-off.
  'photo-real': { mix: PLAIN, power: 0, print: { kind: 'photo', numbers: [1.7, 5.5, .82, .0045] }, corners: .8, card: 1, here: { by: 'whole', floor: 0, sun: 1, grey: .21, stops: 0, white: .95 }, lens: { glare: .018, lobes: [[6.4, .5], [32, .3], [192, .2]], most: 64, noise: .0035 } },
} as const satisfies Record<string, OldFilm>;
export type OldFilmId = keyof typeof OLD_FILMS;
/** What a look shows as white: a black body, K, to which the eye has got used; or the light `card` (its three channels), by a gain on each of the screen's colours that leaves its brightness alone. */
export type White = number | 'screen' | { card: readonly [number, number, number] };
/** Cone bands to display primaries with `white` as white, and flat f_nu at unit luminance. */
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

/** White balance (ObsState.whiteBalance): what the light of a sun and that of a whole galaxy's stars are taken as, K. The pictures the look
 *  of galaxies was accepted from had their white at the second [measured on them: 1.53 times less red over blue than sunlight white]. */
export const SUNLIGHT = 5772, STARLIGHT = 4400;
/** The white of the ideal camera's own filters (spectra.ts VISIBLE_WEIGHTS). */
const CAMERA_WHITE = 5900;

/** The white a visitor has set, K; undefined where it is left to the picture. */
export const whiteAsked = (o: ObsState): number | undefined => ({ sunlight: SUNLIGHT, starlight: STARLIGHT, kelvin: Math.min(25000, Math.max(1700, o.whiteKelvin ?? SUNLIGHT)), auto: undefined })[o.whiteBalance ?? 'auto'];

/** The white asked for, what takes the picture's linear colours to it, and whether the meter says how far (auto-exposure-hist.wgsl starlit).
 *  Only the ideal camera and its looks have one: films, instruments, published pictures and the dark matter view keep theirs, and so do bands no eye sees. */
export function whiteFor(o: ObsState): { to: number; auto: boolean; matrix: number[][] } | undefined {
  const look = lookFor(o);
  if (o.darkMatter) return undefined;
  if (!look && !(o.presentMode === 1 && o.cameraPreset === 'ideal_space' && !o.pressProcessing && !o.bandPalette?.length && (!o.filmDevice || o.filmDevice === 'telescope')
    && o.bandIds.join() === hardware.human_eye.join())) return undefined;
  const from = typeof look?.white === 'number' ? look.white : CAMERA_WHITE, set = o.whiteBalance ?? 'auto', auto = set === 'auto';
  // A look was accepted with its own white, which keeps hydrogen pink; left to itself it stays there.
  if (look && auto) return undefined;
  const to = set === 'sunlight' ? SUNLIGHT : auto || set === 'starlight' ? STARLIGHT : Math.min(25000, Math.max(1700, o.whiteKelvin ?? SUNLIGHT));
  return to === from ? undefined : { to, auto, matrix: look ? rebalance(from, to) : filterBalance(o.bandWavelengthsUm, from, to) };
}

/** The same for the ideal camera, whose channels are its filters and not display primaries: a gain for each, as its own white is set. */
function filterBalance(um: readonly number[], from: number, to: number): number[][] {
  const planck = (k: number) => um.map(w => 1/(w**3*Math.expm1(14387.769/(w*k)))), a = planck(from), b = planck(to), g = a.map((v, i) => v/b[i]!);
  const y = g.reduce((s, v, i) => s + v*LUMA[i]!, 0);
  return g.map((v, i) => [0, 1, 2].map(j => i === j ? v/y : 0));
}

/** Linear display colours balanced for a white at `from` K to those for one at `to` K (Bradford). White keeps its luminance. */
export function rebalance(from: number, to: number): number[][] {
  const a = apply(BRADFORD, planckXyz(from)), b = apply(BRADFORD, planckXyz(to));
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? a[i]!/b[i]! : 0));
  const m = times(inverse(RGB_XYZ), times(inverse(BRADFORD), times(gain, times(BRADFORD, RGB_XYZ))));
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((p, q) => p+q, 0), 0);
  return m.map(r => r.map(v => v/y));
}

/** Levels in the image pyramid: the coarsest is about eight pixels high. */
export const lookLevels = (height: number) => Math.max(2, Math.floor(Math.log2(height/7.5)));

// Glare and local contrast are fixed in the frame, not in pixels: the
// viewer's eye scatters by angle at the display, whatever the zoom.
export function lookWeights(l: Look, height: number) {
  const octave = Array.from({length: lookLevels(height)}, (_, i) => i+1-Math.log2(height/945));
  const glare = octave.map(o => l.reach**o), sum = glare.reduce((a, b) => a+b, 0);
  return octave.map((o, i) => [glare[i]!/sum, Math.exp(-.5*((o-l.size)/l.span)**2)] as const);
}
