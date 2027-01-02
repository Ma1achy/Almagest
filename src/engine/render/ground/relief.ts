import { CELLS, STORE } from '../../../core/math/geometry/cube';
import type { GroundSamples } from '../matter/gives';
import type { Page } from '../../../makers/land/planet-sites/land/pack';
import { BLOCK_CELLS, BLOCK_SIDE, BLOCKS_PER_PAGE, computePageBounds, includeChildBounds, TEXELS_PER_PAGE } from './bounds';
import { BOUNDS_WORDS, COVER_AT, FIELD_SIDE, FIELDS_AT, HEAT_AT, HEAT_WORDS, PAINTED_AT, RELIEF_WORDS, TONE_AT } from './relief-layout';

export { BOUNDS_WORDS, FIELD_SIDE, HEAT_WORDS, RELIEF_WORDS };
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
  return toneOver(all > 0 && told > 0 ? bright * exact / all / told : 1);
}
// source: Wien 1896, log radiance is linear in 1 / T, so even steps of it are even steps of light: a tenth each at 0.6 um. None is seen below the first, no melt is hotter than the last.
export const HEAT_K = [650, 3200] as const;
const HEAT_STEPS = 254;
export const heatCode = (kelvin: number) => kelvin <= HEAT_K[0] ? 0
  : 1 + Math.round(HEAT_STEPS * Math.min(1, (1 / HEAT_K[0] - 1 / kelvin) / (1 / HEAT_K[0] - 1 / HEAT_K[1])));
export const heatKelvin = (code: number) => 1 / (1 / HEAT_K[0] - Math.max(code - 1, 0) / HEAT_STEPS * (1 / HEAT_K[0] - 1 / HEAT_K[1]));
// source: eight shares of four bits in one word, fifteen parts in all
const PARTS = 15, SHARE_BITS = 4;

