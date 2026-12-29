/** A finger on an open page: it pushes the lines, draws the sheet up or away, and throws a list that goes on by itself for a while. Points of the window go in, dots come out. */
import type { Digicam } from './digicam';
import type { Laid } from './paint';
import { sheetTop, type Frame } from './form';
import type { Box } from './screen';

/** Points a finger goes before it is clear what it means. */
const CLEAR = 8;
const within = (b: Box, x: number, y: number) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
type Way = 'open' | 'list' | 'sheet' | 'side' | 'none';
export class SheetHand {
  private from: { x: number; y: number; head: boolean; way: Way; slip: number; pull: number; owed: number; side: ((dx: number) => void) | null } | null = null;
  private last = { v: 0, w: 0, at: 0, x: 0, y: 0 };
  private throwing = 0;
  constructor(private readonly m: Digicam, private readonly laid: () => Laid, private readonly each: () => number, private readonly ask: () => void, private readonly frame: (go: (now: number) => void) => number = go => requestAnimationFrame(go), private readonly stop: (id: number) => void = id => cancelAnimationFrame(id)) {}
  /** A finger comes down; true when it is on a sheet. */
  begin(x: number, y: number, at: number): boolean {
    this.stop(this.throwing); this.from = null; const s = this.laid().sheet, p = this.m.page, k = this.each(); if (!s || !p || !within(s.box, x / k, y / k)) return false;
    this.from = { x, y, head: y / k < s.head.y + s.head.h, way: 'open', slip: p.top * s.pitch + (p.slip ?? 0), pull: p.pull ?? 0, owed: 0, side: this.laid().pulls?.find(q => within(q.box, x / k, y / k))?.by ?? null }; this.last = { v: 0, w: 0, at, x, y }; return true;
  }
  /** True once the finger pushes something: then it presses nothing any more. */
  move(x: number, y: number, at: number): boolean {
    const f = this.from, s = this.laid().sheet, p = this.m.page; if (!f || !s || !p) return false;
    const dx = x - f.x, dy = y - f.y, k = this.each(), dt = Math.max(1, at - this.last.at), by = x - this.last.x;
    this.last = { v: .6 * (y - this.last.y) / dt + .4 * this.last.v, w: .6 * by / dt + .4 * this.last.w, at, x, y };
    if (f.way === 'open') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < CLEAR) return false;
      const upright = Math.abs(dy) >= Math.abs(dx), out = s.up ? dy > 0 : (s.near ? dx : -dx) > 0;
      f.way = !upright && f.side ? 'side' : s.up ? upright ? f.head || out && f.slip <= 0 ? 'sheet' : 'list' : 'none' : !upright && out ? 'sheet' : upright && !f.head ? 'list' : 'none';
      if (f.way === 'side') { f.side!(dx / k); this.m.touch(); return true; }
    }
    if (f.way === 'side') { f.side!(by / k); this.m.touch(); }
    else if (f.way === 'list') this.push(f.slip - dy / k, dy - f.owed, d => { f.owed += d; });
    else if (f.way === 'sheet') { p.pull = s.up ? f.pull + dy / k : Math.max(0, (s.near ? dx : -dx) / k); this.m.touch(); }
    return f.way !== 'none';
  }
  private get most() { const l = this.laid(); return Math.max(0, (l.count ?? 0) - (l.fits ?? 0)) * (l.sheet?.pitch ?? 1); }
  /** Lines to a place, in dots from the first. A list that is not made of plain lines is walked instead. */
  private push(to: number, by: number, took: (d: number) => void) {
    const l = this.laid(), p = this.m.page!, P = l.sheet!.pitch;
    if (l.fits === undefined) { const step = 30, n = Math.trunc(by / step); if (n) { took(n * step); for (let i = 0; i < Math.abs(n); i++) this.m.scroll(-Math.sign(n)); } return; }
    const at = Math.min(this.most, Math.max(0, to)); p.top = Math.floor(at / P); p.slip = Math.round(at - p.top * P); p.loose = true; this.m.touch();
  }
  /** Let go. `lost`: taken away by the system, so nothing is meant by it. */
  end(at: number, lost = false): void {
    const f = this.from, s = this.laid().sheet, p = this.m.page, m = this.m, k = this.each(); this.from = null; if (!f || !s || !p) return;
    const still = at - this.last.at > 80, v = still || lost ? 0 : this.last.v, w = still || lost ? 0 : this.last.w;
    if (f.way === 'sheet') {
      const pull = p.pull ?? 0; p.pull = 0;
      if (s.up) {
        const step = p.step ?? 0, low = sheetTop(s.H, s.inset, 0), high = sheetTop(s.H, s.inset, 1), to = (step ? high : low) + pull + v * 160 / k;
        if (!lost && to > (low + s.H) / 2) this.shut(); else if (!lost) { const next = to < (low + high) / 2 ? 1 : 0; if (next !== step) { p.step = next; m.sound('detent'); } }
      } else if (!lost && pull + (s.near ? w : -w) * 160 / k > s.box.w * .4) this.shut();
      m.touch(); this.ask(); return;
    }
    const side = f.way === 'side' ? f.side! : null; if (!side && (f.way !== 'list' || this.laid().fits === undefined) || Math.abs(side ? w : v) < .15) return;
    // Thrown: it slows down by itself and stops at an end.
    let speed = (side ? w : -v) / k, before = 0, place = p.top * s.pitch + (p.slip ?? 0);
    const go = (now: number) => {
      if (m.page !== p || !this.laid().sheet) return; const dt = before ? Math.min(50, now - before) : 16; before = now; const d = speed * dt; speed *= Math.exp(-dt / 325); place += d;
      if (side) { side(d); m.touch(); } else this.push(place, 0, () => {}); this.ask();
      if (Math.abs(speed) > .02 && (side || place > 0 && place < this.most)) this.throwing = this.frame(go);
    };
    this.throwing = this.frame(go);
  }
  private shut() { const m = this.m; m.typing = null; m.listen = null; m.hands.grab = undefined; m.closePage(); m.sound('back'); m.stirred(); }
}
/** What of a frame the hand needs to know. */
export const sheetOf = (f: Frame, box: Box) => ({ box, head: { x: box.x, y: box.y, w: box.w, h: f.top - box.y }, up: f.form === 'upright', near: f.side === 'right', pitch: f.pitch, H: f.H, inset: f.inset });
