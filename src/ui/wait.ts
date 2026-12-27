/** The one bar, for the start alone: how full it is. After the first whole picture only a file that failed speaks. No page and no clock of its own. */
import type { Progress, Step } from '../core/progress';

const WORDS: Record<Step, string> = { load: 'Loading', make: 'Making the galaxy', prepare: 'Preparing' };
const FIRST = ['load', 'make', 'prepare'] as const;
/** Seconds each part of a start takes (`rest`: from the first whole picture until it stands still), and shaders the first picture needs, until this browser has measured its own. */
const USUAL = { load: 4, make: 7.5, prepare: 5, rest: 3, shaders: 40 };
type Measured = typeof USUAL;
const KEY = 'almagest.start', ALMOST = .97;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface Bar { /** For a screen reader. */ word: string; share: number; failed?: Progress['failed'] }

export class Wait {
  private steps = new Map<Step, Progress>();
  /** begun: until the picture stands. rest: until it stands still. full: while the screen opens. */ private at: 'none' | 'begun' | 'rest' | 'full' = 'none';
  private stood = 0; private measured?: Measured;
  /** A file that failed after the start. */ private late: Progress['failed'];
  private high = 0;
  private usual: Measured = USUAL; private began: Partial<Record<Step, number>> = {}; private ended: Partial<Record<Step, number>> = {};
  constructor(private readonly now: () => number, private readonly store?: Store) {}

  get visited() {
    try { return !!this.store?.getItem(KEY); } catch { return false; }
  }
  /** The page opens. `stored`: its files are in the browser's store, and loading takes no time worth a share. */
  begin(stored = false) {
    try { const m = JSON.parse(this.store?.getItem(KEY) ?? 'null') as Partial<Measured> | null; if (m && Object.keys(USUAL).every(k => Number.isFinite(m[k as 'load']) && m[k as 'load']! >= 0)) this.usual = m as Measured; } catch { /* the usual times */ }
    if (!stored) this.usual = { ...this.usual, load: Math.max(this.usual.load, USUAL.load) };
    this.at = 'begun'; this.high = 0; this.steps.clear();
    for (const step of FIRST) this.steps.set(step, { step, done: 0, of: 1 });
    this.began.load = this.now();
  }
  hear(p: Progress) {
    if (this.at !== 'begun') { if (p.step === 'load') this.late = p.failed; return; }
    const t = this.now();
    this.steps.set(p.step, p);
    this.began[p.step] ??= t; if (p.done >= p.of && !p.failed) this.ended[p.step] ??= t;
    this.high = Math.max(this.high, this.reached());
  }
  /** The first whole picture is drawn behind the screen. */
  stands() {
    if (this.at !== 'begun') {
      if (!this.visited) try { this.store?.setItem(KEY, JSON.stringify({ opened: true })); } catch {}
      return;
    }
    const t = this.now(), took = (a = t, b = t) => Math.max(0, b - a) / 1000, m = { load: took(this.began.load, this.ended.load), make: took(this.began.make, this.ended.make), prepare: took(this.ended.load, t), rest: this.usual.rest, shaders: this.steps.get('prepare')!.of };
    try { this.store?.setItem(KEY, JSON.stringify(m)); } catch { /* next time as usual */ }
    this.measured = m; this.stood = t; this.at = 'rest';
  }
  /** It stands still, and the screen begins to open: only now is the bar full. */
  opens() {
    if (this.at !== 'rest') return;
    this.at = 'full';
    if (this.measured) { this.measured.rest = Math.max(0, this.now() - this.stood) / 1000; try { this.store?.setItem(KEY, JSON.stringify(this.measured)); } catch { /* next time as usual */ } }
  }
  /** The file that failed is not needed any more. True when that was still said. */
  forget() { const was = !!this.late; this.late = undefined; return was; }
  /** The screen has opened, or no picture will come and something else says why. */
  stop() { this.at = 'none'; this.steps.clear(); this.late = undefined; }
  private part(p: Progress) { const of = p.step === 'prepare' ? Math.max(p.of, this.usual.shaders) : p.of; return of > 0 ? Math.min(1, Math.max(0, p.done / of)) : 1; }
  private reached() {
    const all = [...this.steps.values()], sum = all.reduce((n, p) => n + this.usual[p.step], this.usual.rest) || 1;
    return Math.min(ALMOST, all.reduce((n, p) => n + this.usual[p.step] * this.part(p), 0) / sum);
  }
  /** What is drawn now, or nothing. */
  get bar(): Bar | null {
    if (this.late) return { word: '', share: 0, failed: this.late };
    if (this.at === 'none') return null;
    const all = [...this.steps.values()], failed = all.find(p => p.failed)?.failed, p = failed ? undefined : all.find(p => p.done < p.of);
    // How far a picture is from rest nobody can say: this last part goes by the time it took before, ever more slowly, and never to the end.
    if (this.at === 'rest') return { word: WORDS.prepare, share: this.high + (ALMOST - this.high) * (1 - Math.exp(-(this.now() - this.stood) / 1000 / Math.max(.5, this.usual.rest))) };
    return this.at === 'full' ? { word: WORDS.prepare, share: 1 } : { word: WORDS[p?.step ?? 'prepare'], share: this.high, failed };
  }
}
