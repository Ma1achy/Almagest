import type { Vector3 } from '../../../src/core/physics/matter/types';
import { compareViews, coverLot as lotOf } from '../../../src/engine/simulate/surface/measure';
import { drawBunches } from '../../../src/engine/simulate/surface/bunches';
import { facesOf } from '../../../src/engine/simulate/solid/geometry/bodies';
import { CORNER } from '../../../src/makers/life/flora/pack';
import type { Made } from '../../../src/makers/shared/records/things';
import type { SpraySize } from '../../../src/engine/simulate/life/tree/sprays';
import type { Sprays } from '../../../src/engine/simulate/life/tree/drawn';

/** Triangles by three corners of their own each, what they are made of, how open to the sky they are and, where it is not their own, the way they face. */
export interface Piece { readonly p: ArrayLike<number>; readonly f: ArrayLike<number>; readonly wood: (triangle: number) => boolean; readonly open: (triangle: number) => number; readonly up?: (triangle: number) => ArrayLike<number>; readonly share?: (triangle: number) => number }
export type Look = (show: (piece: Piece) => void) => void;
export const ofWood = ({ p, f }: { p: ArrayLike<number>; f: ArrayLike<number> }): Piece => ({ p, f, wood: () => true, open: () => 0.6 });
export const ofBunches = (leaves: Made): Look => show => drawBunches(leaves, ({ p, f, light, twig }) => show({ p, f, wood: t => twig[f[3 * t]!]! > 0.5, open: t => (light![f[3 * t]!]! - 0.25) / 0.75 }));
/** How much of what is seen of the leaves and the blossom of a crown is blossom, as the mean over all sides. */
export function blossomSeen(leaves: Made, reachM: number, side: number): number {
  const of = (marked: (s: { readonly twig: Float32Array; readonly tip: Uint8Array }, v: number) => boolean) => seenFrom([show => drawBunches(leaves, s => show({ p: s.p, f: s.f, wood: t => marked(s, s.f[3 * t]!), open: () => 1 }))], reachM, side);
  const count = (seen: readonly Seen[], of: 'wood' | 'covered') => seen.reduce((sum, one) => sum + one[of].reduce((a, b) => a + b, 0), 0), tips = of((s, v) => !!s.tip[v]), twigs = of((s, v) => s.twig[v]! > 0.5);
  return count(tips, 'wood') / Math.max(1, count(tips, 'covered') - count(twigs, 'wood'));
}
export const ofTimber = (wood: Made): Look => show => show(ofWood(facesOf(wood, CORNER)));
export const ofSprays = ({ held, ups, stuffs, open, times }: Sprays, size: number, share = 1): Look => show => { const more = times(size); show({ ...held(size), share: t => Math.min(1, share * more[t >> 1]!), wood: t => stuffs[t >> 1] === 2, open: t => open[t >> 1]!, up: t => ups.subarray(3 * (t >> 1), 3 * (t >> 1) + 3) }); };

function pictureOf(side: number, widthM: number, axis: 1 | 2, middle: Vector3) {
  const depth = new Float32Array(side * side).fill(-Infinity), mark = new Float32Array(side * side), x = (axis + 1) % 3, y = (axis + 2) % 3, k = side / widthM, ox = side / 2 - k * middle[x]!, oy = side / 2 - k * middle[y]!;
  function draw(p: Float32Array, marks: Float32Array | undefined, shares: ((triangle: number) => number) | undefined, first: number) {
    for (let t = 0; t < p.length; t += 9) {
      const share = shares?.(t / 9) ?? 1;
      const ax = ox + k * p[t + x]!, ay = oy + k * p[t + y]!, bx = ox + k * p[t + 3 + x]!, by = oy + k * p[t + 3 + y]!, cx = ox + k * p[t + 6 + x]!, cy = oy + k * p[t + 6 + y]!, ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay, det = ux * vy - uy * vx;
      if (!det) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(side - 1, Math.max(ax, bx, cx) - 0.5), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(side - 1, Math.max(ay, by, cy) - 0.5), za = p[t + axis]!, zb = p[t + 3 + axis]! - za, zc = p[t + 6 + axis]! - za, own = first + Math.floor(t / 18);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const u = ((i + 0.5 - ax) * vy - (j + 0.5 - ay) * vx) / det, v = ((j + 0.5 - ay) * ux - (i + 0.5 - ax) * uy) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const d = za + u * zb + v * zc, at = j * side + i;
        if (d <= depth[at]! || share < 1 && lotOf(own, at) >= share) continue;
        depth[at] = d; mark[at] = marks ? marks[t / 3]! : 0;
      }
    }
  }
  return { draw, depth, mark };
}

