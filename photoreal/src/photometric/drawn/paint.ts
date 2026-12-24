/**
 * Wet media. Both read the finished picture's colour, so every wavelength view paints as it shows; what holds still is hung on the scene.
 * Wash: transparent layers over bare paper, light to dark. The edge of a layer is a line of equal darkness of the scene, shaken by noise that belongs to the thing.
 * Dab: opaque strokes of one clean colour on ranked anchors; neighbours lean warm, cool, green and rose in turn and their mean is the scene's own colour.
 */
import { noise3, unit } from './chance';
import type { InkPage } from './page';

/** Encoded sRGB, 0 to 1, three a pixel. */
export interface Picture { w: number; h: number; rgb: Float32Array }
/** Where a point of the page is on its thing, for noise that stays there. A fourth number blends into the next coarser size, for ground that runs from near to far. */
export type Place = (x: number, y: number) => readonly [number, number, number, number?];
const on = (seed: number, q: readonly [number, number, number, number?], k: number) => { const a = noise3(seed, q[0] * k, q[1] * k, q[2] * k), f = q[3]; return f === undefined ? a : a * (1 - f) + f * noise3(seed, q[0] * k / 2, q[1] * k / 2, q[2] * k / 2); };

export function blurred(a: Float32Array, w: number, h: number, ch: number, r: number, rounds = 2): Float32Array {
  let q = a; for (let k = 0; k < rounds; k++) for (const across of [true, false]) { const out = new Float32Array(q.length), N = across ? w : h, M = across ? h : w, st = ch * (across ? 1 : w), ln = ch * (across ? w : 1); for (let j = 0; j < M; j++) for (let c = 0; c < ch; c++) { const at = (i: number) => q[j * ln + Math.min(N - 1, Math.max(0, i)) * st + c]!; let v = 0; for (let i = -r; i <= r; i++) v += at(i); for (let i = 0; i < N; i++) { out[j * ln + i * st + c] = v / (2 * r + 1); v += at(i + r + 1) - at(i - r); } } q = out; } return q; }

/** Twin of key.wgsl: faint light lifted, black turned to indigo, arms and lanes set off against their surroundings. */
export function keyed(p: Picture): Picture & { /** How many times brighter the place was before points were taken out. */ points: Float32Array } {
  const { w, h } = p, n = w * h, night = [.02, .032, .1], lift = (rgb: Float32Array) => { const o = new Float32Array(rgb.length); for (let i = 0; i < rgb.length; i += 3) { const m = Math.max(rgb[i]!, rgb[i + 1]!, rgb[i + 2]!, 1e-4), v = .83 * Math.min(1, m) ** .8 / m; for (let c = 0; c < 3; c++) o[i + c] = rgb[i + c]! * v; } return o; };
  const soft = (by: number, pixels: number) => { const W = Math.ceil(w / by), H = Math.ceil(h / by), a = new Float32Array(3 * W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) for (let c = 0; c < 3; c++) a[3 * (y * W + x) + c]! += p.rgb[3 * (Math.min(h - 1, y * by + j) * w + Math.min(w - 1, x * by + i)) + c]! / by / by; const q = lift(blurred(a, W, H, 3, Math.max(1, Math.round(pixels * Math.min(w, h) / 560 / by)))), l = (x: number, y: number) => { const o = 3 * (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))); return .3 * q[o]! + .59 * q[o + 1]! + .11 * q[o + 2]!; };
    return (x: number, y: number) => { const u = (x + .5) / w * W - .5, v = (y + .5) / h * H - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; return (l(i, j) * (1 - f) + l(i + 1, j) * f) * (1 - g) + (l(i, j + 1) * (1 - f) + l(i + 1, j + 1) * f) * g; }; };
  const near = soft(2, 3), far = soft(4, 14), out = lift(p.rgb), points = new Float32Array(n), grey = (r: number, g: number, b: number) => .3 * r + .59 * g + .11 * b; for (let i = 0; i < n; i++) { const x = i % w, y = Math.floor(i / w), r = Math.min(2.6, Math.max(1 / 2.6, ((near(x, y) + .08) / (far(x, y) + .08)) ** 4.5)); const o = 3 * i, c = [out[o]! * r, out[o + 1]! * r, out[o + 2]! * r], on = (k: number) => night.map((v, j) => Math.min(1, v + (1 - v) * c[j]! * k)) as [number, number, number], base = on(Math.min(1, (2.2 * far(x, y) + .03) / Math.max(1e-4, grey(c[0]!, c[1]!, c[2]!)))); points[i] = grey(...on(1)) / grey(...base); out.set(base, o); } return { w, h, rgb: out, points };
}

