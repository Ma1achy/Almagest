/** What the colours of a view stand for, written into the picture in the interface's own dots and letters. One part for every view that has a key. */
import { BLACK, DIM, Dots, GREY, WHITE, fit, measure } from '../../../ui/drawing/screen';

type RGB = readonly number[];
export interface KeyStrip { name?: string; colour: (share: number) => RGB; marks?: readonly { at: number; text: string }[]; /** Beside its right end. */ text?: string }
export interface Key {
  title?: string; under?: string | readonly string[]; strips?: readonly KeyStrip[];
  /** Single colours with what they are. */ spots?: readonly { colour: RGB; text: string }[];
  last?: string; /** A length in the picture, dots. */ length?: { dots: number; text: string };
}
/** Dots across a strip. */
const STRIP = 150;
export const KEY_WIDTH = 256;
/** Pixels of the picture a dot is wide: as the interface has them. */
export const keyZoom = (height: number) => Math.max(1, Math.round(height / 450));
const ink = (c: RGB) => { const [r, g, b] = c.map(v => Math.round(255 * Math.min(1, Math.max(0, v)))); return (0xff000000 | (b! << 16) | (g! << 8) | r!) >>> 0; };
/** Draws it from the top; returns the dots it is high. */
function write(d: Dots, k: Key): number {
  const x = 4, most = d.w - x - 3; let y = 2;
  if (k.title) { d.text(fit(k.title, most), x, y, WHITE); y += 11; }
  const under = typeof k.under === 'string' ? [k.under] : k.under ?? []; for (const t of under) { d.text(fit(t, most), x, y, GREY); y += 11; } if (under.length) y++;
  for (const s of k.strips ?? []) {
    if (s.name) { d.text(s.name, x, y, WHITE); y += 10; }
    const h = s.marks ? 9 : 6; d.rect(x, y, STRIP + 2, h, BLACK); d.frame(x, y, STRIP + 2, h, WHITE);
    // Steps two dots wide, as a screen of dots shows a run of colours.
    for (let i = 0; i < STRIP; i += 2) d.rect(x + 1 + i, y + 1, 2, h - 2, ink(s.colour(i / (STRIP - 2))));
    if (s.text) d.text(fit(s.text, most - STRIP - 7), x + STRIP + 7, y + (h - 7 >> 1), GREY);
    y += h;
    if (s.marks) {
      let last = -1e9;
      for (const m of s.marks) {
        const X = x + 1 + Math.round(m.at * (STRIP - 1)), w = measure(m.text), from = Math.max(x, Math.min(x + STRIP + 2 - w, X - (w >> 1))); d.rect(X, y, 1, 2, WHITE);
        if (from > last + 4) { d.text(m.text, from, y + 4, GREY); last = from + w; }
      }
      y += 12;
    }
    y += 3;
  }
  for (const s of k.spots ?? []) { d.rect(x, y, 9, 7, ink(s.colour)); d.text(fit(s.text, most - 13), x + 13, y, GREY); y += 11; }
  if (k.last) { d.text(fit(k.last, most), x, y, DIM); y += 11; }
  if (k.length) { const w = Math.max(2, Math.round(k.length.dots)); y += 2; d.rect(x, y + 3, w, 1, WHITE); d.rect(x, y + 1, 1, 5, WHITE); d.rect(x + w - 1, y + 1, 1, 5, WHITE); d.text(k.length.text, x + w + 5, y, WHITE); y += 10; }
  return y;
}
/** The key as dots, no higher than it is. */
export function keyDots(k: Key): Dots { const high = write(new Dots(KEY_WIDTH, 160), k), d = new Dots(KEY_WIDTH, high); write(d, k); d.finish(); return d; }
/** The key as a picture, `zoom` pixels a dot. */
export function keyPicture(k: Key, zoom: number): OffscreenCanvas {
  const d = keyDots(k), W = d.w * zoom, H = d.h * zoom, canvas = new OffscreenCanvas(W, H), out = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = d.data[Math.floor(y / zoom) * d.w + Math.floor(x / zoom)]!;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out.buffer), W, H), 0, 0); return canvas;
}
/** A round length near sixty dots, for a view where a dot is so many kpc across. */
export function keyLength(kpcPerDot: number): Key['length'] {
  const x = 60 * kpcPerDot, p = 10 ** Math.floor(Math.log10(x)), kpc = (x / p >= 5 ? 5 : x / p >= 2 ? 2 : 1) * p, one = (v: number) => String(+v.toPrecision(1));
  return { dots: kpc / kpcPerDot, text: kpc >= 1000 ? `${one(kpc / 1000)} Mpc` : kpc >= 1 ? `${one(kpc)} kpc` : `${one(kpc * 1000)} pc` };
}
