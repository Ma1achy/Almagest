/** The date of a star system's clock, part by part, and the times and places one jumped from. It comes with the engine. */
import type { Digicam } from './digicam';
import type { SavedView } from './engine';
import type { Row } from './rows';
import * as say from './say';

export class DatePage {
  /** Where and when one was before each jump, the last first. They last as long as the page. */
  been: (SavedView & { small?: CanvasImageSource })[] = [];
  private now: CanvasImageSource | undefined; private asked = false;
  constructor(private readonly m: Digicam) {}
  rows(): Row[] { const e = this.m.engine!; return e.time().kind !== 'system' ? [] : this.m.page!.slot === 'before' ? this.before() : this.date(); }
  /** Notes where and when one is, before a jump to elsewhere. */
  leave(small?: CanvasImageSource) { this.been = [{ ...this.m.engine!.saved(), ...small ? { small } : {} }, ...this.been].slice(0, 12); }
  private before(): Row[] {
    const e = this.m.engine!, when = (v: SavedView) => say.brief(e.unixOf(v.moment));
    // How it looks now, asked for once each time the list is opened.
    if (!this.asked) { this.asked = true; this.m.out.peek?.(s => { this.now = s; this.m.touch(); }); this.m.later('been', 2000, () => { this.asked = false; }); }
    return [{ id: 'been-now', name: 'Now', text: say.brief(e.unix()), image: () => this.now, run: () => { this.m.closePage(); }, does: 'Go' }, ...this.been.map((v, i): Row => ({ id: 'been-' + i, name: v.name || 'Here', text: v.system ? when(v) : 'Galaxy', image: () => v.small, run: () => this.m.openPicture(v), does: 'Go' }))];
  }
  /** Each part of the date on a line. A day that is typed, or that the new month does not have, becomes its last; a step past the end carries on into the next. */
  private date(): Row[] {
    const e = this.m.engine!, d = new Date(e.unix()), at = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()] as [number, number, number, number, number];
    if (Number.isNaN(d.getTime())) return [];
    const set = (i: number, v: number, again = false) => {
      const to = [...at] as typeof at; to[i] = v;
      if (i < 2) { const first = new Date(0); first.setUTCFullYear(to[0], to[1] + 1, 0); to[2] = Math.min(to[2], first.getUTCDate()); }
      const t = new Date(e.unix()); t.setUTCFullYear(to[0], to[1], to[2]); t.setUTCHours(to[3], to[4]);
      if (Number.isNaN(t.getTime()) || Math.abs(to[0]) > 200000) return false;
      if (!again) this.leave(); e.toDate(t.getTime()); this.m.touch(); return true;
    };
    const line = (i: number, name: string, text: string, least: number, most: number): Row => ({ id: 'date-' + name.toLowerCase(), name, text, typed: String(i === 1 ? at[1] + 1 : at[i]), step: (by, again) => { set(i, at[i]! + by, again); },
      type: t => { const m = i === 1 ? say.month(t) : -1, n = m >= 0 ? m + 1 : /^-?\d+$/.test(t.trim()) ? Number(t) : NaN; if (!(n >= least && n <= most)) return false; const last = new Date(0); last.setUTCFullYear(at[0], at[1] + 1, 0);
        return set(i, i === 1 ? n - 1 : i === 2 ? Math.min(n, last.getUTCDate()) : n); } });
    return [line(0, 'Year', String(at[0]), -200000, 200000), line(1, 'Month', say.brief(e.unix()).split(' ')[1]!, 1, 12), line(2, 'Day', String(at[2]), 1, 31), line(3, 'Hour', String(at[3]).padStart(2, '0'), 0, 23), line(4, 'Minute', String(at[4]).padStart(2, '0'), 0, 59)];
  }
}
