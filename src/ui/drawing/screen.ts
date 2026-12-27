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
export const WHITE = ink('#ffffff'), GREEN = ink('#7dff6a'), AMBER = ink('#ffc94a'), RED = ink('#ff6b5a'), GREY = ink('#c3cbc8'), DIM = ink('#8f9a98'), BLACK = ink('#0b1013');
/** Scales a colour's opacity by `opacity` (0 to 1). */
export const withAlpha = (c: number, opacity: number): number => (((Math.round(((c >>> 24) * Math.max(0, Math.min(1, opacity)))) & 255) << 24) | (c & 0x00ffffff)) >>> 0;
/** The approved drawings' edge (D02-pages, filter `fw`): one dot all round every lit one, nearly black. */
export const EDGE = ink('#050a0d', .98);
/** Behind it a soft shade, and in it the light of the letters themselves. Spreads in dots; the shade begins half a dot beyond the edge. */
const SHADE = { sigma: 2.5, most: .88, colour: [5, 10, 13] }, LIGHT = { sigma: 2 }, REACH = 7;
const bell = (sigma: number) => { const l = Array.from({ length: 2 * REACH - 1 }, (_, i) => Math.exp(-.5 * ((i - REACH + 1) / sigma) ** 2)), all = l.reduce((a, b) => a + b, 0); return Float32Array.from(l, v => v / all); };
const SHADED = bell(SHADE.sigma), LIT = bell(LIGHT.sigma);
/** Lines that must not catch the eye. */
export const FAINT = ink('#c3cbc8', .55);
/** On paper the same picture is put down in dark ink. */
const ON_PAPER = new Map([[WHITE, ink('#14181a')], [BLACK, ink('#f6f0e2')], [GREY, ink('#3a4245')], [DIM, ink('#6a7173')], [GREEN, ink('#17701a')], [AMBER, ink('#94500a')], [RED, ink('#b8241c')], [EDGE, ink('#f6f0e2', .9)], [FAINT, ink('#3a4245', .5)]]);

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
/** The text in signs that the face has. */
export const plain = (text: string) => signs(text).join('');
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
export interface Inset extends Box { image: CanvasImageSource; /** Only so much of it, from the top. */ part?: number; from?: number; to?: number; fine?: boolean }

export class Dots {
  data: Uint32Array<ArrayBuffer>;
  insets: Inset[] = [];
  spanW: number;
  spanH: number;
  edgeText = false;
  /** Set by a tool that wants to read what is written: each text with the dot it begins at. */ written?: { text: string; x: number; y: number }[];
  /** The scene is drawn on something pale. */ pale = false;
  /** First and last lit dot of each row. */
  private from: Int32Array;
  private to: Int32Array;
  /** For the edge: kept, so that nothing is made anew with every picture. */ private soft?: Record<'edge' | 'light' | 'r' | 'g' | 'b', Float32Array>;
  constructor(public w: number, public h: number) {
    this.spanW = w;
    this.spanH = h;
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
    this.written?.push({ text, x: x + measure(text) * k / 2, y: y + 3 * k });
    for (const s of signs(text)) {
      if (s === ' ') { x += 4 * k; continue; }
      const g = GLYPHS[s]!;
      if (this.edgeText && c !== BLACK) {
        art(g).forEach((r, j) => {
          for (let i = 0; i < r.length; i++) if (r[i] === '#') this.rect(x + i * k - 1, y + j * k - 1, k + 2, k + 2, EDGE);
        });
      }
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
  /** How strongly the letters shine on what is round them, 0 to 1. */ glow = .6;
  /** The edge, the shade behind it and the light of the letters, last. Only what lies near a lit dot costs anything. */
  finish() {
    const { w, h, data } = this, K = REACH - 1, near = this.soft ??= { edge: new Float32Array(w * h), light: new Float32Array(w * h), r: new Float32Array(w * h), g: new Float32Array(w * h), b: new Float32Array(w * h) };
    const span = this.span(); if (!span) return; const [top, end] = span, glow = this.pale ? 0 : this.glow;
    // The edge first: it is what the shade spreads from.
    for (let y = Math.max(0, top); y < end; y++) for (let k = -1; k <= 1; k++) {
      const j = y + k; if (j < 0 || j >= h || this.to[j]! < 0) continue;
      for (let x = this.from[j]!, z = this.to[j]!; x <= z; x++) { const c = data[j * w + x]!; if (c && c !== EDGE) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) if (!data[y * w + i]) data[y * w + i] = EDGE; }
    }
    // Sideways: every lit dot and every edge spreads over its row.
    const wide = Math.ceil(w / 16), used = new Uint8Array(wide * h);
    for (let y = top; y < end; y++) for (let x = 0, o = y * w; x < w; x++) {
      const c = data[o + x]!; if (!c) continue; used[y * wide + (Math.max(0, x - K) >> 4)] = 1; used[y * wide + (Math.min(w - 1, x + K) >> 4)] = 1;
      const lit = c !== EDGE && c !== BLACK && glow > 0, share = (c >>> 24) / 255, r = (c & 255) * share, g = (c >> 8 & 255) * share, b = (c >> 16 & 255) * share;
      for (let k = -K; k <= K; k++) { const i = x + k; if (i < 0 || i >= w) continue; near.edge[o + i]! += SHADED[k + K]!; if (lit) { const v = LIT[k + K]!; near.light[o + i]! += v * share; near.r[o + i]! += v * r; near.g[o + i]! += v * g; near.b[o + i]! += v * b; } }
    }
    const S = SHADE.colour, pale = [246, 240, 226];
    // Sixteen dots at a time, where a row close by has any.
    for (let y = top; y < end; y++) for (let n = 0, o = y * w, from = Math.max(top, y - K), to = Math.min(end - 1, y + K); n < wide; n++) { let any = 0; for (let k = from; k <= to && !any; k++) any = used[k * wide + n]!; if (any) for (let x = 16 * n, z = Math.min(w, x + 16); x < z; x++) {
      if (data[o + x]) continue;
      let e = 0, l = 0, r = 0, g = 0, b = 0;
      for (let k = Math.max(-K, top - y), m = Math.min(K, end - 1 - y); k <= m; k++) {
        const i = o + x + k * w, v = near.edge[i]!; if (!v) continue; e += SHADED[k + K]! * v;
        const u = near.light[i]!; if (u) { const q = LIT[k + K]!; l += q * u; r += q * near.r[i]!; g += q * near.g[i]!; b += q * near.b[i]!; }
      }
      if (e < .02) continue;
      // The light lies over the shade.
      const dark = Math.min(1, 1.1 * e) * SHADE.most, shine = Math.min(1, l * glow), left = dark * (1 - shine), all = shine + left, c = this.pale ? pale : S, mix = (v: number, own: number) => Math.min(255, Math.round((v * glow + own * left) / all));
      data[o + x] = ((Math.round(255 * all) << 24) | (mix(b, c[2]!) << 16) | (mix(g, c[1]!) << 8) | mix(r, c[0]!)) >>> 0;
    } }
    for (const f of [near.edge, near.light, near.r, near.g, near.b]) f.fill(0, top * w, end * w);
    if (this.pale) { const s = this.span(); if (s) for (let i = s[0] * w; i < s[1] * w; i++) { const c = data[i]!; if (c) { const m = ON_PAPER.get(c); if (m !== undefined) data[i] = m; else { const solid = ON_PAPER.get((c | 0xff000000) >>> 0); if (solid !== undefined) data[i] = ((c & 0xff000000) | (solid & 0x00ffffff)) >>> 0; } } } }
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
