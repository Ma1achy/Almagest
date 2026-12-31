import { CELLS, STORE } from '../../../core/math/geometry/cube';
import type { GroundSamples } from '../matter/gives';
import type { Page } from '../../../makers/land/planet-sites/land/pack';
import { BLOCK_CELLS, BLOCK_SIDE, BLOCKS_PER_PAGE, computePageBounds, includeChildBounds, TEXELS_PER_PAGE } from './bounds';

export const BOUNDS_WORDS = 4 + 4 * BLOCKS_PER_PAGE;
const COVER_AT = BOUNDS_WORDS + TEXELS_PER_PAGE;
const FIELDS_AT = COVER_AT + TEXELS_PER_PAGE;
// source: OURS, every second texel, for these change slower than the height
export const FIELD_SIDE = CELLS / 2 + 1;
const PAINTED_AT = FIELDS_AT + FIELD_SIDE ** 2;
const HEAT_AT = PAINTED_AT + 1;
export const HEAT_WORDS = Math.ceil(TEXELS_PER_PAGE / 4);
// source: WGSL 14.4.1, a structure that holds a vec4f is a whole number of 16 bytes long, and one word more for the lift
const TONE_AT = HEAT_AT + HEAT_WORDS;
export const RELIEF_WORDS = 4 * Math.ceil((TONE_AT + HEAT_WORDS + 1) / 4);
// source: OURS, a word left over by the rounding, how far the heights lie above the first corner of the page that draws them
const RAISED_AT = RELIEF_WORDS - 1;
export const raisedM = (relief: Float32Array) => relief[RAISED_AT]!;
export const heightsOf = (relief: Float32Array) => relief.subarray(BOUNDS_WORDS, COVER_AT);
export const fieldsOf = (relief: Float32Array) => new Uint32Array(relief.buffer, relief.byteOffset + 4 * FIELDS_AT, FIELD_SIDE ** 2);
export const heatOf = (relief: Float32Array) => new Uint8Array(relief.buffer, relief.byteOffset + 4 * HEAT_AT, TEXELS_PER_PAGE);
export const toneOf = (relief: Float32Array) => new Uint8Array(relief.buffer, relief.byteOffset + 4 * TONE_AT, TEXELS_PER_PAGE);
// source: OURS, even steps of the logarithm from an eighth to twice as bright, 1.1 percent each; none is told at 0
export const TONE_LOG2 = [-3, 1] as const;
const TONE_STEPS = 254;
export const toneOver = (ratio: number) => ratio > 0
  ? 1 + Math.round(TONE_STEPS * Math.min(1, Math.max(0, (Math.log2(ratio) - TONE_LOG2[0]) / (TONE_LOG2[1] - TONE_LOG2[0])))) : 0;
export const toneRatio = (code: number) => 2 ** (TONE_LOG2[0] + (code - 1) / TONE_STEPS * (TONE_LOG2[1] - TONE_LOG2[0]));
// source: passage.wgsl pageCover, soils without matter of their own, as shade is, are left out and the rest is made whole
export function lightTold(word: number, sent: readonly number[]): number {
  let parts = 0, told = 0;
  for (let i = 0; i < sent.length; i++) {
    if (!(sent[i]! > 0)) continue;
    const part = word >>> SHARE_BITS * i & PARTS;
    parts += part;
    told += part * sent[i]!;
  }
  return parts > 0 ? told / parts : 0;
}
export function toneCode(word: number, shares: ArrayLike<number>, sent: readonly number[], bright = 1): number {
  let exact = 0, all = 0;
  for (let i = 0; i < sent.length; i++) { exact += shares[i]! * sent[i]!; all += shares[i]!; }
  const told = lightTold(word, sent);
  return all > 0 && told > 0 ? toneOver(bright * exact / all / told) : 0;
}
// source: Wien 1896, log radiance is linear in 1 / T, so even steps of it are even steps of light: a tenth each at 0.6 um. None is seen below the first, no melt is hotter than the last.
export const HEAT_K = [650, 3200] as const;
const HEAT_STEPS = 254;
export const heatCode = (kelvin: number) => kelvin <= HEAT_K[0] ? 0
  : 1 + Math.round(HEAT_STEPS * Math.min(1, (1 / HEAT_K[0] - 1 / kelvin) / (1 / HEAT_K[0] - 1 / HEAT_K[1])));
