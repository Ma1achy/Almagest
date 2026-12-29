/**
 * What the lens and the film grain of an old program did to a picture (looks.ts OLD_FILMS), for the image pyramid the engine's camera has (photometric/gpu/look.ts): the old kernels as weights of its levels.
 * Sizes are in pixels of a picture 1600 wide and 1000 high, as the old programs had them, and go with the height of the picture.
 */
export interface FilmLens {
  /** Share of all light that is thrown about, and how: lobes of a size, a share and, but for a Gaussian, the power of 1 / (1 + r^2 / size^2). */
  glare: number; lobes: readonly (readonly [size: number, share: number, power?: number])[];
  /** Light is held to this many film units first. The living places' was 60 white cards; those of the water 40; where the old file says nothing it is ours, and holds only a sun's own disc. */
  most: number;
  /** Share that comes back red from behind the film, a quarter of it in the green layer: two Gaussians of 5 and 13, 1 to .25 in height. */ halo?: number;
  /** Silver grain, of the screen's scale at middle grey. */ grain?: number; /** Noise of a sensor, in light. */ noise?: number;
}
/** Blur of a level in pixels squared: the four taps of every step down, and the way back up through a tent (look.wgsl). */
export const levelBlur = (level: number): number => (4 ** (level + 1) - 1) / 3 * (.75 + 2 / 3);
/** The same of a level read straight from the pyramid. */
const readBlur = (level: number): number => (4 ** (level + 1) - 1) / 4 + 4 ** (level + 1) / 6;

/** Share of light each of `levels` levels takes, and what stays where it was: its spread is less than the finest level has. */
export function lensWeights(lens: FilmLens, height: number, levels: number): { stays: number; weights: readonly number[] } {
  if (last?.lobes !== lens.lobes || last.height !== height || last.levels !== levels) last = { lobes: lens.lobes, height, levels, ...shared(lens, height, levels) };
  return last;
}
/** The last answer: a film and a height stay for many frames. */
let last: { lobes: FilmLens['lobes']; height: number; levels: number; stays: number; weights: readonly number[] } | undefined;
function shared(lens: FilmLens, height: number, levels: number): { stays: number; weights: readonly number[] } {
  const s = height / 1000, weights = new Array<number>(levels).fill(0), blur = weights.map((_, i) => levelBlur(i)); let stays = 0;
  const put = (v: number, w: number) => {
    let j = 0; while (j < levels && blur[j]! < v) j++;
    if (j === levels) { weights[levels - 1]! += w; return; }
    const low = j ? blur[j - 1]! : 0, t = (v - low) / (blur[j]! - low); weights[j]! += t * w; if (j) weights[j - 1]! += (1 - t) * w; else stays += (1 - t) * w;
  };
  for (const [size, share, power] of lens.lobes) {
    const a = size * s; if (power === undefined) { put(a * a, share); continue; }
    // Such a lobe is a sum of Gaussians, those of a spread v by v^(1 - power) e^(-a^2 / 2v) over its logarithm; none is wider than half the picture.
    const n = 160, from = Math.log(a * a / 40), step = (Math.log((800 * s) ** 2) - from) / n, part = Array.from({ length: n }, (_, i) => { const v = Math.exp(from + (i + .5) * step); return [v, v ** (1 - power) * Math.exp(-a * a / (2 * v))] as const; }), all = part.reduce((t, p) => t + p[1], 0);
    for (const [v, w] of part) put(v, share * w / all);
  }
  return { stays, weights };
}
/** Levels to read for a spread, as a whole level and how far it is to the next. */
function levelOf(size: number): number { let j = 0; while (j < 12 && readBlur(j + 1) < size * size) j++; return j + Math.min(1 - 1e-3, Math.max(0, (size * size - readBlur(j)) / (readBlur(j + 1) - readBlur(j)))); }
/** The eight numbers of look-common.wgsl from `lens` on. `glare`: the share thrown about; without it nothing comes back red either. */
export function lensNumbers(lens: FilmLens, height: number, levels: number, glare: number): number[] {
  const s = height / 1000, halo = lens.halo ?? 0, near = 25 / (25 + .25 * 169);
  return [glare * (1 - lensWeights(lens, height, levels).stays), lens.most, lens.grain ?? 0, lens.noise ?? 0, halo, levelOf(5 * s), levelOf(13 * s), near];
}
