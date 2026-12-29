/**
 * The three forms of the screen and what a hand needs of it. Wide: as drawn for a window with a mouse. Upright: a phone held up, the picture free above and what is touched in
 * the lower third. Low: a phone on its side. Everything here is in dots.
 */
import type { Box } from './screen';

export type Form = 'wide' | 'upright' | 'low';
export interface Inset { l: number; t: number; r: number; b: number }
/** What the window tells of itself (glass.ts): 0 fingers and no edges for a window with a mouse. */
export interface Hold { /** Dots that 44 points are, the least a finger hits well; 0: a mouse. */ finger: number; /** Kept free: notch, bar of the system, keyboard. */ inset: Inset; /** The hand that holds it. */ side: 'left' | 'right'; /** The keyboard is up. */ keys?: boolean }
export const BARE: Hold = { finger: 0, inset: { l: 0, t: 0, r: 0, b: 0 }, side: 'right' };
/** Rows of a list are this far apart for a mouse. */
export const ROW = 18;
/** Half of the wheel with what a thumb needs round it. */
export const WHEEL = 54;

export interface Frame {
  form: Form; /** Where things may begin at the left. */ from: number; W: number; H: number;
  /** Middle of the wheel. */ cx: number; cy: number;
  /** Where lists end at the right. */ right: number; /** Where short words at the top do. */ edge: number; top: number; bottom: number;
  /** Where the line of words stands: top of its capitals, and its two ends. */ line: { y: number; from: number; to: number };
  /** Dots of 44 points; 0 with a mouse. */ finger: number; /** From row to row. */ pitch: number;
  inset: Inset; side: 'left' | 'right';
  /** What an open page stands on; null where it stands on the picture. */ sheet: Box | null;
  /** The lowest strip of a sheet, for what a page wants under the thumb. */ foot: Box | null;
  /** @deprecated ask `form`. */ narrow: boolean;
}
/** Pages that stand on the picture itself and bring their own order. */
const OWN = new Set(['picture', 'share', 'strip', 'leaf', 'maps', 'menu', 'quick', 'films', 'devices']);
/** `page`: the one that is open, with how far its sheet is drawn up. */
export interface Sheeted { id: string; beside?: boolean; /** 0: about half the screen, 1: nearly all. */ step?: number; /** Dots a finger holds it lower than that. */ pull?: number }

export function formOf(W: number, H: number, finger = 0): Form { return W < 330 ? 'upright' : H < 330 ? 'low' : finger && H > 1.6 * W ? 'upright' : 'wide'; }
/** How far from the top the sheet of an upright screen begins. */
export const sheetTop = (H: number, i: Inset, step: number) => step ? i.t + 10 : Math.max(i.t + 10, Math.round((H + i.t - i.b) * .46));