export const heatKelvin = (code: number) => 1 / (1 / HEAT_K[0] - Math.max(code - 1, 0) / HEAT_STEPS * (1 / HEAT_K[0] - 1 / HEAT_K[1]));
// source: eight shares of four bits in one word, fifteen parts in all
const PARTS = 15, SHARE_BITS = 4;

export function packCoverShares(shares: ArrayLike<number>): number {
  let total = 0, sum = 0, used = 0, word = 0;
  for (let i = 0; i < shares.length; i++) sum += shares[i]!;
  if (!(sum > 0)) return 0;
  for (let i = 0; i < shares.length; i++) {
    total += shares[i]!;
    const end = Math.round(PARTS * total / sum);
    word |= end - used << SHARE_BITS * i;
    used = end;
  }
  return word >>> 0;
}

export function coverOf(relief: Float32Array): Uint32Array {
  return new Uint32Array(relief.buffer, relief.byteOffset + 4 * COVER_AT, TEXELS_PER_PAGE);
}

// source: OURS, one byte each: what the ground sends back in three bands by its root, and its roughness
export function packPaint(sent: ArrayLike<number>, rough: number): number {
  return (byte(Math.sqrt(sent[0]!)) | byte(Math.sqrt(sent[1]!)) << 8 | byte(Math.sqrt(sent[2]!)) << 16 | Math.max(byte(rough), 1) << 24) >>> 0;
}
export const isPainted = (relief: Float32Array) => relief[PAINTED_AT] === 1;
export function setPaint(relief: Float32Array, paint: Uint32Array) {
  coverOf(relief).set(paint);
  relief[PAINTED_AT] = 1;
}

export interface TexelFields { slopeVariance: number; wet: number; pebbles: number; water: number }
const byte = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)));
export function packFields(relief: Float32Array, x: number, y: number, { slopeVariance, wet, pebbles, water }: TexelFields) {
  fieldsOf(relief)[y * FIELD_SIDE + x] = (byte(Math.sqrt(slopeVariance)) | byte(wet) << 8 | byte(pebbles) << 16 | byte(water) << 24) >>> 0;
}

// source: soils in the low eight bits, the highest says that a page has fields of its own
export const FIELDS_PRESENT = 0x80000000;
export const HEAT_PRESENT = 0x40000000, TONE_PRESENT = 0x20000000;
export function soilsPresent(relief: Float32Array): number {
  let present = 0;
  for (let k = FIELDS_AT; k < FIELDS_AT + FIELD_SIDE ** 2 && !present; k++) if (relief[k] !== 0) present = FIELDS_PRESENT;
  if (heatOf(relief).some(code => code > 0)) present |= HEAT_PRESENT;
  if (toneOf(relief).some(code => code > 0)) present |= TONE_PRESENT;
  if (!isPainted(relief)) for (const word of coverOf(relief)) for (let i = 0; i < 8; i++) if (word >>> SHARE_BITS * i & PARTS) present |= 1 << i;
  return present >>> 0;
}

