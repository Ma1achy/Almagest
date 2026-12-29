import type { ObsState } from '../photometric/types';
import { CONE_XYZ } from '../photometric/physics/cones';

// Developed looks: one display stage, driven only by these numbers. The
// input is the telescope's linear image through the eye's three cone
// responses, so stars, dust and every spectral line keep their own colour.
// One row serves every view. The meter sets black, white and stretch.
export interface Look {
  name: string;
  /** Colour temperature (K) that renders neutral. 5772 is sunlight, as film and cameras are balanced for the daytime sun; the chroma gain
   *  turns what lies either side of it into colour. 5000 is the press habit of balancing on a whole spiral galaxy, which makes sunlight blue. */
  white: number;
  /** Colour the scene's galaxies as if at rest with the viewer (ObsState.showAtRest). */
  atRest: boolean;
  /** Show H-alpha and [N II] stronger than the eye sees them (cones.ts HALPHA_GAIN), as published pictures do. */
  hydrogen: boolean;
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
}

export const LOOKS = {
  signature: {name:'Signature', white:5772, atRest:true, hydrogen:true, glare:.15, reach:.7, black:.9, margin:2.2, key:.072, stretch:[2.5,45],
    contrast:1.6, shoulder:2.5, detail:1, edge:.4, size:3.4, span:1.8, chroma:2.8, chromaLimit:.25, rolloff:.85, whiten:5},
  eye: {name:'Eye without limits', white:5600, atRest:true, hydrogen:false, glare:.14, reach:.85, black:.8, margin:2.5, key:.09, stretch:[2.5,55],
    contrast:1.35, shoulder:2.2, detail:.3, edge:.5, size:3, span:1.8, chroma:1.7, chromaLimit:.17, rolloff:.7, whiten:4},
  gallery: {name:'Hubble gallery', white:5000, atRest:true, hydrogen:true, glare:.1, reach:.75, black:.9, margin:2, key:.085, stretch:[2.5,48],
    contrast:1.5, shoulder:3, detail:.7, edge:.35, size:2.6, span:1.6, chroma:2.4, chromaLimit:.2, rolloff:.75, whiten:5},
  night: {name:'Night', white:5600, atRest:true, hydrogen:true, glare:.2, reach:.85, black:1, margin:2.5, key:.045, stretch:[2.5,36],
    contrast:1.9, shoulder:2.2, detail:.8, edge:.4, size:3.4, span:1.8, chroma:2, chromaLimit:.17, rolloff:.85, whiten:3.5},
} as const satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;

/** The look a fresh session opens with. `undefined` keeps the Ideal camera. */
export const DEFAULT_LOOK: LookId | undefined = undefined;

/** The look in force. A film body or a tone curve chosen by hand replaces it. */
export function lookFor(o: ObsState): Look | undefined {
  return o.look && o.presentMode === 1 && !o.pressProcessing && !o.tonemapMode &&
    (!o.filmDevice || o.filmDevice === 'telescope') ? LOOKS[o.look] : undefined;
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

/** Cone bands to display primaries with a black body at `kelvin` as white, and flat f_nu at unit luminance. */
export function lookMatrix(kelvin: number): number[][] {
  const from = apply(BRADFORD, planckXyz(kelvin)), to = apply(BRADFORD, apply(RGB_XYZ, [1, 1, 1]));
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? to[i]!/from[i]! : 0));
  const xyz = times(inverse(BRADFORD), times(gain, times(BRADFORD, CONE_XYZ)));
  const m = times(inverse(RGB_XYZ), xyz);
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((a, b) => a+b, 0), 0);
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