export interface WashAsk { /** Darkness (absorbance) at which each layer begins. */ steps?: number[]; /** Pixels the light is softened by first, and how far colours run into each other. */ soft?: number; run?: number; /** 0 to 1: grain in the hollows, darker rims, share of rims lost in wet paper. */ grain?: number; rim?: number; wet?: number; /** How far the wash stops short of the sheet's edge. */ margin?: number; /** A ragged edge instead of the clean line that tape leaves. */ torn?: boolean; /** Paper kept bare: stars under masking fluid. */ bare?: Float32Array; strength?: number; /** How much stronger than the picture its colours are. */ colour?: number }
const PAPER = [.965, .955, .93] as const;
export function wash(p: Picture, place: Place, tooth: Float32Array, size: number, ask: WashAsk = {}): Float32Array {
  const { w, h } = p, steps = ask.steps ?? [.1, .34, .72, 1.25, 1.95], soft = blurred(p.rgb, w, h, 3, ask.soft ?? 4), wide = blurred(p.rgb, w, h, 3, ask.run ?? 22), n = w * h, D = new Float32Array(n), plain = new Float32Array(n), hue = new Float32Array(3 * n), dark = (a: Float32Array, i: number, c: number) => Math.max(0, -Math.log(Math.max(.03, a[3 * i + c]!) / PAPER[c]!));
  const rough = ask.torn ? 1 : 0, mask = new Float32Array(n), m = ask.margin ?? .035 * h; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, edge = Math.min(x, y, w - 1 - x, h - 1 - y); mask[i] = Math.min(1, Math.max(0, (edge - m * (1 + .3 * noise3(71, x / 190, y / 190, 0) * rough + .16 * noise3(72, x / 47, y / 47, 0) * rough + .012 * noise3(70, x / 9, y / 9, 0))) / 2.4 + .5 + (.3 + 1.1 * rough) * (tooth[(y % size) * size + x % size]! - .5))); }
  for (let i = 0; i < n; i++) { const d = (.3 * dark(soft, i, 0) + .55 * dark(soft, i, 1) + .15 * dark(soft, i, 2)) * (ask.strength ?? 1), v = [0, 1, 2].map(c => dark(wide, i, c) * .55 + dark(soft, i, c) * .45), s = .3 * v[0]! + .55 * v[1]! + .15 * v[2]! || 1; for (let c = 0; c < 3; c++) hue[3 * i + c] = s > .02 ? 1 + (v[c]! / s - 1) * (ask.colour ?? 1.25) : 1; const q = place(i % w, Math.floor(i / w)); plain[i] = d; D[i] = d * (1 + .2 * on(73, q, 2.1) + .035 * on(74, q, 5)); }
  const out = new Float32Array(3 * n), deep = new Float32Array(n);
  steps.forEach((t, k) => { const next = steps[k + 1] ?? t + .9, amount = k ? (next - t) * .62 + (t - steps[k - 1]!) * .38 : (steps[1]! + t) / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (D[i]! < t * .55) continue; const gx = D[y * w + Math.min(w - 1, x + 1)]! - D[y * w + Math.max(0, x - 1)]!, gy = D[Math.min(h - 1, y + 1) * w + x]! - D[Math.max(0, y - 1) * w + x]!, g = Math.hypot(gx, gy) / 2, q = place(x, y), wet = Math.min(1, Math.max(0, (on(75 + k, q, 1.6) + 2 * (ask.wet ?? .35) - .8) * 3));
      const g0 = Math.hypot(plain[y * w + Math.min(w - 1, x + 2)]! - plain[y * w + Math.max(0, x - 2)]!, plain[Math.min(h - 1, y + 2) * w + x]! - plain[Math.max(0, y - 2) * w + x]!) / 4, flat = 1 - Math.min(1, Math.max(0, g0 - .0008) / .0035); // nothing changes there: laid wet in wet, without an edge
      const px = (D[i]! - t) / Math.max(g, (.0035 + .3 * flat) * t + .0008), grit = tooth[(y % size) * size + x % size]!, dry = (1 - flat) * (on(85 + k, q, 3.1) > .5 + flat ? (grit - .5) * 5 : (grit - .5) * 1.2), a = Math.min(1, Math.max(0, (px + dry) / (1.4 + 22 * wet) + .5)); if (!a) continue;
      const rim = (ask.rim ?? .5) * (1 - wet) * (1 - flat) * Math.exp(-Math.max(0, px) / 3.2), bloom = .3 * on(95 + k, q, 2.6) + .14 * on(96 + k, q, 9); deep[i]! += amount * a * (1 + rim + bloom); } });
  for (let i = 0; i < n; i++) { const x = i % w, y = Math.floor(i / w), grit = tooth[(y * 2 % size) * size + x * 2 % size]!, v = Math.min(3.1, deep[i]!) * mask[i]! * (1 + (ask.grain ?? .13) * (1 - 2 * grit) * Math.min(1, Math.max(0, deep[i]! - .45) * .9)), b = ask.bare?.[i] ?? 0; for (let c = 0; c < 3; c++) out[3 * i + c] = PAPER[c]! * (1 - .018 * grit) * Math.exp(-v * Math.max(0, hue[3 * i + c]!) * (1 - b)); }
  return out;
}