// source: Roberts 2018, The unreasonable effectiveness of quasirandom sequences, the plane's sequence of the plastic number
const ASIDE = [.7548776662, .5698402910] as const;
// source: OURS, each texel rounds its soils at another place than those beside it, so that a soil that grows by less than a part comes in texel by texel and not along a line
export const roundsAt = (x: number, y: number) => ((x & 0xffff) * ASIDE[0] + (y & 0xffff) * ASIDE[1]) % 1;
export function packCoverShares(shares: ArrayLike<number>, rounds = .5): number {
  let total = 0, sum = 0, used = 0, word = 0;
  for (let i = 0; i < shares.length; i++) sum += shares[i]!;
  if (!(sum > 0)) return 0;
  for (let i = 0; i < shares.length; i++) {
    total += shares[i]!;
    const end = total >= sum * (1 - 1e-12) ? PARTS : Math.floor(PARTS * total / sum + rounds);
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

const isTold = (codes: Uint8Array) => {
  const words = new Uint32Array(codes.buffer, codes.byteOffset, HEAT_WORDS);
  for (let k = 0; k < HEAT_WORDS; k++) if (words[k]) return true;
  return false;
};

// source: soils in the low eight bits, the highest says that a page has fields of its own
export const FIELDS_PRESENT = 0x80000000;
export const HEAT_PRESENT = 0x40000000, TONE_PRESENT = 0x20000000;
export function soilsPresent(relief: Float32Array): number {
  let present = 0;
  for (let k = FIELDS_AT; k < FIELDS_AT + FIELD_SIDE ** 2 && !present; k++) if (relief[k] !== 0) present = FIELDS_PRESENT;
  if (isTold(heatOf(relief))) present |= HEAT_PRESENT;
  if (isTold(toneOf(relief))) present |= TONE_PRESENT;
  if (!isPainted(relief)) {
    const cover = coverOf(relief);
    let all = 0;
    for (let k = 0; k < cover.length; k++) all |= cover[k]!;
    for (let i = 0; i < 8; i++) if (all >>> SHARE_BITS * i & PARTS) present |= 1 << i;
  }
  return present >>> 0;
}

// source: barycentric interpolation on the two triangles of gridFaces, retaining the maker's residual in metres.
export function pageRelief(page: Pick<Page, 'height'>, side: number, texelM: number) {
  const result = new Float32Array(RELIEF_WORDS);
  const offsets = result.subarray(BOUNDS_WORDS, COVER_AT);
  const step = CELLS / side;
  const { height } = page;
  let bendM = 0;
  for (let b = 0; b < CELLS; b += step) for (let a = 0; a < CELLS; a += step) {
    const corner = (x: number, y: number) => height[2 * ((y + 1) * STORE + x + 1)]!;
    const own = corner(a, b), right = corner(a + step, b), down = corner(a, b + step), far = corner(a + step, b + step);
    bendM = Math.max(bendM, Math.abs(own + far - right - down) / step);
    const wide = a + step === CELLS ? step : step - 1, tall = b + step === CELLS ? step : step - 1;
    for (let y = 0; y <= tall; y++) for (let x = 0, at = (b + y + 1) * STORE + a + 1; x <= wide; x++, at++) {
      const u = x / step, v = y / step;
      const base = u + v <= 1 ? (1 - u - v) * own + u * right + v * down : (u + v - 1) * far + (1 - v) * right + (1 - u) * down;
      offsets[at] = height[2 * at]! - base;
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
  for (let k = 0; k < TEXELS_PER_PAGE; k++) offsets[k] = height[2 * k]!;
  // source: the highest corner of each block in the heights of its page, what a ray must clear to pass over it
  for (let b = 0; b < BLOCKS_PER_PAGE; b++) {
    const x0 = b % BLOCK_SIDE * BLOCK_CELLS, y0 = Math.floor(b / BLOCK_SIDE) * BLOCK_CELLS;
    let topM = -Infinity;
    for (let y = y0; y <= y0 + BLOCK_CELLS; y++) for (let x = x0, at = (y + 1) * STORE + x0 + 1; x <= x0 + BLOCK_CELLS; x++, at++) if (offsets[at]! > topM) topM = offsets[at]!;
    result[4 + 4 * b + 3] = topM;
  }
  return result;
}

export interface Sheet { readonly relief: Float32Array; readonly middleM: number }
export interface SheetPart { readonly sheet: Sheet; readonly levels: number; readonly weights?: Float64Array }

export function cornerSheet(heightM: ArrayLike<number>, shares: ArrayLike<number>, fieldsAt: (corner: number) => Omit<TexelFields, 'slopeVariance'>, side: number, texelM: number): Sheet {
  const across = side + 1, count = heightM.length, soils = shares.length / count, step = CELLS / side, middleM = heightM[count >> 1]!;
  const height = new Float32Array(2 * TEXELS_PER_PAGE), cover = new Uint32Array(TEXELS_PER_PAGE), parts = new Float64Array(Math.min(8, soils));
  const square = (n: number) => Math.min(side - 1, Math.max(0, Math.floor(n / step))), told = soils > 0 && soils <= 8;
  let even = told;
  for (let k = soils; even && k < shares.length; k++) even = shares[k] === shares[k - soils];
  if (even) cover.fill(packCoverShares(Array.from({ length: soils }, (_, k) => shares[k]!)));
  for (let y = 0, at = 0; y < STORE; y++) {
    const b = square(y - 1), t = (y - 1) / step - b, row = b * across;
    for (let x = 0; x < STORE; x++, at++) {
      const a = square(x - 1), s = (x - 1) / step - a, o = row + a, under = o + across;
      const above = heightM[o]! + s * (heightM[o + 1]! - heightM[o]!), below = heightM[under]! + s * (heightM[under + 1]! - heightM[under]!);
      height[2 * at] = above + t * (below - above) - middleM;
      if (!told || even) continue;
      const p = Math.min(1, Math.max(0, s)), q = Math.min(1, Math.max(0, t));
      for (let k = 0; k < soils; k++) parts[k] = (1 - q) * ((1 - p) * shares[o * soils + k]! + p * shares[(o + 1) * soils + k]!) + q * ((1 - p) * shares[under * soils + k]! + p * shares[(under + 1) * soils + k]!);
      cover[at] = packCoverShares(parts);
    }
  }
  const relief = pageRelief({ height }, side, texelM), given = Array.from({ length: count }, (_, o) => fieldsAt(o));
  coverOf(relief).set(cover);
  for (let y = 0; y < FIELD_SIDE; y++) for (let x = 0; x < FIELD_SIDE; x++) {
    const a = square(2 * x), b = square(2 * y), s = 2 * x / step - a, t = 2 * y / step - b, o = b * across + a;
    const [p, q, r, w] = [given[o]!, given[o + 1]!, given[o + across]!, given[o + across + 1]!];
    const mean = (of: 'wet' | 'pebbles' | 'water') => (1 - t) * ((1 - s) * p[of] + s * q[of]) + t * ((1 - s) * r[of] + s * w[of]);
    packFields(relief, x, y, { slopeVariance: 0, wet: mean('wet'), pebbles: mean('pebbles'), water: mean('water') });
  }
  return { relief, middleM };
}

export function sameHeights(a: Sheet, b: Sheet): boolean {
  const mine = heightsOf(a.relief), other = heightsOf(b.relief);
  return a.middleM === b.middleM && mine.length === other.length && mine.every((heightM, k) => heightM === other[k]);
}

export function sheetsApartM(own: Sheet, above: Sheet, levels: number, { i, j }: { readonly i: number; readonly j: number }) {
  const wide = 2 ** levels, mine = heightsOf(own.relief), from = heightsOf(above.relief);
  let most = 0;
  for (let y = 0; y <= CELLS; y += 5) for (let x = 0; x <= CELLS; x += 5) {
    const u = 1 + (i % wide * CELLS + x) / wide, v = 1 + (j % wide * CELLS + y) / wide, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, o = b * STORE + a;
    const h = (1 - t) * ((1 - s) * from[o]! + s * from[o + 1]!) + t * ((1 - s) * from[o + STORE]! + s * from[o + STORE + 1]!);
    most = Math.max(most, Math.abs(own.middleM + mine[(y + 1) * STORE + x + 1]! - above.middleM - h));
  }
  return most;
}

export function sheetAtM({ relief, middleM }: Sheet, x: number, y: number) {
  const a = Math.min(CELLS - 1, Math.max(0, Math.floor(x))), b = Math.min(CELLS - 1, Math.max(0, Math.floor(y))), s = x - a, t = y - b, o = BOUNDS_WORDS + (b + 1) * STORE + a + 1;
  return middleM + (1 - t) * ((1 - s) * relief[o]! + s * relief[o + 1]!) + t * ((1 - s) * relief[o + STORE]! + s * relief[o + STORE + 1]!);
}

interface Along { readonly at: Int32Array; readonly part: Float64Array }
interface Paint { readonly soils: Uint32Array; readonly x: Along; readonly y: Along; readonly weights?: Float64Array }
const four = new Uint32Array(4), share4 = new Float64Array(4);
// source: painted.wgsl and cover.wgsl, the chip draws what lies between four texels by its distance from each, so a finer page takes it from a wider one in the same way; says whether the four are one
function fourOver(words: Uint32Array, across: number, s: number, down: number, t: number, wide: number) {
  const o = down * wide + across;
  four[0] = words[o]!; four[1] = s ? words[o + 1]! : four[0]!; four[2] = t ? words[o + wide]! : four[0]!; four[3] = s && t ? words[o + wide + 1]! : s ? four[1]! : four[2]!;
  share4[0] = (1 - s) * (1 - t); share4[1] = s * (1 - t); share4[2] = (1 - s) * t; share4[3] = s * t;
  return four[1] === four[0] && four[2] === four[0] && four[3] === four[0];
}
const byteMean = (shift: number) => share4[0]! * (four[0]! >>> shift & 255) + share4[1]! * (four[1]! >>> shift & 255) + share4[2]! * (four[2]! >>> shift & 255) + share4[3]! * (four[3]! >>> shift & 255);
// source: packPaint, colours are mixed as the light they send back and not as its root; a sheet of soils has no say in them, and where none that is painted stands they come from the finest of those
function paintsMixed(paints: readonly Paint[]) {
  const out = new Uint32Array(TEXELS_PER_PAGE), last = paints.at(-1)!;
  for (let y = 0, at = 0; y < STORE; y++) for (let x = 0; x < STORE; x++, at++) {
    let all = 0, r = 0, g = 0, b = 0, rough = 0;
    const lay = ({ soils, x: across, y: down }: Paint, w: number) => {
      fourOver(soils, across.at[x]!, across.part[x]!, down.at[y]!, down.part[y]!, STORE);
      all += w; r += w * byteMean(0) ** 2; g += w * byteMean(8) ** 2; b += w * byteMean(16) ** 2; rough += w * byteMean(24);
    };
    for (const one of paints) { const w = Math.max(0, one.weights?.[at] ?? 1); if (w) lay(one, w); }
    if (!all) lay(last, 1);
    out[at] = (Math.round(Math.sqrt(r / all)) | Math.round(Math.sqrt(g / all)) << 8 | Math.round(Math.sqrt(b / all)) << 16 | Math.max(1, Math.round(rough / all)) << 24) >>> 0;
  }
  return out;
}

// source: OURS, the one word of a page that is the same all over, as most are seen from high up
function oneWord(words: Uint32Array) {
  const first = words[0]!;
  for (let k = 1; k < words.length; k++) if (words[k] !== first) return undefined;
  return first;
}
const oneOf = (words: readonly (number | undefined)[]) => words.every(word => word === words[0]) ? words[0] : undefined;

const total = new Float64Array(TEXELS_PER_PAGE), upper = new Float64Array(STORE), lower = new Float64Array(STORE);
// source: Clark 1976, a page seen through the window of one some levels above it; each texel has its own share of each
export function blendSheets(parts: readonly SheetPart[], { i, j }: { readonly i: number; readonly j: number }, side: number, texelM: number): Sheet {
  const only = parts.length === 1 ? parts[0]! : undefined;
  if (only && !only.levels && !only.weights) return only.sheet;
  const read = parts.map(({ sheet, levels, weights }) => {
    const wide = 2 ** levels, x0 = i % wide * CELLS, y0 = j % wide * CELLS, along = (from: number): Along => {
      const at = new Int32Array(STORE), part = new Float64Array(STORE);
      for (let n = 0; n < STORE; n++) {
        const u = 1 + (from + n - 1) / wide;
        at[n] = Math.min(STORE - 2, Math.floor(u));
        part[n] = u - at[n]!;
      }
      return { at, part };
    };
    return { wide, x0, y0, x: along(x0), y: along(y0), heights: heightsOf(sheet.relief), soils: coverOf(sheet.relief), planes: [heatOf(sheet.relief), toneOf(sheet.relief)], fields: fieldsOf(sheet.relief), middleM: sheet.middleM, weights, painted: isPainted(sheet.relief) };
  });
  const sum = total.fill(0);
  for (const { wide, x: across, y: down, heights, middleM, weights } of read) if (wide === 1) {
    for (let at = 0; at < TEXELS_PER_PAGE; at++) sum[at]! += (weights ? weights[at]! : 1) * (middleM + heights[at]!);
  } else {
    const along = (row: number, out: Float64Array) => {
      for (let x = 0; x < STORE; x++) { const o = row * STORE + across.at[x]!; out[x] = heights[o]! + across.part[x]! * (heights[o + 1]! - heights[o]!); }
      return out;
    };
    let above = along(down.at[0]!, upper), below = along(down.at[0]! + 1, lower);
    for (let y = 0, at = 0; y < STORE; y++) {
      const t = down.part[y]!, moved = y && down.at[y]! - down.at[y - 1]!;
      if (moved) { const free = above; above = below; below = along(down.at[y]! + 1, free); }
      for (let x = 0; x < STORE; x++, at++) {
        const w = weights ? weights[at]! : 1;
        if (w) sum[at]! += w * (middleM + (above[x]! + t * (below[x]! - above[x]!)));
      }
    }
  }
  const middleM = sum[(CELLS / 2 + 1) * STORE + CELLS / 2 + 1]!, height = new Float32Array(2 * TEXELS_PER_PAGE), cover = new Uint32Array(TEXELS_PER_PAGE), mixed = new Float64Array(8), word = oneOf(read.map(({ soils }) => oneWord(soils)));
  for (let at = 0; at < TEXELS_PER_PAGE; at++) height[2 * at] = sum[at]! - middleM;
  if (word !== undefined) cover.fill(word);
  else for (let y = 0, at = 0; y < STORE; y++) for (let x = 0; x < STORE; x++, at++) {
    let first = -1, alike = true;
    for (let k = 0; k < read.length; k++) {
      const { weights, soils, x: across, y: down } = read[k]!;
      if (weights && !weights[at]) continue;
      if (!fourOver(soils, across.at[x]!, across.part[x]!, down.at[y]!, down.part[y]!, STORE)) { alike = false; break; }
      if (first < 0) first = four[0]!;
      else if (four[0] !== first) { alike = false; break; }
    }
    if (alike) { cover[at] = first; continue; }
    mixed.fill(0);
    for (const one of read) {
      const w = Math.max(0, one.weights?.[at] ?? 1);
      if (!w) continue;
      fourOver(one.soils, one.x.at[x]!, one.x.part[x]!, one.y.at[y]!, one.y.part[y]!, STORE);
      for (let k = 0; k < 4; k++) { const part = w * share4[k]!; if (part) for (let n = 0; n < 8; n++) mixed[n]! += part * (four[k]! >>> SHARE_BITS * n & PARTS); }
    }
    cover[at] = packCoverShares(mixed);
  }
  const relief = pageRelief({ height }, side, texelM), to = fieldsOf(relief), paints = read.filter(({ painted }) => painted);
  if (paints.length) setPaint(relief, paintsMixed(paints));
  else coverOf(relief).set(cover);
  [heatOf(relief), toneOf(relief)].forEach((plane, k) => {
    if (!read.some(({ planes }) => isTold(planes[k]!))) return;
    // source: cover.wgsl pageTone, a page that tells no tone is drawn as its soils are, so beside one that does it counts as that and not as nothing, which would be the darkest tone of all
    const untold = k === 1 ? toneOver(1) : 0;
    for (let y = 0, at = 0; y < STORE; y++) for (let x = 0; x < STORE; x++, at++) {
      let sum = 0;
      for (const { planes, x: across, y: down, weights } of read) {
        const from = planes[k]!, w = Math.max(0, weights?.[at] ?? 1), o = down.at[y]! * STORE + across.at[x]!, s = across.part[x]!, t = down.part[y]!;
        if (!w) continue;
        const code = (n: number) => from[n]! || untold;
        sum += w * ((1 - t) * ((1 - s) * code(o) + s * code(o + 1)) + t * ((1 - s) * code(o + STORE) + s * code(o + STORE + 1)));
      }
      plane[at] = Math.round(sum);
    }
  });
  const field = oneOf(read.map(({ fields }) => oneWord(fields)));
  if (field !== undefined) { to.fill(field); return { relief, middleM }; }
  const nodes = read.map(({ wide, x0, y0 }) => [x0, y0].map(from => {
    const u = Float64Array.from({ length: FIELD_SIDE }, (_, n) => (from / 2 + n) / wide), at = Int32Array.from(u, x => Math.min(FIELD_SIDE - 2, Math.floor(x)));
    return { at, part: u.map((x, n) => x - at[n]!) };
  }));
  for (let y = 0, node = 0; y < FIELD_SIDE; y++) for (let x = 0; x < FIELD_SIDE; x++, node++) {
    const at = (2 * y + 1) * STORE + 2 * x + 1;
    let first = -1, alike = true, wet = 0, slopes = 0, pebbles = 0, water = 0;
    for (let k = 0; k < read.length; k++) {
      const { weights, fields } = read[k]!, w = weights ? weights[at]! : 1, [across, down] = nodes[k]!;
      if (!w) continue;
      const same = fourOver(fields, across!.at[x]!, across!.part[x]!, down!.at[y]!, down!.part[y]!, FIELD_SIDE);
      if (first < 0) first = four[0]!;
      alike &&= same && four[0] === first;
      slopes += w * byteMean(0); wet += w * byteMean(8); pebbles += w * byteMean(16); water += w * byteMean(24);
    }
    to[node] = alike ? first : (byte(slopes / 255) | byte(wet / 255) << 8 | byte(pebbles / 255) << 16 | byte(water / 255) << 24) >>> 0;
  }
  return { relief, middleM };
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