// source: OURS, four sides an eighth of a turn apart, which are eight with those that see them from behind, and the sky's side
const SIDES = [0, 0.25, 0.5, 0.75].map(turn => turn * Math.PI), SUN: Vector3 = [0.48, -0.57, 0.67], CELLS = 6, BLOCKS = 24, LEAST = 0.02;
// source: ESTIMATE, a leaf lets through half of what it throws back, and the sky gives a third of the light
const THROUGH = 0.5, SKY = 0.35, WOOD = 10;
export interface Seen { readonly side: number; readonly covered: Uint8Array; readonly wood: Uint8Array; readonly light: Float32Array }
export function seenFrom(looks: readonly Look[], reachM: number, side: number, turns: readonly (number | undefined)[] = [...SIDES, undefined]): Seen[] {
  const views = turns.map(turn => ({ turn, view: pictureOf(side, 2 * reachM, turn === undefined ? 2 : 1, [0, 0, reachM / 2]) }));
  let pieces = 0;
  const show = ({ p, f, wood, open, up, share }: Piece) => {
    const first = pieces; pieces += f.length;
    const count = f.length, bare = new Float32Array(3 * count), faces = new Float32Array(count), lit = new Float32Array(count / 3), q = new Float32Array(3 * count), mark = new Float32Array(count);
    for (let i = 0; i < count; i++) { const o = 3 * f[i]!; bare[3 * i] = p[o]!; bare[3 * i + 1] = p[o + 1]!; bare[3 * i + 2] = p[o + 2]!; }
    for (let t = 0; t < count; t += 3) {
      const o = 3 * t, own = up?.(t / 3), ex = bare[o + 3]! - bare[o]!, ey = bare[o + 4]! - bare[o + 1]!, ez = bare[o + 5]! - bare[o + 2]!, gx = bare[o + 6]! - bare[o]!, gy = bare[o + 7]! - bare[o + 1]!, gz = bare[o + 8]! - bare[o + 2]!;
      const x = own ? own[0]! : ey * gz - ez * gy, y = own ? own[1]! : ez * gx - ex * gz, z = own ? own[2]! : ex * gy - ey * gx, long = Math.hypot(x, y, z) || 1;
      faces[t] = x / long; faces[t + 1] = y / long; faces[t + 2] = z / long; lit[t / 3] = open(t / 3);
    }
    for (const { turn, view } of views) {
      const c = Math.cos(turn ?? 0), s = Math.sin(turn ?? 0), tx = turn === undefined ? 0 : s, ty = turn === undefined ? 0 : c, tz = turn === undefined ? 1 : 0;
      for (let o = 0; o < 3 * count; o += 3) { const x = bare[o]!, y = bare[o + 1]!; q[o] = c * x - s * y; q[o + 1] = s * x + c * y; q[o + 2] = bare[o + 2]!; }
      for (let t = 0; t < count; t += 3) {
        const x = faces[t]!, y = faces[t + 1]!, z = faces[t + 2]!, sun = x * SUN[0] + y * SUN[1] + z * SUN[2], bark = wood(t / 3);
        mark[t] = mark[t + 1] = mark[t + 2] = (bark ? WOOD : 0) + SKY * lit[t / 3]! + (1 - SKY) * Math.abs(sun) * (sun * (x * tx + y * ty + z * tz) > 0 ? 1 : bark ? 0 : THROUGH);
      }
      view.draw(q, mark, share, first);
    }
  };
  for (const look of looks) look(show);
  return views.map(({ view }) => {
    const covered = new Uint8Array(side * side), wood = new Uint8Array(side * side), light = new Float32Array(side * side);
    for (let i = 0; i < covered.length; i++) { const m = view.mark[i]!, bark = m >= WOOD; covered[i] = Number(view.depth[i]! > -Infinity); wood[i] = Number(bark); light[i] = bark ? m - WOOD : m; }
    return { side, covered, wood, light };
  });
}

