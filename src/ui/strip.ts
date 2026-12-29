/**
 * The slider with its meaning drawn inside: a framed band, a needle right across it, stops. The wavelength stands upright, the values of a
 * camera lie. Whoever uses it paints the inside and says where the stops are; it knows nothing of what they stand for.
 */
import { BLACK, FAINT, GREEN, GREY, WHITE, fit, ink, measure, type Box, type Dots } from './screen';

export const THICK = 20;
/** Where the needle is, 0 to 1 along the band; upright bands begin at the foot. */
export function needleAt(b: Box, share: number, upright: boolean) { return upright ? b.y + Math.round((1 - share) * (b.h - 1)) : b.x + Math.round(share * (b.w - 1)); }
export function outline(d: Dots, b: Box, c = WHITE) { d.frame(b.x - 1, b.y - 1, b.w + 2, b.h + 2, c); }
/** Longer than the band is thick, with a foot on the side of the numbers. */
export function needle(d: Dots, b: Box, share: number, upright: boolean, c = WHITE) {
  const n = needleAt(b, share, upright);
  if (upright) { d.rect(b.x - 5, n, b.w + 10, 1, c); d.rect(b.x + b.w + 4, n - 1, 1, 3, c); }
  else { d.rect(n - 1, b.y - 1, 3, b.h + 2, BLACK); d.rect(n, b.y - 5, 1, b.h + 10, c); d.rect(n - 1, b.y + b.h + 4, 3, 1, c); }
}

export interface Stop { at: number; name: string }
export interface Strip {
  name: string; text: string; /** What it comes to, in grey behind the value. */ fact?: string; share: number;
  stops: readonly Stop[]; /** Fills the band; `b` is its inside. */ paint: (d: Dots, b: Box) => void;
  /** Where the preset has it, once it was changed. */ was?: number;
  /** The camera may set it by itself: a place of its own before the first stop. True while it does. */ auto?: boolean;
  /** A second needle: from `share` to here is chosen, the rest is laid in dots. */ upto?: number;
  /** Part of the way that this camera cannot go, at either end. */ least?: number; most?: number;
}
const SELF = 15;
/** The band of a lying strip in the room it is given: the place for Auto comes off its beginning. */
export const bandOf = (s: Strip, x: number, y: number, w: number): Box => { const a = s.auto === undefined ? 0 : SELF + 4; return { x: x + a, y, w: w - a, h: THICK }; };
/** Name and value over the band, the numbers of the stops under it. */
export function strip(d: Dots, s: Strip, x: number, y: number, w: number, held = false, typed?: string): { band: Box; label: Box; self: Box | null } {
  const b = bandOf(s, x, y, w), c = held ? GREEN : WHITE;
  d.rect(b.x, b.y, b.w, b.h, BLACK); s.paint(d, b);
  for (const [from, to] of [[0, s.least ?? 0], [s.most ?? 1, 1], ...s.upto === undefined ? [] : [[0, s.share], [s.upto, 1]]] as const) if (to! > from!) for (let i = needleAt(b, from!, false); i <= needleAt(b, to!, false); i++) for (let j = 0; j < b.h; j++) d.dot(i, b.y + j, (i + j) % 4 ? BLACK : FAINT);
  outline(d, b);
  if (s.auto !== undefined) { const on = s.auto, X = x; d.rect(X, y, SELF, THICK, on ? WHITE : BLACK); d.frame(X - 1, y - 1, SELF + 2, THICK + 2, WHITE); d.text('A', X + 5, y + 7, on ? BLACK : WHITE); }
  // The numbers that have room: the nearest to the needle first, then from the beginning.
  const taken: [number, number][] = [], put = (t: Stop, lit: boolean) => { const m = measure(t.name), X = Math.round(Math.min(b.x + b.w - m, Math.max(b.x, needleAt(b, t.at, false) - m / 2))); if (taken.some(([p, q]) => X < q + 7 && X + m > p - 7)) return; taken.push([X, X + m]); d.text(t.name, X, y + b.h + 8, lit ? c : GREY); };
  const inside = s.stops.filter(t => t.at >= (s.least ?? 0) - 1e-6 && t.at <= (s.most ?? 1) + 1e-6), near = [...inside].sort((p, q) => Math.abs(p.at - s.share) - Math.abs(q.at - s.share))[0];
  for (const t of inside) d.rect(needleAt(b, t.at, false), y + b.h + 1, 1, 3, WHITE);
  if (near && Math.abs(near.at - s.share) < .004) put(near, true);
  for (const t of inside) put(t, false);
  if (s.was !== undefined) { const n = needleAt(b, s.was, false); d.rect(n - 2, y - 5, 5, 1, WHITE); d.rect(n - 1, y - 4, 3, 1, WHITE); d.rect(n, y - 3, 1, 1, WHITE); }
  needle(d, b, s.share, false, s.auto ? GREY : c);
  if (s.upto !== undefined) needle(d, b, s.upto, false, c);
  const fact = s.fact && typed === undefined ? '  ' + s.fact : '', text = typed ?? s.text, name = fit(s.name, w / 2), wide = measure(name) + 8 + Math.max(typed === undefined ? 0 : 40, measure(text)) + (fact ? measure(fact) : 0), X = Math.round(x + (w - wide) / 2), Y = y - 19, from = X + measure(name) + 8;
  d.rect(X - 3, Y - 2, measure(name) + 6, 12, WHITE); d.text(name, X, Y, BLACK);
  const end = d.text(text, from, Y, s.auto && typed === undefined ? GREY : c); if (fact) d.text(fact, end, Y, GREY);
  if (typed !== undefined) { d.rect(from - 1, Y + 9, X + wide - from + 2, 1, GREEN); d.rect(end + 1, Y - 1, 1, 10, GREEN); }
  return { band: b, label: { x: X - 4, y: Y - 5, w: wide + 8, h: 17 }, self: s.auto === undefined ? null : { x: x - 2, y: y - 2, w: SELF + 4, h: THICK + 4 } };
}