// source: barycentric interpolation on the two triangles of gridFaces, retaining the maker's residual in metres.
export function pageRelief(page: Pick<Page, 'height'>, side: number, texelM: number) {
  const result = new Float32Array(RELIEF_WORDS);
  const offsets = result.subarray(BOUNDS_WORDS, COVER_AT);
  const step = CELLS / side;
  let bendM = 0;
  const height = (x: number, y: number) => page.height[2 * ((y + 1) * STORE + x + 1)]!;
  for (let y = 0; y <= CELLS; y++) {
    for (let x = 0; x <= CELLS; x++) {
      const a = Math.min(x - x % step, CELLS - step), b = Math.min(y - y % step, CELLS - step);
      const u = (x - a) / step, v = (y - b) / step;
      const right = height(a + step, b), down = height(a, b + step);
      if (x === a && y === b) {
        const acrossDiagonal = height(a, b) + height(a + step, b + step) - right - down;
        bendM = Math.max(bendM, Math.abs(acrossDiagonal) / step);
      }
      const base = u + v <= 1
        ? (1 - u - v) * height(a, b) + u * right + v * down
        : (u + v - 1) * height(a + step, b + step) + (1 - v) * right + (1 - u) * down;
      offsets[(y + 1) * STORE + x + 1] = height(x, y) - base;
    }
  }
  const bounds = computePageBounds(offsets, 0, 1, texelM);
  // source: across a diagonal the bilinear interpolation of the coarse plane differs by bendM * u * v for u + v <= 1, at most bendM / 4.
  const marginM = bendM / 4, slope = Math.SQRT2 * bendM / texelM;
  result.set([bounds.lowM - marginM, bounds.highM + marginM, bounds.maxSteep + slope, texelM]);
  result.set(bounds.blocks, 4);
  for (let at = 4; at < BOUNDS_WORDS; at += 4) {
    result[at]! -= marginM;
    result[at + 1]! += marginM;
    result[at + 2]! += slope;
  }
  for (let k = 0; k < TEXELS_PER_PAGE; k++) offsets[k] = page.height[2 * k]!;
  // source: the highest corner of each block in the heights of its page, what a ray must clear to pass over it
  for (let b = 0; b < BLOCKS_PER_PAGE; b++) {
    const x0 = b % BLOCK_SIDE * BLOCK_CELLS, y0 = Math.floor(b / BLOCK_SIDE) * BLOCK_CELLS;
    let topM = -Infinity;
    for (let y = y0; y <= y0 + BLOCK_CELLS; y++) for (let x = x0; x <= x0 + BLOCK_CELLS; x++) topM = Math.max(topM, height(x, y));
    result[4 + 4 * b + 3] = topM;
  }
  return result;
}

// source: Clark 1976, the detail of a page seen through the window of one some levels below it, until that one has its own;
// cornersM are the corners of that one over the middle height of the page above
export function windowRelief(above: Float32Array, levels: number, { i, j }: { readonly i: number; readonly j: number }, side: number, texelM: number, cornersM: ArrayLike<number>) {
  const heights = heightsOf(above), soils = coverOf(above), planes = [heatOf(above), toneOf(above)], wide = 2 ** levels;
  const height = new Float32Array(2 * TEXELS_PER_PAGE), cover = new Uint32Array(TEXELS_PER_PAGE), seen = planes.map(() => new Uint8Array(TEXELS_PER_PAGE));
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const u = 1 + (i % wide * CELLS + x - 1) / wide, v = 1 + (j % wide * CELLS + y - 1) / wide;
    const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, at = b * STORE + a;
    height[2 * (y * STORE + x)] = (1 - t) * ((1 - s) * heights[at]! + s * heights[at + 1]!) + t * ((1 - s) * heights[at + STORE]! + s * heights[at + STORE + 1]!);
    cover[y * STORE + x] = soils[Math.round(v) * STORE + Math.round(u)]!;
    planes.forEach((from, n) => { seen[n]![y * STORE + x] = (1 - t) * ((1 - s) * from[at]! + s * from[at + 1]!) + t * ((1 - s) * from[at + STORE]! + s * from[at + STORE + 1]!); });
  }
  const window = pageRelief({ height }, side, texelM);
  coverOf(window).set(cover);
  window[PAINTED_AT] = above[PAINTED_AT]!;
  heatOf(window).set(seen[0]!);
  toneOf(window).set(seen[1]!);
  let lowM = Infinity, highM = -Infinity;
  for (let n = 0; n < cornersM.length; n++) {
    const at = (Math.floor(n / (side + 1)) * CELLS / side + 1) * STORE + n % (side + 1) * CELLS / side + 1, overM = height[2 * at]! - cornersM[n]!;
    if (!n) window[RAISED_AT] = overM;
    lowM = Math.min(lowM, overM);
    highM = Math.max(highM, overM);
  }
  // source: between corners the two planes part by no more than at the corners
  for (let at = 0; at < BOUNDS_WORDS; at += 4) {
    window[at]! += lowM;
    window[at + 1]! += highM;
  }
  const from = fieldsOf(above), to = fieldsOf(window);
  for (let y = 0; y < FIELD_SIDE; y++) for (let x = 0; x < FIELD_SIDE; x++)
    to[y * FIELD_SIDE + x] = from[Math.round((j % wide * CELLS / 2 + y) / wide) * FIELD_SIDE + Math.round((i % wide * CELLS / 2 + x) / wide)]!;
  return window;
}