const areaOf = ({ covered }: Seen) => covered.reduce((a, b) => a + b, 0);
/** A tree of sprays from the same sides, its sprays of one size from the sides and of another from above. */
export const seenBySize = (looks: (size: number) => readonly Look[], [side, above]: SpraySize, reachM: number, px: number): Seen[] => [...seenFrom(looks(side), reachM, px, SIDES), ...seenFrom(looks(above), reachM, px, [undefined])];
/** How much of the full tree's cover it has, as the mean of its sides and from above. */
export function coverBeside(full: readonly Seen[], looks: (size: number) => readonly Look[], size: SpraySize, reachM: number): SpraySize {
  const shares = seenBySize(looks, size, reachM, full[0]!.side).map((seen, i) => [areaOf(seen), areaOf(full[i]!)] as const), ratio = (all: typeof shares) => all.reduce((sum, [is]) => sum + is, 0) / Math.max(1, all.reduce((sum, [, was]) => sum + was, 0));
  return [ratio(shares.slice(0, SIDES.length)), ratio(shares.slice(SIDES.length))];
}
/** How far a coarse tree is off in shape and cover, in metres, and its cover beside that of the full one, from the sides and from above. */
export function offFrom(full: readonly Seen[], other: readonly Seen[], reachM: number): { readonly offM: number; readonly sides: number; readonly top: number } {
  const view = ({ covered }: Seen) => { const depth = Float32Array.from(covered, c => c ? 0 : -Infinity), area = covered.reduce((a, b) => a + b, 0); return { area, flux: area, depth }; }, was = full.map(view), is = other.map(view);
  const { projectedM, appearanceM } = compareViews(was.map((v, i) => [v, is[i]!]), 2 * reachM / full[0]!.side), ratio = (from: number, to: number) => is.slice(from, to).reduce((a, v) => a + v.area, 0) / Math.max(1, was.slice(from, to).reduce((a, v) => a + v.area, 0));
  return { offM: Math.max(projectedM, appearanceM), sides: ratio(0, SIDES.length), top: ratio(SIDES.length, SIDES.length + 1) };
}

// source: pipes.gpu.ts, four samples of a pixel in a picture; eight pictures are what a standing eye has after a tenth of a second or so
export const SETTLED = 32;
const SKY_BEHIND = 1.4, BARK = 0.24, GREEN = 0.4;
/** How much the light of a pixel differs from its neighbours where the full tree stands, as the mean over all sides. */
export function grainOf(seen: readonly Seen[], full: readonly Seen[], across: number, samples: number): number {
  const n = Math.max(8, Math.min(full[0]!.side, Math.round(across)));
  const pixels = ({ side, covered, wood, light }: Seen) => { const out = new Float32Array(n * n), crown = new Float32Array(n * n), w = side / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let sum = 0, there = 0; for (let i = 0; i < samples; i++) { const at = Math.min(side - 1, Math.floor((y + (0.6180339887 * i + lotOf(x, y)) % 1) * w)) * side + Math.min(side - 1, Math.floor((x + (i + 0.5) / samples) * w)); there += covered[at]!; sum += covered[at] ? light[at]! * (wood[at] ? BARK : GREEN) : GREEN * SKY_BEHIND; } out[y * n + x] = sum / samples; crown[y * n + x] = there / samples; } return { out, crown }; };
  return Math.sqrt(seen.reduce((total, one, view) => { const { out } = pixels(one), { crown } = pixels(full[view]!); let sum = 0, count = 0; for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const i = y * n + x; if (crown[i]! < LEAST) continue; sum += (out[i]! - out[i + 1]!) ** 2 + (out[i]! - out[i + n]!) ** 2; count += 2; } return total + sum / Math.max(1, count); }, 0) / seen.length);
}