export function frameOf(W: number, H: number, hold: Hold = BARE, page: Sheeted | null = null): Frame {
  const form = formOf(W, H, hold.finger), i = hold.inset, side = hold.side;
  if (form === 'wide') {
    const edge = W - 45, cy = H - 56;
    return { form, from: 0, W, H, cx: W - 56, cy, right: edge, edge, top: Math.min(102, Math.round(H * .22)), bottom: H - 118, line: { y: H - 31, from: 4, to: W - 122 }, finger: hold.finger, pitch: hold.finger ? 24 : ROW, inset: i, side, sheet: null, foot: null, narrow: false };
  }
  const finger = hold.finger || 27, B = H - i.b, cx = side === 'right' ? W - i.r - WHEEL - 2 : i.l + WHEEL + 2, cy = B - WHEEL, open = page && !OWN.has(page.id) ? page : null, pull = Math.max(0, open?.pull ?? 0);
  if (form === 'upright') {
    const y = B - 2 * WHEEL - 16, frame = { form, from: i.l, W, H, cx, cy, right: W - i.r - 10, edge: W - i.r - 10, top: i.t + 34, bottom: y - 14, line: { y, from: i.l + 8, to: W - i.r - 8 }, finger, pitch: finger, inset: i, side, sheet: null, foot: null, narrow: true } satisfies Frame;
    if (!open) return frame;
    const top = Math.max(sheetTop(H, i, 1), sheetTop(H, i, hold.keys ? 1 : open.step ?? 0) + (open.pull ?? 0));
    return { ...frame, sheet: { x: 0, y: top, w: W, h: H - top }, foot: { x: 0, y: B - finger, w: W, h: finger }, top: top + HEAD, bottom: B - finger - 2, line: { y: B - 18, from: i.l + 10, to: W - i.r - 10 } };
  }
  const near = side === 'right', wheel = 2 * WHEEL + 4, frame = { form, from: i.l, W, H, cx, cy, right: near ? W - i.r - wheel - 4 : W - i.r - 10, edge: near ? W - i.r - wheel - 4 : W - i.r - 10, top: Math.max(i.t, 10) + 20, bottom: B - 32, line: { y: B - 16, from: near ? i.l + 3 * finger + 12 : i.l + wheel + 6, to: near ? W - i.r - wheel - 6 : W - i.r - 3 * finger - 12 }, finger, pitch: Math.round(finger * .86), inset: i, side, sheet: null, foot: null, narrow: false } satisfies Frame;
  if (!open) return frame;
  const w = Math.min(250, Math.round(W * .52)) + (near ? i.r : i.l), x = near ? W - w + pull : -pull;
  return { ...frame, sheet: { x, y: 0, w, h: H }, foot: { x, y: B - finger, w, h: finger }, right: near ? W - Math.max(10, i.r) + pull : w - 10 - pull, edge: near ? W - Math.max(10, i.r) : w - 10, top: i.t + HEAD, bottom: B - finger - 2, line: { y: B - 18, from: x + (near ? 10 : Math.max(10, i.l)), to: x + w - (near ? Math.max(10, i.r) : 10) } };
}

/** Zones grown to what a finger needs, each at most to the middle of the gap to its neighbour. For the wide form, whose signs stay as small as they are drawn. */
export function grown<T extends Box & { slide?: unknown; field?: unknown }>(zones: readonly T[], finger: number): T[] {
  return zones.map(z => {
    const dx = Math.max(0, (finger - z.w) / 2), dy = Math.max(0, (finger - z.h) / 2); if (!dx && !dy) return z;
    let l = dx, r = dx, t = dy, b = dy;
    for (const o of zones) {
      if (o === z) continue; const beside = o.y < z.y + z.h + dy && o.y + o.h > z.y - dy, over = o.x < z.x + z.w && o.x + o.w > z.x;
      if (over) { if (o.y >= z.y + z.h) b = Math.min(b, (o.y - z.y - z.h) / 2); else if (o.y + o.h <= z.y) t = Math.min(t, (z.y - o.y - o.h) / 2); }
      else if (beside) { if (o.x >= z.x + z.w) r = Math.min(r, (o.x - z.x - z.w) / 2); else if (o.x + o.w <= z.x) l = Math.min(l, (z.x - o.x - o.w) / 2); }
    }
    return { ...z, x: z.x - l, y: z.y - t, w: z.w + l + r, h: z.h + t + b };
  });
}
/** The strip of a sheet with its handle, Back and name. */
export const HEAD = 34;
/** Room between the sides of a sheet and what stands on it. */
export const inside = (f: Frame): { left: number; right: number } => ({ left: f.sheet ? Math.max(10, f.sheet.x + 10, f.sheet.x === 0 ? f.inset.l : 0) : 8, right: f.right });
/** What of a frame the hand needs to know. */
export const sheetOf = (f: Frame, box: Box) => ({ box, head: { x: box.x, y: box.y, w: box.w, h: f.top - box.y }, up: f.form === 'upright', near: f.side === 'right', pitch: f.pitch, H: f.H, inset: f.inset });
