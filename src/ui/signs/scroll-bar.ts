/** How far one is in a list, and the way to be elsewhere in it: one part for every page that scrolls. The row lit by the keys stays where it is; the view goes back to it with the next key. */
import type { Digicam, Page } from '../camera/digicam';
import type { Laid } from '../drawing/paint';
import { DIM, GREY, WHITE, type Dots } from '../drawing/screen';

/** The first line in view, so that `row` is seen whenever it is another one than before. */
export function follow(p: Page, n: number, fits: number, row = p.row): number {
  if (row >= 0 && p.seen !== row) { if (row < p.top) p.top = row; if (row >= p.top + fits) p.top = row - fits + 1; }
  p.seen = row; return p.top = Math.min(Math.max(0, p.top), Math.max(0, n - fits));
}
/** Where in the handle the hand took it, dots. */
let grip = 0;
/** Five dots wide from `x`, from `y` down over `h`. Nothing is drawn where all lines are in view. */
export function scrollBar(d: Dots, m: Digicam, laid: Laid, x: number, y: number, h: number, n: number, fits: number): void {
  x = Math.min(x, d.w - 5); const w = Math.min(13, d.w - x + 4);
  const p = m.page!, last = n - fits, top = p.top; if (last <= 0) return;
  const to = (v: number) => { const t = Math.min(last, Math.max(0, Math.round(v))); if (t === p.top) return; p.top = t; m.sound('move'); m.touch(); };
  d.icon('tri-up', x, y, top > 0 ? WHITE : DIM); d.icon('tri-down', x, y + h - 3, top < last ? WHITE : DIM);
  for (const [id, label, by, Y] of [['scroll-up', 'Up', -1, y - 4], ['scroll-down', 'Down', 1, y + h - 7]] as const) if (by < 0 ? top > 0 : top < last) laid.zones.push({ id, label, x: x - 4, y: Y, w, h: 11, act: () => to(p.top + by), again: true });
  laid.scroll = by => to(p.top + by);
  const from = y + 7, L = h - 14; if (L < 16) return;
  const t = Math.max(7, Math.round(L * fits / n)), at = Math.round((L - t) * top / last);
  for (let k = 0; k < L; k += 4) if (k + 2 <= at || k >= at + t) d.rect(x + 2, from + k, 1, 2, GREY);
  d.rect(x + 1, from + at, 3, t, WHITE);
  laid.zones.push({ id: 'scroll', label: `Lines ${top + 1} to ${top + fits} of ${n}`, x: x - 4, y: from, w, h: L, act: () => {}, slide: (_, v, more) => {
    const Y = v * L; if (!more) { const a = Math.round((L - t) * p.top / last); grip = Y >= a && Y <= a + t ? Y - a : t / 2; } to((Y - grip) / (L - t) * last);
  } });
}