export interface Dab { x: number; y: number; dir: number; long: number; wide: number; id: number; /** 0 to 3: which way its colour leans. */ lean: number; /** Order of painting. */ over: number; /** Its own colour, if the picture under it belongs to something else. */ rgb?: readonly [number, number, number]; bend?: number; /** 0 to 1: how little paint is on the brush. A dry dab catches only the raised threads, more so towards its end, and shows the layer below. */ dry?: number; /** How thick the paint lies: 0 a stain, 1 a heavy light. */ thick?: number }
/** Four leanings that add up to nothing, each without change of lightness: warm, cool, rose, green. */
const lift = (r: number, g: number, b: number) => { const l = .3 * r + .59 * g + .11 * b; return [r - l, g - l, b - l] as const; }, WARM = lift(.6, .1, -.75), ROSE = lift(.5, -.32, .4);
export const LEAN = [WARM, ROSE, WARM.map(v => -v), ROSE.map(v => -v)] as readonly (readonly number[])[];
/**
 * Measured on eight paintings (tools/drawn/intake/dabs.py): a dab is 0.5 to 1.1 % of the picture's height wide and 2.7 to 5 times as long; inside a hand's breadth colour
 * varies as much as lightness, rose to green as much as warm to cool; the darkest paint has L 20 to 48, never black, and is cool only where the light is. So light keeps its order, and starts higher.
 */
