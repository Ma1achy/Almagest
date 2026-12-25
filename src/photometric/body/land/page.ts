/**
 * One page of ground: a pure function of face, level, place and seed, made by a worker (or later on the graphics card).
 *
 * height    rg16float   height from the page's middle, m; variance of the slopes left out
 * share     rgba8unorm  shares of the first four substances the head names; what is missing to 1 with the fifth is the head's `rest`
 * state     rgba8unorm  loose cover, wetness, fresh water (both 0 on a dry world; living/relief.ts), share of the fifth substance
 * cover     rgba8unorm  square root of the ground under loose pieces wider than 2 m, 0.5 to 2 m, 12 cm to 0.5 m, and finer
 * horizon   2 x rgba8snorm at every second node: height of the ground's edge in eight compass directions, as root of the sine.
 *           For the light of the sky and far shadow only. Its steps are wider than a sun, so a sun half set is a march's work.
 */
import { CELLS, STORE, direction, nodeAt, texelM } from './cube';
import { FIELDS, listOf, matter, sheet, type Matter, type Sheet, type World } from './relief';
import { add, cross, len, mix, scale, unit } from './noise';
import { PAINTED, PAINT_UM, WIDEST_PAINT_M, paint } from './placed';
import { reflectance } from './spectra';
import { COLOUR_M, strewnPaint } from './strewn';
import type { V3 } from '../light';

export const HALF = CELLS / 2 + 2, DIRECTIONS = 8;
export interface Page {
  height: Float32Array; share: Uint8Array; state: Uint8Array; cover: Uint8Array; horizon: Int8Array;
  midM: number; lowM: number; highM: number;
  /** Tangent of the steepest way between neighbouring nodes: with `highM` it says how far a ray may go. */
  steepest: number;
  /** Rows of the planet's list; `rest` is the mean of the others, one weight for each of the list. */
  names: [number, number, number, number, number]; rest: Float32Array;
}
/** Sheets of coarser nodes about the page, for the horizon. */
const RINGS = 8, REACH_CELLS = 5;

/** Share of the `c`th substance named, at texel `k`. */
export const shareOf = (p: Page, k: number, c: number) => (c < 4 ? p.share[4 * k + c]! : p.state[4 * k + 3]!) / 255;

export function makePage(w: World, face: number, level: number, i: number, j: number): Page {
  const R = w.radiusM, texel = texelM(R, level), W = STORE + 2, x0 = i * CELLS - 2, y0 = j * CELLS - 2, s = sheet(w, face, level, x0, y0, W, W);
  const at = (k: number) => direction(face, nodeAt(level, x0 + k % W), nodeAt(level, y0 + Math.floor(k / W)));
  const by = w.placed && texel < WIDEST_PAINT_M ? paint(w.place!, w.placed.lie, w.placed.level, R, texel, W * W, at, !!w.living) : strewnOn(w, texel, s, W * W, at);
  // On the way out of the place its height goes over into the land's, broad and fine together.
  if (by?.share.some(x => x > 0)) return painted(w, face, level, i, j, s, by);
  const page: Page = { height: new Float32Array(STORE * STORE * 2), share: new Uint8Array(STORE * STORE * 4), state: new Uint8Array(STORE * STORE * 4), cover: new Uint8Array(STORE * STORE * 4),
    horizon: horizons(w, face, level, i, j, s), ...bounds(R, face, level, i, j, (x, y) => s.h[(y + 2) * W + x + 2]!), names: [0, 1, 2, 3, 4], rest: new Float32Array(listOf(w).length) };
  const K = listOf(w).length, shares = new Float64Array(STORE * STORE * K), sum = new Float64Array(K), one: Matter = { share: new Float64Array(K), loose: 0, cover: [0, 0, 0, 0] };
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, d = direction(face, nodeAt(level, x0 + x + 1), nodeAt(level, y0 + y + 1));
    matter(w, d, s, o, steep(w, face, level, s, x + 1, y + 1), texel, one);
    page.height[2 * k] = s.h[o]! - page.midM; page.height[2 * k + 1] = s.lost[o]!;
    shares.set(one.share, k * K);
    one.share.forEach((v, q) => { sum[q]! += v; });
    page.state[4 * k] = Math.round(255 * one.loose);
    if (one.wet !== undefined) { page.state[4 * k + 1] = Math.round(255 * one.wet); page.state[4 * k + 2] = Math.round(255 * one.water!); }
    one.cover.forEach((v, q) => { page.cover[4 * k + q] = Math.round(255 * Math.sqrt(v)); });
  }
  // The five that cover most, by their place in the list; equal amounts in the list's order.
  const top = [...sum.keys()].sort((a, b) => sum[b]! - sum[a]! || a - b), left = top.slice(5), other = left.reduce((a, q) => a + sum[q]!, 0);
  page.names = top.slice(0, 5).sort((a, b) => a - b) as Page['names'];
  for (const q of left) page.rest[q] = other > 0 ? sum[q]! / other : 1 / left.length;
  // The running sum of the whole list is rounded, not each share: pages that name different ones then store the same numbers, and the rest is right too.
  const whole = new Uint8Array(K);
  for (let k = 0; k < STORE * STORE; k++) {
    for (let q = 0, run = 0, last = 0; q < K; q++) { run += shares[k * K + q]!; const now = Math.round(255 * Math.min(run, 1)); whole[q] = now - last; last = now; }
    page.names.forEach((q, c) => { if (c < 4) page.share[4 * k + c] = whole[q]!; else page.state[4 * k + 3] = whole[q]!; });
  }
  return page;
}
/** A page of a world with the old ground all over it: as if a place lay on all of the page, its colours coming in as the texels grow fine. */
function strewnOn(w: World, texel: number, s: Sheet, n: number, at: (k: number) => V3): ReturnType<typeof paint> | null {
  if (!w.strewn || texel >= COLOUR_M[0]) return null;
  const p = strewnPaint(w.strewn, w.seed, w.radiusM, texel, n, at);
  return { share: new Float32Array(n).fill(p.colour), h: Float64Array.from(s.h, (h, k) => h + p.more[k]!), sent: p.sent, way: p.way, water: new Float32Array(n) };
}

