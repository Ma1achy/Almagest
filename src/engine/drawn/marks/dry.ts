/**
 * Dry media: chalk, pencil, graphite. A mark is pressure, not colour: pressures add up on the page, and at the end the paper's tooth decides what sticks.
 * So a broad stroke of the side leaves a grain, two over each other close it, and a rub pushes what lies there into the hollows.
 */
import { noise1, unit } from '../placement/chance';
import type { Hand } from '../placement/grow';
import type { Stroke } from '../hand';
import type { InkPage, Rgb } from '../page/index';

export interface Dry { /** Share of a light touch the hollows refuse. */ tooth: number; /** Most the medium can cover: graphite never gets black. */ most: number; /** Loose dust pushed into the hollows, and how far it is rubbed, in pixels. */ dust: number; rub: number; /** Pressure of one mark, and how gradually the tooth takes it. */ press: number; soft: number }
export const DRY = { chalk: { tooth: .92, most: .96, dust: .3, rub: 9, press: 1, soft: .16 }, pencil: { tooth: .85, most: .82, dust: .05, rub: 3, press: .85, soft: .22 }, graphite: { tooth: .9, most: .8, dust: .16, rub: 5, press: .5, soft: .6 } } as const satisfies Record<string, Dry>;

export const dryFor = (id: string): Dry | undefined => id === 'chalk' ? DRY.chalk : id === 'pencil' ? DRY.pencil : id === 'graphite' ? DRY.graphite : undefined;

/** The side of the stick: a wide soft band whose streaks run with it, pressed harder on one edge. `path` in pixels; `press` 0 to 1. */
export function side(page: InkPage, s: Stroke, press: number, ink: Rgb, seed: number, strips = 5) {
  const n = s.n; if (n < 2) return; const edge = unit(seed, 71) < .5 ? -1 : 1, before = page.marks;
  for (let k = 0; k < strips; k++) { const f = (k + .5) / strips * 2 - 1, x = new Float32Array(n), y = new Float32Array(n), w = new Float32Array(n), a = press * (.62 + .3 * f * edge + .55 * (unit(seed, 72 + k) - .5)); if (a <= .03) continue;
    const from = Math.floor(unit(seed, 80 + k) * .12 * n), to = n - Math.floor(unit(seed, 90 + k) * .14 * n); let m = 0;
    for (let i = from; i < to; i++) { const p = Math.max(i - 1, 0), q = Math.min(i + 1, n - 1), dx = s.x[q]! - s.x[p]!, dy = s.y[q]! - s.y[p]!, l = Math.hypot(dx, dy) || 1, o = f * s.w[i]! / 2; x[m] = s.x[i]! - dy / l * o; y[m] = s.y[i]! + dx / l * o; w[m] = s.w[i]! / strips * (1.12 + .35 * noise1(seed + k, i / 9)); m++; }
    page.stroke({ x, y, w, n: m }, ink, Math.min(a, 1)); }
  page.marks = before + 1;
}
/** A path for the side of the stick: the hand's own bend and wander at that width, without its pen's weight. */
export const broad = (hand: Hand | null, path: number[], width: number, seed: number): Stroke => { const n = path.length / 2, out = { x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), n }; const h = hand?.stroke(path, Math.min(width, 5), seed, 'any', 1); for (let i = 0; i < n; i++) { out.x[i] = h ? h.x[i]! : path[2 * i]!; out.y[i] = h ? h.y[i]! : path[2 * i + 1]!; const e = Math.min(i, n - 1 - i) / Math.max(1, n - 1); out.w[i] = width * (.72 + .28 * Math.min(1, e * 8)) * (1 + .12 * noise1(seed + 3, i / 12)); } return out; };

/** Pressure into chalk: after the last mark, before the paper. `size`: side of the tooth's square. */
export function settle(page: InkPage, tooth: Float32Array, size: number, d: Dry) {
  const { w, h, ink } = page; let soft = Float32Array.from(ink); if (d.dust) for (let pass = 0; pass < 2; pass++) for (const across of [true, false]) { const out = new Float32Array(soft.length), r = d.rub, N = across ? w : h, M = across ? h : w, step = 4 * (across ? 1 : w), line = 4 * (across ? w : 1); for (let j = 0; j < M; j++) for (let c = 0; c < 4; c++) { let v = 0; const at = (i: number) => soft[j * line + Math.min(N - 1, Math.max(0, i)) * step + c]!; for (let i = -r; i <= r; i++) v += at(i); for (let i = 0; i < N; i++) { out[j * line + i * step + c] = v / (2 * r + 1); v += at(i + r + 1) - at(i - r); } } soft = out; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 4 * (y * w + x), p = ink[o + 3]!, q = soft[o + 3]! * d.dust; if (p < .002 && q < .002) continue; const t = tooth[(y % size) * size + x % size]!, stick = Math.min(1, Math.max(0, (t - 1 + p * 1.1) / d.soft + .5 * Math.min(1, p / .3))), a = p * (1 - d.tooth) + d.tooth * stick * Math.min(1, .5 + .62 * p), dust = q * (.55 + .45 * (1 - t)), all = Math.min(d.most, 1 - (1 - a) * (1 - dust)), rgb = (c: number) => (p > .002 ? ink[o + c]! / p * a : 0) + (soft[o + 3]! > .002 ? soft[o + c]! / soft[o + 3]! * dust : 0), sum = a + dust || 1; for (let c = 0; c < 3; c++) ink[o + c] = rgb(c) / sum * all; ink[o + 3] = all; }
}