export const DARKEST = [.1, .105, .14] as const;
/** Space is darker than any day he painted: a deep blue, still not black. */
export const DARKEST_SPACE = [.05, .065, .15] as const;
export const raised = (c: number, k: number, space = false) => { const d = (space ? DARKEST_SPACE : DARKEST)[k]!; return d + (1 - d) * c; };
export interface Canvas { w: number; h: number; rgb: Float32Array; high: Float32Array; put: number }
export const canvas = (w: number, h: number, ground: readonly [number, number, number]): Canvas => { const rgb = new Float32Array(3 * w * h); for (let i = 0; i < 3 * w * h; i++) rgb[i] = ground[i % 3]!; return { w, h, rgb, high: new Float32Array(w * h), put: 0 }; };
/** The finished colour of a dab: mean of the picture under it, leaned. The lean is cut to the room the colour has, equally for all four, so that the mean stays. */
export function clean(c: readonly number[], lean: number, amount: number): [number, number, number] { let room = 1; for (const L of LEAN) for (let k = 0; k < 3; k++) { const d = L[k]! * amount; if (d > 0) room = Math.min(room, (1 - c[k]!) / d); else if (d < 0) room = Math.min(room, c[k]! / -d); } const L = LEAN[lean & 3]!; return [0, 1, 2].map(k => c[k]! + L[k]! * amount * Math.max(0, room)) as [number, number, number]; }
export function dab(q: Canvas, d: Dab, c: readonly number[], load = 1) {
  const L = d.long / 2, B = d.wide / 2, ca = Math.cos(d.dir), sa = Math.sin(d.dir), R = Math.hypot(L, B) + 2, k = (d.bend ?? 0) / Math.max(L, 1), rows = Math.max(3, Math.round(d.wide / 1.5)); q.put++; if (B < .4) return;
  for (let y = Math.max(0, Math.floor(d.y - R)); y <= Math.min(q.h - 1, Math.ceil(d.y + R)); y++) for (let x = Math.max(0, Math.floor(d.x - R)); x <= Math.min(q.w - 1, Math.ceil(d.x + R)); x++) {
    const dx = x + .5 - d.x, dy = y + .5 - d.y, u = dx * ca + dy * sa, v = -dx * sa + dy * ca - k * u * u; if (Math.abs(v) > B + 1 || Math.abs(u) > L + 1) continue;
    // Each hair ends in its own place; the brush lands blunt and lifts ragged.
    const row = Math.floor((v / B * .5 + .5) * rows), hair = unit(d.id, 200 + row), hair2 = unit(d.id, 240 + row), round = Math.sqrt(Math.max(0, 1 - (v / (B + .5)) ** 2)), head = -L * (.72 + .28 * round) + L * .1 * hair, tail = L * (.62 + .38 * round) - L * .42 * hair2 * hair2, a = Math.min(1, Math.max(0, Math.min(u - head + .5, tail - u + .5, B - Math.abs(v) + .5))) * load * (d.dry ? Math.min(1, Math.max(0, (unit(d.id, 300 + 11 * row + Math.floor((u + L) / 2.6)) - d.dry * (.25 + .9 * (u + L) / (2 * L))) / .22 + .5)) : 1); if (a <= 0) continue;
    const i = y * q.w + x, t = (u + L) / (2 * L), body = (.55 + .45 * (1 - t)) * (.7 + .6 * hair), ridge = .55 * Math.exp(-(((Math.abs(v) - B * .82) / (.2 * B + .4)) ** 2)) + .5 * Math.exp(-(((u - tail) / (.12 * L + .8)) ** 2)), tint = 1 + .07 * (hair - .5); for (let ch = 0; ch < 3; ch++) q.rgb[3 * i + ch] = q.rgb[3 * i + ch]! * (1 - a) + c[ch]! * tint * a; q.high[i] = q.high[i]! * (1 - .8 * a) + (body + ridge) * Math.min(1.6, B / 3) * a * (d.thick ?? 1); } }
/** Light from the upper left over paint and cloth. */
export function lit(q: Canvas, relief = .16): Float32Array { const { w, h, high } = q, out = new Float32Array(3 * w * h), H = (x: number, y: number) => { const X = Math.min(w - 1, Math.max(0, x)), Y = Math.min(h - 1, Math.max(0, y)), z = high[Y * w + X]!; return z + .16 * Math.sin(X * 2.1) * Math.sin(Y * 2.1) * Math.exp(-z * 2.4); }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = (H(x + 1, y) - H(x - 1, y)) * .6 + (H(x, y + 1) - H(x, y - 1)) * .8, s = Math.min(1.3, Math.max(.72, 1 + relief * g)); for (let c = 0; c < 3; c++) out[3 * (y * w + x) + c] = Math.min(1, q.rgb[3 * (y * w + x) + c]! * s + (s > 1 ? .12 * (s - 1) : 0)); } return out; }

const pen = (a: Float32Array, i: number, c: number, k: number) => { const l = .3 * a[3 * i]! + .59 * a[3 * i + 1]! + .11 * a[3 * i + 2]!, t = Math.min(1, Math.max(0, (.46 - l) / .14)); return c * (1 - t) + .86 * k * t; };
/** Drawing over paint, and out to eight bits. */
export function over(a: Float32Array, page?: InkPage, white = false): Uint8Array { /* white: on dark washes the line is a white pencil's */ const out = new Uint8Array(a.length); for (let i = 0; i < a.length / 3; i++) { const k = page ? 1 - page.ink[4 * i + 3]! : 1; for (let c = 0; c < 3; c++) out[3 * i + c] = Math.round(255 * Math.min(1, Math.max(0, a[3 * i + c]! * k + (page ? (white ? pen(a, i, page.ink[4 * i + c]!, page.ink[4 * i + 3]!) : page.ink[4 * i + c]!) : 0)))); } return out; }