const SOILS = new Map<string, number[][]>();
/** A page on which a place lies: the maker's height and colours, the land's own beyond, all as three colours. */
function painted(w: World, face: number, level: number, i: number, j: number, s: Sheet, by: ReturnType<typeof paint>): Page {
  const R = w.radiusM, texel = texelM(R, level), W = STORE + 2, x0 = i * CELLS - 2, y0 = j * CELLS - 2, h = Float64Array.from(s.h, (x, k) => by.share[k]! > 0 ? mix(x, by.h[k]!, by.share[k]!) : x), list = listOf(w), K = list.length;
  const page: Page = { height: new Float32Array(STORE * STORE * 2), share: new Uint8Array(STORE * STORE * 4), state: new Uint8Array(STORE * STORE * 4), cover: new Uint8Array(STORE * STORE * 4),
    horizon: horizons(w, face, level, i, j, { ...s, h }), ...bounds(R, face, level, i, j, (x, y) => h[(y + 2) * W + x + 2]!), names: [PAINTED, 0, 0, 0, 0], rest: new Float32Array(K) };
  const one: Matter = { share: new Float64Array(K), loose: 0, cover: [0, 0, 0, 0] }, key = list.join(), soils = SOILS.get(key) ?? SOILS.set(key, list.map(n => PAINT_UM.map(um => reflectance(n, um)))).get(key)!;
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, p = by.share[o]!;
    // On a living planet the soil of a place is as wet as the land's own there; its colours are the maker's.
    if (p < 1 || w.living) matter(w, direction(face, nodeAt(level, x0 + x + 1), nodeAt(level, y0 + y + 1)), s, o, steep(w, face, level, s, x + 1, y + 1), texel, one);
    page.height[2 * k] = h[o]! - page.midM; page.height[2 * k + 1] = mix(s.lost[o]!, ROUGH, p);
    for (let c = 0; c < 3; c++) { let sent = 0; if (p < 1) one.share.forEach((v, q) => { sent += v * soils[q]![c]!; }); page.share[4 * k + c] = Math.round(255 * Math.sqrt(Math.min(mix(sent, by.sent[3 * o + c]!, p), 1))); }
    page.share[4 * k + 3] = by.way[o]! * 16;
    page.state[4 * k] = 255;
    if (w.living) { page.state[4 * k + 1] = Math.round(255 * (one.wet ?? 0)); page.state[4 * k + 2] = Math.round(255 * (by.water[o]! + (one.water ?? 0) * (1 - p))); }
    one.cover.forEach((v, q) => { page.cover[4 * k + q] = Math.round(255 * Math.sqrt(v * (1 - p))); });
  }
  return page;
}
/** Spread of slope of the maker's soils, all of them (core/src/draw.rs, Oren and Nayar: 0.22), as the shader halves it. */
const ROUGH = 0.44;

/** What holds for a whole page of these heights (m, by the page's own nodes 0 to 64). */
export function bounds(radiusM: number, face: number, level: number, i: number, j: number, h: (x: number, y: number) => number): Pick<Page, 'midM' | 'lowM' | 'highM' | 'steepest'> {
  let lowM = Infinity, highM = -Infinity, steepest = 0;
  const at = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
  for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) {
    const z = h(x, y), p = at(x, y);
    lowM = Math.min(lowM, z); highM = Math.max(highM, z);
    // A cell's plane can be steeper than either of its sides, by their two slopes together.
    let sum = 0;
    for (const [a, b] of [[x + 1, y], [x, y + 1]] as const) if (a <= CELLS && b <= CELLS) sum += (Math.abs(h(a, b) - z) / (len(add(at(a, b), scale(p, -1))) * radiusM)) ** 2;
    steepest = Math.max(steepest, Math.sqrt(2 * sum));
  }
  return { midM: Math.fround((lowM + highM) / 2), lowM, highM, steepest };
}

