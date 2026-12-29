/**
 * The interface's own picture: a small field of dots, each a whole number of screen pixels wide, with nothing in between. Plain
 * memory, so the layout is tested without a browser; canvas.ts puts it on the page.
 */
import { GLYPHS, ICONS, type Icon } from './dots';

/** A colour as the picture's memory holds it: opacity, blue, green, red. */
export const ink = (hex: string, opacity = 1): number => {
  const n = parseInt(hex.slice(1), 16);
  return ((Math.round(opacity * 255) << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
};
export const WHITE = ink('#ffffff'), GREEN = ink('#7dff6a'), AMBER = ink('#ffc94a'), GREY = ink('#c3cbc8'), DIM = ink('#8f9a98'), BLACK = ink('#0b1013');
/** Round every lit dot, so that white reads on white. */
const EDGE = ink('#0b1013', .72);
/** And softer still round that. Drawn into the dots: a filter over the page would be worked out anew with every picture. */
const GLOW = [ink('#0b1013', .4), ink('#0b1013', .18)] as const, REACH = 1 + GLOW.length;
/** Lines that must not catch the eye. */
export const FAINT = ink('#c3cbc8', .55);
/** On paper the same picture is put down in dark ink. */
const ON_PAPER = new Map([[WHITE, ink('#14181a')], [BLACK, ink('#f6f0e2')], [GREY, ink('#3a4245')], [DIM, ink('#6a7173')], [GREEN, ink('#17701a')], [AMBER, ink('#94500a')], [EDGE, ink('#f6f0e2', .8)], [GLOW[0], ink('#f6f0e2', .4)], [GLOW[1], ink('#f6f0e2', .18)], [FAINT, ink('#3a4245', .5)]]);

const PLAIN: Record<string, string> = {'’': "'", '‘': "'", '“': '"', '”': '"', '″': '"', '′': "'", '–': '-', '—': '-', '−': '−', 'ƒ': 'f', '…': '.', 'μ': 'µ', '•': '·', '⌥': '', '⌘': '', '↗': '', '₀': '0', '₁': '1', '₂': '2', '⊙': ''};
/** Every sign a text is made of; what the face does not have is shown by its nearest relative. */
function signs(text: string): string[] {
  const out: string[] = [];
  for (const c of text) {
    if (c === ' ' || GLYPHS[c]) { out.push(c); continue; }
    const near = PLAIN[c] ?? c.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    for (const d of near) out.push(d === ' ' || GLYPHS[d] ? d : '?');
  }
  return out;
}
const rows = new Map<string, string[]>();
const art = (s: string) => rows.get(s) ?? rows.set(s, s.split('/')).get(s)!;
const across = new Map<string, number>();
const widthOf = (s: string) => across.get(s) ?? across.set(s, Math.max(0, ...art(s).map(r => r.length))).get(s)!;
/** Dots a text takes, without the gap after its last letter. */
export const measure = (text: string) => signs(text).reduce((w, c) => w + (c === ' ' ? 4 : widthOf(GLYPHS[c]!) + 1), 0) - 1;
/** The text cut to fit. */
export function fit(text: string, most: number): string {
  if (measure(text) <= most) return text;
  const all = [...text];
  while (all.length && measure(all.join('').trimEnd() + '..') > most) all.pop();
  return all.join('').trimEnd() + '..';
}

export interface Box { x: number; y: number; w: number; h: number }
/** A small picture shown in the field, itself drawn in dots. */
export interface Inset extends Box { image: CanvasImageSource; /** Only so much of it, from the top. */ part?: number; /** Only from here to there across, shares of its width. */ from?: number; to?: number; /** As sharp as the screen, not in dots (fine.ts). */ fine?: boolean }

export class Dots {
  data: Uint32Array<ArrayBuffer>;
  insets: Inset[] = [];
  /** The scene is drawn on something pale. */ pale = false;
  /** First and last lit dot of each row. */
  private from: Int32Array;
  private to: Int32Array;
  constructor(public w: number, public h: number) {
    this.data = new Uint32Array(w * h);
    this.from = new Int32Array(h).fill(w);
    this.to = new Int32Array(h).fill(-1);
  }
  clear() {
    for (let y = 0; y < this.h; y++) {
      const b = this.to[y]!;
      if (b < 0) continue;
      const a = Math.max(0, this.from[y]! - REACH), z = Math.min(this.w, b + REACH + 1);
      for (let k = Math.max(0, y - REACH); k <= Math.min(this.h - 1, y + REACH); k++) this.data.fill(0, k * this.w + a, k * this.w + z);
    }
    this.from.fill(this.w);
    this.to.fill(-1);
    this.insets = [];
  }
  dot(x: number, y: number, c: number) {
    x = Math.round(x); y = Math.round(y);
    if (!(x >= 0 && y >= 0 && x < this.w && y < this.h)) return;
    this.data[y * this.w + x] = c;
    if (x < this.from[y]!) this.from[y] = x;
    if (x > this.to[y]!) this.to[y] = x;
  }
  rect(x: number, y: number, w: number, h: number, c: number) {
    x = Math.round(x); y = Math.round(y);
    const a = Math.max(0, x), b = Math.min(this.w, x + Math.round(w));
    if (b <= a) return;
    for (let j = Math.max(0, y); j < Math.min(this.h, y + Math.round(h)); j++) {
      this.data.fill(c, j * this.w + a, j * this.w + b);
      if (a < this.from[j]!) this.from[j] = a;
      if (b - 1 > this.to[j]!) this.to[j] = b - 1;
    }
  }
  frame(x: number, y: number, w: number, h: number, c: number) {
    this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c);
  }
  /** `gap`: this many dots dark after as many lit ones. */
  line(x0: number, y0: number, x1: number, y1: number, c: number, gap = 0) {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    // Cut to the field first: a far end may lie millions of dots away.
    let a = 0, b = 1;
    const dx = x1 - x0, dy = y1 - y0;
    for (const [p, q] of [[-dx, x0 + 1], [dx, this.w - x0], [-dy, y0 + 1], [dy, this.h - y0]] as const) {
      if (p === 0) { if (q < 0) return; continue; }
      const t = q / p;
      if (p < 0) a = Math.max(a, t); else b = Math.min(b, t);
    }
    if (a > b) return;
    const X = x0 + a * dx, Y = y0 + a * dy, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * (b - a));
    for (let i = 0; i <= n; i++) {
      if (gap && Math.floor(i / gap) % 2) continue;
      const t = n ? i / n * (b - a) : 0;
      this.dot(X + t * dx, Y + t * dy, c);
    }
  }
  ring(x: number, y: number, r: number, c: number) {
    const n = Math.max(8, Math.ceil(7 * r));
    for (let i = 0; i < n; i++) this.dot(x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI), c);
  }
  /** `k`: so many dots wide is each of the drawing's own. */
  rows(s: string, x: number, y: number, c: number, k = 1) {
    art(s).forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '#') { if (k === 1) this.dot(x + i, y + j, c); else this.rect(x + i * k, y + j * k, k, k, c); } });
  }
  icon(name: Icon, x: number, y: number, c = WHITE) { this.rows(ICONS[name], x, y, c); }
  /** `y` is the top of the capitals. Returns where the next text may begin. */
  text(text: string, x: number, y: number, c = WHITE, k = 1): number {
    for (const s of signs(text)) {
      if (s === ' ') { x += 4 * k; continue; }
      const g = GLYPHS[s]!;
      this.rows(g, x, y, c, k);
      x += (widthOf(g) + 1) * k;
    }
    return x;
  }
  /** Ends at `x`; returns where it began. */
  textEnd(text: string, x: number, y: number, c = WHITE): number {
    const at = x - measure(text);
    this.text(text, at, y, c);
    return at;
  }
  textMid(text: string, x: number, y: number, c = WHITE) { return this.text(text, Math.round(x - measure(text) / 2), y, c); }
  /** The dark edge, last. Only rows with something in them cost anything. */
  finish() {
    const { w, h, data } = this;
    // Each ring lies round the one before: `inner` is that one's colour, none for the lit dots themselves.
    [EDGE, ...GLOW].forEach((ring, k, all) => {
      const inner = k ? all[k - 1]! : 0, past = k + 1;
      const row = (y: number, near: number, a: number, b: number) => {
        for (let x = a; x <= b; x++) {
          if (data[y * w + x]) continue;
          for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) { const n = data[near * w + i]!; if (inner ? n === inner : n && n !== ring) { data[y * w + x] = ring; break; } }
        }
      };
      for (let y = 0; y < h; y++) {
        // Lit dots within reach say how far this row can be touched.
        let a = w, b = -1; for (let j = Math.max(0, y - past); j <= Math.min(h - 1, y + past); j++) if (this.to[j]! >= 0) { a = Math.min(a, this.from[j]!); b = Math.max(b, this.to[j]!); }
        if (b < 0) continue;
        a = Math.max(0, a - past); b = Math.min(w - 1, b + past);
        if (y) row(y, y - 1, a, b); row(y, y, a, b); if (y < h - 1) row(y, y + 1, a, b);
      }
    });
    if (this.pale) { const s = this.span(); if (s) for (let i = s[0] * w; i < s[1] * w; i++) if (data[i]) data[i] = ON_PAPER.get(data[i]!) ?? data[i]!; }
  }
  /** Rows that hold anything, with their edge: [first, one past the last], or null. */
  span(): [number, number] | null {
    let a = 0, b = this.h;
    while (a < this.h && this.to[a]! < 0) a++;
    if (a === this.h) return null;
    while (this.to[b - 1]! < 0) b--;
    return [Math.max(0, a - REACH), Math.min(this.h, b + REACH)];
  }
}