export interface Shows { readonly grain: number; readonly outline: number; readonly sky: number; readonly cover: number; readonly light: number; readonly wood: number }
/** What a coarse tree keeps of the full one: the share of its outline that both have, how far the share of sky is off in the parts of the crown, and its cover, light and share of wood beside those of the full one; the worst of all sides. */
export function keeps(full: readonly Seen[], other: readonly Seen[], across = BLOCKS): Shows {
  const all = full.map((a, i) => {
    const b = other[i]!, { side } = a, box = [side, side, 0, 0];
    for (let at = 0; at < a.covered.length; at++) if (a.covered[at]) { const x = at % side, y = Math.floor(at / side); box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x + 1); box[3] = Math.max(box[3]!, y + 1); }
    const shares = (v: Seen, across: number, x0: number, y0: number, wide: number, high: number) => { const sums = new Float64Array(across * across), counts = new Float64Array(across * across); for (let y = Math.max(0, y0); y < Math.min(side, y0 + high); y++) for (let x = Math.max(0, x0); x < Math.min(side, x0 + wide); x++) { const k = Math.floor((y - y0) / high * across) * across + Math.floor((x - x0) / wide * across); counts[k]!++; sums[k]! += v.covered[y * side + x]!; } return sums.map((s, k) => counts[k] ? s / counts[k]! : 0); };
    const wide = box[2]! - box[0]!, high = box[3]! - box[1]!, blocks = [a, b].map(v => shares(v, BLOCKS, 0, 0, side, side)), cells = [a, b].map(v => shares(v, CELLS, box[0]!, box[1]!, wide, high));
    const both = blocks[0]!.reduce((s, x, k) => s + Math.min(x, blocks[1]![k]!), 0), either = blocks[0]!.reduce((s, x, k) => s + Math.max(x, blocks[1]![k]!), 0), held = cells[0]!.map((x, k) => Math.max(x, cells[1]![k]!) > LEAST ? 1 : 0), off = Math.sqrt(cells[0]!.reduce((s, x, k) => s + (x - cells[1]![k]!) ** 2 * held[k]!, 0) / Math.max(1, held.reduce((s: number, x) => s + x, 0)));
    const sum = (v: Seen) => { let area = 0, light = 0, wood = 0; for (let at = 0; at < v.covered.length; at++) if (v.covered[at]) { area++; light += v.light[at]!; wood += v.wood[at]!; } return { area, light: light / Math.max(1, area), wood: wood / Math.max(1, area) }; }, [was, is] = [sum(a), sum(b)];
    return { outline: both / Math.max(1e-9, either), sky: off, cover: is.area / Math.max(1, was.area) - 1, light: is.light / Math.max(1e-9, was.light) - 1, wood: is.wood - was.wood };
  });
  const far = (k: 'cover' | 'light' | 'wood') => all.reduce((a, b) => Math.abs(b[k]) > Math.abs(a) ? b[k] : a, 0);
  return { grain: grainOf(other, full, across, SETTLED) / Math.max(1e-9, grainOf(full, full, across, SETTLED)), outline: Math.min(...all.map(x => x.outline)), sky: Math.max(...all.map(x => x.sky)), cover: far('cover'), light: far('light'), wood: far('wood') };
}

/** How wide the wood stands about so many places of a trunk, in metres, as the mean of four sides. */
export function widths(wood: Look, places: readonly Vector3[], acrossM: number, side = 384): number[] {
  return places.map(([x, y, h]) => {
    const views = SIDES.map(turn => ({ turn, view: pictureOf(side, acrossM, 1, [Math.cos(turn) * x - Math.sin(turn) * y, Math.sin(turn) * x + Math.cos(turn) * y, h]) }));
    wood(({ p, f }) => { for (const { turn, view } of views) { const c = Math.cos(turn), s = Math.sin(turn), q = new Float32Array(3 * f.length); for (let i = 0; i < f.length; i++) { const o = 3 * f[i]!; q[3 * i] = c * p[o]! - s * p[o + 1]!; q[3 * i + 1] = s * p[o]! + c * p[o + 1]!; q[3 * i + 2] = p[o + 2]!; } view.draw(q, undefined, undefined, 0); } });
    return views.reduce((sum, { view }) => { for (let k = -2; k <= 2; k++) for (let i = 0; i < side; i++) sum += Number(view.depth[side * i + side / 2 + k]! > -Infinity) / 5; return sum; }, 0) / views.length * acrossM / side;
  });
}

// source: OURS, what may differ while a step is shown: its sprays are then some 2 px wide, and the coarsest stands only where a tree is a few tens of pixels high
export const LIMITS = { grain: [1.2, 1.2, 1.2, 1.2], outline: [0.5, 0.7, 0.8, 0.85], sky: [0.2, 0.12, 0.08, 0.06], cover: [0.2, 0.1, 0.1, 0.1], light: [0.15, 0.1, 0.1, 0.1], wood: [0.1, 0.1, 0.1, 0.1] } as const;
/** What of a step is further from the grown tree than it may be. */
export const overLimit = (one: Shows, step: number): (keyof Shows)[] => (Object.keys(LIMITS) as (keyof Shows)[]).filter(k => k === 'outline' ? one[k] < LIMITS[k][step]! : Math.abs(one[k]) > LIMITS[k][step]!);