/** The way the ground rises at a node, as long as the tangent of the slope, over the two nodes on each side. */
function steep(w: World, face: number, level: number, s: Sheet, x: number, y: number): V3 {
  const at = (a: number, b: number) => scale(direction(face, nodeAt(level, s.x0 + a), nodeAt(level, s.y0 + b)), w.radiusM), h = (a: number, b: number) => s.h[b * s.nx + a]!;
  const along = add(at(x + 1, y), scale(at(x - 1, y), -1)), across = add(at(x, y + 1), scale(at(x, y - 1), -1)), a = len(along), b = len(across);
  const p = (h(x + 1, y) - h(x - 1, y)) / a, q = (h(x, y + 1) - h(x, y - 1)) / b, c = (along[0] * across[0] + along[1] * across[1] + along[2] * across[2]) / (a * b);
  return add(scale(along, (p - c * q) / (a * (1 - c * c))), scale(across, (q - c * p) / (b * (1 - c * c))));
}

/** The eight directions about a place: east first, then towards north. */
export function compass(d: V3): V3[] {
  const e = unit(Math.abs(d[2]) < 0.999999 ? cross([0, 0, 1], d) : [0, 1, 0]), n = cross(d, e);
  return Array.from({ length: DIRECTIONS }, (_, k) => { const a = k * Math.PI / 4; return add(scale(e, Math.cos(a)), scale(n, Math.sin(a))); });
}

/** Ground at distance D is read on the level whose texel is about D / 3, so what is far costs few places. */
function horizons(w: World, face: number, level: number, i: number, j: number, own: Sheet): Int8Array {
  const R = w.radiusM, texel = texelM(R, level), rings = [own], out = new Int8Array(HALF * HALF * DIRECTIONS), far = Math.min(Math.sqrt(2 * R * 2.5e4), 0.35 * R);
  for (let k = 1; k <= Math.min(RINGS, level); k++) {
    const a = 2 ** k, x0 = Math.floor(i * CELLS / a) - REACH_CELLS, y0 = Math.floor(j * CELLS / a) - REACH_CELLS;
    rings.push(sheet(w, face, level - k, x0, y0, Math.floor((i + 1) * CELLS / a) + REACH_CELLS + 3 - x0, Math.floor((j + 1) * CELLS / a) + REACH_CELLS + 3 - y0));
  }
  const last = rings.length - 1, half = CELLS / 2 * 2 ** level;
  for (let y = 0; y < HALF; y++) for (let x = 0; x < HALF; x++) {
    const X = i * CELLS + 2 * (x - 1), Y = j * CELLS + 2 * (y - 1), a = X - own.x0, b = Y - own.y0;
    if (a < 0 || b < 0 || a >= own.nx || b >= own.ny) continue;
    const d = direction(face, nodeAt(level, X), nodeAt(level, Y)), h0 = own.h[b * own.nx + a]!, ways = compass(d);
    for (let q = 0; q < DIRECTIONS; q++) {
      let top = -1;
      for (let D = 2 * texel; D < far; D *= 1.4) {
        const p = add(scale(d, Math.cos(D / R)), scale(ways[q]!, Math.sin(D / R))), f = face >> 1, front = p[f]! * (face & 1 ? -1 : 1);
        if (front < 0.2) break;
        const k = Math.min(Math.max(Math.round(Math.log2(D / texel / 3)), 0) + 1, last), r = rings[k]!, a = 2 ** k;
        const u = clampTo((p[(f + 1) % 3]! / front + 1) * half / a - r.x0, r.nx), v = clampTo((p[(f + 2) % 3]! / front + 1) * half / a - r.y0, r.ny), iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, o = iv * r.nx + iu;
        const h = (r.h[o]! * (1 - fu) + r.h[o + 1]! * fu) * (1 - fv) + (r.h[o + r.nx]! * (1 - fu) + r.h[o + r.nx + 1]! * fu) * fv;
        const up = (R + h) * Math.cos(D / R) - (R + h0);
        top = Math.max(top, up / Math.hypot(up, (R + h) * Math.sin(D / R)));
      }
      out[(y * HALF + x) * DIRECTIONS + q] = Math.round(127 * Math.sign(top) * Math.sqrt(Math.abs(top)));
    }
  }
  return out;
}
const clampTo = (x: number, n: number) => Math.min(Math.max(x, 0), n - 1.0001);
export { FIELDS };