/** The middle that the heights of a sheet are over, above the first corner of its page. */
export const overCornerM = (relief: Float32Array) => relief[RAISED_AT]! - relief[BOUNDS_WORDS + STORE + 1]!;
/** How far two sheets over the same corners lie apart at most: every texel is read, since a page and the one above agree at each texel that both have. */
export function reliefApartM(a: Float32Array, b: Float32Array) {
  const over = overCornerM(b) - overCornerM(a);
  let most = 0;
  for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) {
    const at = BOUNDS_WORDS + (y + 1) * STORE + x + 1;
    most = Math.max(most, Math.abs(b[at]! - a[at]! + over));
  }
  return most;
}

// source: heights, their bounds and their lift are linear in the share; soils are fifteen parts of eight, mixed part by part
export function mixRelief(a: Float32Array, b: Float32Array, share: number) {
  const mixed = b.slice();
  for (let k = 0; k < COVER_AT; k++) mixed[k] = a[k]! + (b[k]! - a[k]!) * share;
  mixed[RAISED_AT] = a[RAISED_AT]! + (b[RAISED_AT]! - a[RAISED_AT]!) * share;
  for (const [was, is] of [[heatOf(a), heatOf(mixed)], [toneOf(a), toneOf(mixed)]] as const)
    for (let k = 0; k < is.length; k++) is[k] = was[k]! + (is[k]! - was[k]!) * share;
  const from = coverOf(a), to = coverOf(mixed), parts = new Float64Array(8);
  if (isPainted(a) !== isPainted(b)) return mixed;
  if (isPainted(b)) {
    for (let k = 0; k < to.length; k++) {
      let word = 0;
      for (let i = 0; i < 32; i += 8) word |= Math.round((1 - share) * (from[k]! >>> i & 255) + share * (to[k]! >>> i & 255)) << i;
      to[k] = word >>> 0;
    }
    return mixed;
  }
  for (let k = 0; k < to.length; k++) {
    if (from[k] === to[k] || !from[k]) continue;
    for (let i = 0; i < 8; i++) parts[i] = (1 - share) * (from[k]! >>> SHARE_BITS * i & PARTS) + share * (to[k]! >>> SHARE_BITS * i & PARTS);
    to[k] = packCoverShares(parts);
  }
  return mixed;
}

export function reliefBounds(pages: readonly { page: Pick<GroundSamples, 'tile' | 'relief'> }[]) {
  const bounds = new Map<number, Float32Array>();
  const slots = new Map<string, number>();
  const key = (face: number, level: number, i: number, j: number) => [face, level, i, j].join('/');
  for (const [slot, { page }] of pages.entries()) if (page.relief) {
    const { face, level, i, j } = page.tile;
    slots.set(key(face, level, i, j), slot);
    bounds.set(slot, page.relief.subarray(0, BOUNDS_WORDS));
  }
  const order = [...bounds.keys()].sort((a, b) => pages[b]!.page.tile.level - pages[a]!.page.tile.level);
  for (const slot of order) {
    const { face, level, i, j } = pages[slot]!.page.tile;
    const above = slots.get(key(face, level - 1, Math.floor(i / 2), Math.floor(j / 2)));
    if (above === undefined) continue;
    let parent = bounds.get(above)!;
    if (parent.buffer === pages[above]!.page.relief!.buffer) {
      parent = parent.slice();
      bounds.set(above, parent);
    }
    const child = bounds.get(slot)!, own = pages[above]!.page.relief!;
    includeChildBounds(parent, parent.subarray(4), child, child.subarray(4), i, j);
    for (let at = 7; at < BOUNDS_WORDS; at += 4) parent[at] = own[at]!;
  }
  return bounds;
}