// ---------------------------------------------------------------- what the camera's own strips show

const dust = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return n - Math.floor(n); };
const shade = (v: number) => { const k = Math.round(255 * Math.min(1, Math.max(0, v))); return ((255 << 24) | (k << 16) | (k << 8) | k) >>> 0; };
/** How far along a scale of ratios. */
export const along = (v: number, lo: number, hi: number) => Math.log(v / lo) / Math.log(hi / lo);
/** What is seen grows narrow. The root of the angle: a long lens would leave nothing to see otherwise. `half`: half the height of the film, mm. */
export const field = (lo: number, hi: number, half = 12) => (d: Dots, b: Box) => {
  const most = Math.atan(half / lo); let was: [number, number] | null = null;
  for (let i = 0; i < b.w; i++) {
    const f = lo * (hi / lo) ** (i / (b.w - 1)), r = Math.max(1, (b.h / 2 - 1) * Math.sqrt(Math.atan(half / f) / most)), a = Math.round(b.y + b.h / 2 - r), z = Math.round(b.y + b.h / 2 + r) - 1, [p, q]: [number, number] = was ?? [a, z];
    d.rect(b.x + i, a, 1, z - a + 1, shade(.4)); d.rect(b.x + i, Math.min(p, a), 1, Math.abs(a - p) + 1, WHITE); d.rect(b.x + i, Math.min(q, z), 1, Math.abs(q - z) + 1, WHITE); was = [a, z];
  }
};
/** The iris at each stop: the same ring, its opening smaller by an even step. To scale, all beyond F8 would be one dot. */
export const iris = (stops: readonly { at: number }[]) => (d: Dots, b: Box) => { stops.forEach((s, i) => ring(d, needleAt(b, s.at, false), b.y + b.h / 2 - .5, b.h / 2 - 2, 1 - .95 * i / Math.max(1, stops.length - 1), b)); };
/** One iris: `open` is the share of its width that lets light through. */
export function ring(d: Dots, cx: number, cy: number, R: number, open: number, b?: Box) {
  const r = Math.max(.7, (R - 1) * open);
  for (let j = -Math.ceil(R); j <= Math.ceil(R); j++) for (let i = -Math.ceil(R); i <= Math.ceil(R); i++) {
    const q = Math.hypot(i, j), x = Math.round(cx + i), y = Math.round(cy + j); if (q > R + .3 || b && (x < b.x || x >= b.x + b.w || y < b.y || y >= b.y + b.h)) continue;
    d.dot(x, y, q <= r ? shade(.95) : q > R - .7 ? shade(.55) : shade(.2));
  }
}
/** A point that moves while the shutter is open. */
export const trail = (d: Dots, b: Box) => {
  for (const [row, off] of [[.28, 0], [.52, .4], [.76, .75]] as const) for (let k = 0, x = off * 14; x < b.w; k++) { const s = x / b.w, l = 1 + 30 * s ** 2; for (let i = 0; i < l && x + i < b.w; i++) d.rect(Math.round(b.x + x + i), Math.round(b.y + b.h * row) - 1, 1, 2, shade(.92 - .35 * s)); x += l + 9 - 5 * s; }
};
/** The grain gets rougher. */
export const grain = (d: Dots, b: Box) => { for (let i = 0; i < b.w; i++) for (let j = 0; j < b.h; j++) { const s = i / b.w, k = s > .66 ? 2 : 1; d.dot(b.x + i, b.y + j, shade(.42 + (dust(Math.floor(i / k), Math.floor(j / k)) - .5) * (.06 + .8 * s ** 1.3))); } };
/** From dark to bright, a step for each stop. */
export const steps = (n: number) => (d: Dots, b: Box) => { for (let i = 0; i < b.w; i++) { const k = Math.min(n - 1, Math.floor(i / b.w * n)); d.rect(b.x + i, b.y, 1, b.h, shade((k / (n - 1)) ** 1.2)); } };
/** Light of a warm body, by its temperature; the curve of the black body fitted for a screen (T. Helland). */
export function warmth(k: number): number {
  const t = k / 100, r = t <= 66 ? 255 : 329.7 * (t - 60) ** -.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -.0755, u = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return ink('#' + [r, g, u].map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join(''));
}
export const temperature = (lo: number, hi: number, at: (share: number) => number = s => lo + s * (hi - lo)) => (d: Dots, b: Box) => { for (let i = 0; i < b.w; i++) d.rect(b.x + i, b.y, 1, b.h, warmth(at(i / (b.w - 1)))); };
/** From near to far: what lies between `from` and `to` is sharp, the rest the softer the farther from it. */
export const focus = (from: number, to: number) => (d: Dots, b: Box) => {
  for (let i = 0; i < b.w; i++) { const s = i / (b.w - 1), off = Math.max(0, from - s, s - to), soft = Math.min(1, off * 3.2), on = i % 12 < 5; for (let j = 3; j < b.h - 3; j++) d.dot(b.x + i, b.y + j, shade((on ? .85 : .08) * (1 - soft) + .36 * soft)); }
  const a = needleAt(b, from, false), z = needleAt(b, to, false); d.rect(a, b.y, z - a + 1, 2, GREEN); d.rect(a, b.y + b.h - 2, z - a + 1, 2, GREEN);
};
/** A value without a picture of its own: it rises. */
export const wedge = (d: Dots, b: Box) => { for (let i = 0; i < b.w; i++) { const n = Math.max(1, Math.round((b.h - 4) * i / (b.w - 1))); d.rect(b.x + i, b.y + b.h - 2 - n, 1, n, shade(.3 + .35 * i / b.w)); } };
/** The opposite of the grain: it grows fine again. */
export const smooth = (d: Dots, b: Box) => { for (let i = 0; i < b.w; i++) for (let j = 0; j < b.h; j++) { const s = 1 - i / b.w, k = s > .66 ? 2 : 1; d.dot(b.x + i, b.y + j, shade(.42 + (dust(Math.floor(i / k), Math.floor(j / k)) - .5) * (.06 + .8 * s ** 1.3))); } };
