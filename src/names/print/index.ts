import { failed, succeeded, type Result } from '../../core/result';
import { letters } from './font';
import { encodeQr, type Matrix } from './qr';
import { strip } from './strip';

type Rgba8 = Uint8ClampedArray;
export interface Picture { w: number; h: number; data: Rgba8 }
type Ink = readonly [number, number, number];
const AMBER: Ink = [255, 158, 26], WHITE: Ink = [240, 240, 236], BLACK: Ink = [8, 8, 9], GREEN: Ink = [158, 171, 138], SLATE: Ink = [28, 34, 26];
export const DESIGNS = {
  edge: 'Black strip below, amber, dots at the right', 'edge-white': 'The same in white', wide: 'Black strip below, dots over the whole width', stamp: 'Amber on the picture, lower right, no ground',
  plate: 'Amber on a small black plate, lower right', corner: 'White on the picture with a dark edge, lower left', lcd: 'Grey-green strip below, dark dots', qr: 'Amber QR code over a black plate, lower right',
} as const;
export type Design = keyof typeof DESIGNS;
export const OFFERED: readonly Design[] = ['edge', 'edge-white', 'wide', 'qr'];

class Page {
  constructor(readonly p: Picture) {}
  box(x: number, y: number, w: number, h: number, c: Ink): void {
    const { p } = this, x1 = Math.min(p.w, x + w), y1 = Math.min(p.h, y + h);
    for (let j = Math.max(0, y); j < y1; j++) for (let i = Math.max(0, x); i < x1; i++) { const k = 4 * (j * p.w + i); p.data[k] = c[0]; p.data[k + 1] = c[1]; p.data[k + 2] = c[2]; p.data[k + 3] = 255; }
  }
  text(s: string, x: number, y: number, u: number, c: Ink): number { return letters(s, (i, j) => this.box(x + i * u, y + j * u, u, u, c)) * u; }
  dots(m: Matrix & { width?: number; height?: number }, x: number, y: number, u: number, c: Ink, gap = u >= 12 ? Math.round(u / 9) : 0): void {
    const w = m.width ?? m.size, h = m.height ?? m.size;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m.dark[j * w + i]) { const e = i < 7 || i >= w - 7 ? 0 : gap; this.box(x + i * u, y + j * u, u - e, u - e, c); }
  }
}
const wide = (s: string) => letters(s, () => {   });
function grown(p: Picture, extra: number): Page {
  const data = new Uint8ClampedArray(4 * p.w * (p.h + extra));
  data.set(p.data.subarray(0, 4 * p.w * p.h));
  return new Page({ w: p.w, h: p.h + extra, data });
}
const cut = (s: string, room: number) => { let t = s; while (t && wide(t) > room) t = [...t].slice(0, -1).join('').trimEnd(); return t; };

export type PrintFault = { kind: 'qr'; message: string } | { kind: 'strip'; message: string };
export function printLabel(name: string, date?: string, changesCount = 0): string {
  const parts = [name.trim() || 'ALMAGEST'];
  if (date?.trim()) parts.push(date.trim());
  if (changesCount > 0) parts.push(`${changesCount} ${changesCount === 1 ? 'CHANGE' : 'CHANGES'}`);
  return parts.join(' - ');
}
export function print(p: Picture, o: { design: Design; name: string; core?: Uint8Array; link?: string }): Result<Picture, PrintFault> {
  const { design, name } = o, W = p.w, short = Math.min(W, p.h * 1.6);
  if (design === 'qr') {
    const page = grown(p, 0);
    const encoded = encodeQr(o.link ?? '', 'M');
    if (!encoded.ok) return encoded;
    const m = encoded.value, u = Math.max(2, Math.floor(short / 300)), h = Math.max(1, Math.round(u / 2)), side = (m.size + 8) * u;
    const tall = side + 14 * h, x = W - side - 6 * u, y = p.h - tall - 6 * u;
    page.box(x, y, side, tall, BLACK);
    page.box(x, y, side, side, AMBER);
    page.dots(m, x + 4 * u, y + 4 * u, u, BLACK, 0);
    page.text(cut(name, m.size * u / h), x + 4 * u, y + side + 4 * h, h, AMBER);
    return succeeded(page.p);
  }
  if (!o.core) return failed({ kind: 'strip', message: 'A printed strip needs a core place record' });
  const address = strip(o.core);
  if (!address.ok) return address;
  const dots = address.value;
  if (design === 'edge' || design === 'edge-white' || design === 'lcd') {
    const h = Math.max(1, Math.floor(W / 440)), pad = 4 * h, u = Math.max(1, Math.min(3 * h, Math.floor(0.45 * W / dots.width))), x = W - 2 * pad - dots.width * u, room = Math.floor((x - 4 * pad) / h);
    const words = 7 * h, high = Math.max(words, 7 * u), tall = high + 2 * pad, page = grown(p, tall), y = p.h + pad + ((high - words) >> 1);
    const [ground, ink] = design === 'edge' ? [BLACK, AMBER] : design === 'lcd' ? [GREEN, SLATE] : [BLACK, WHITE];
    page.box(0, p.h, W, tall, ground);
    page.text(cut(name, room), 2 * pad, y, h, ink);
    page.dots(dots, x, p.h + pad + ((high - 7 * u) >> 1), u, ink);
    return succeeded(page.p);
  }
  if (design === 'wide') {
    const u = Math.max(1, Math.floor(W / (dots.width + 4))), h = Math.max(1, Math.round(W / 560)), tall = 9 * u + 11 * h, page = grown(p, tall), x = Math.floor((W - dots.width * u) / 2);
    page.box(0, p.h, W, tall, BLACK);
    page.dots(dots, x, p.h + u, u, AMBER);
    page.text(cut(name, (W - 2 * x) / h), x, p.h + 8 * u + 2 * h + Math.round(u / 2), h, AMBER);
    return succeeded(page.p);
  }
  const page = grown(p, 0);
  const h = Math.max(1, Math.round(short / 560)), u = 2 * h, w = dots.width * u, left = design === 'corner' ? 8 * u : W - w - 8 * u, top = p.h - 16 * h - 6 * h - 8 * u;
  const draw = (dx: number, dy: number, a: Ink) => {
    page.text(cut(name, w / h), left + dx, top + dy, h, a); page.dots(dots, left + dx, top + 10 * h + dy, u, a, 0);
  };
  if (design === 'plate') { page.box(left - 4 * h, top - 4 * h, w + 8 * h, 33 * h, BLACK); draw(0, 0, AMBER); }
  else { const e = Math.max(1, Math.round(h / 2)); if (design === 'corner') for (const [a, b] of [[e, 0], [-e, 0], [0, e], [0, -e], [e, e]] as const) draw(a, b, BLACK); draw(0, 0, design === 'corner' ? WHITE : AMBER); }
  return succeeded(page.p);
}
