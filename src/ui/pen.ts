/** Letters for Find without a keyboard: two lines under the field, walked with the arrows. It comes with the engine. */
import type { Digicam, Dir, Duty } from './digicam';
import type { Frame, Zone } from './paint';
import { BLACK, WHITE, measure, type Dots } from './screen';

const LINES = ['abcdefghijklmnopqrstuvwxyz', '0123456789.,+-_'], ALL = LINES.join(''), FIRST = LINES[0]!.length, STEP = 9;
export class Pen {
  constructor(private readonly m: Digicam) {}
  turn() { const p = this.m.page!; if (p.letter === undefined) { p.letter = 0; this.m.sound('open'); } else { delete p.letter; this.m.sound('back'); } this.m.touch(); }
  back() { const q = this.m.page!.q ?? ''; if (!q) return this.m.sound('no'); this.m.typed(q.slice(0, -1)); this.m.sound('move'); }
  private write(i: number) { const c = ALL[i]!; this.m.typed((this.m.page!.q ?? '') + (c === '_' ? ' ' : c)); this.m.sound('ok'); }
  duty(): Record<Dir, Duty> {
    const m = this.m, p = m.page!, i = p.letter!, line = i < FIRST ? 0 : 1, from = line ? FIRST : 0, n = LINES[line]!.length, go = (to: number): (() => void) => () => { p.letter = to; m.sound('move'); m.touch(); };
    const down = line ? () => { delete p.letter; m.sound('move'); m.touch(); } : go(FIRST + Math.min(i, LINES[1]!.length - 1));
    return { left: ['', go(from + (i - from + n - 1) % n)], right: ['', go(from + (i - from + 1) % n)], up: ['', line ? go(i - FIRST) : null], down: ['', down], set: ['Write', () => this.write(i)] };
  }
  /** Returns where the list goes on. */
  draw(d: Dots, f: Frame, top: number, z: Zone[]): number {
    LINES.forEach((l, k) => { const wide = Math.min(STEP, (f.right - 8) / FIRST), x0 = f.right - Math.round(FIRST * wide), y = top + k * 13; [...l].forEach((c, n) => {
      const i = n + (k ? FIRST : 0), on = this.m.page!.letter === i, x = Math.round(x0 + n * wide), w = measure(c === '_' ? 'n' : c), at = x + Math.round((wide - w) / 2);
      if (on) d.rect(x, y - 2, Math.round(wide), 12, WHITE);
      if (c === '_') d.rect(x + 2, y + 6, 5, 1, on ? BLACK : WHITE); else d.text(c, at, y, on ? BLACK : WHITE);
      z.push({ id: 'letter-' + i, label: c === '_' ? 'Space' : c, x, y: y - 3, w: Math.round(wide), h: 13, on, act: () => { this.m.page!.letter = i; this.write(i); } });
    }); });
    return top + 33;
  }
}
