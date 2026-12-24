/** The one bar for everything the visitor waits for: when it shows, how full it is, what it says. No page and no clock of its own. */
import type { Progress, Step } from '../progress';

const WORDS: Record<Step, string> = { load: 'Loading', make: 'Making the galaxy', prepare: 'Preparing', ground: 'Making the ground' };
const FIRST = ['load', 'make', 'prepare'] as const;
/** Seconds each part of a start takes, and shaders the first picture needs, until this browser has measured its own. */
const USUAL = { load: 4, make: 7.5, prepare: 5, shaders: 40 };
type Measured = typeof USUAL;
const KEY = 'almagest.start', PATIENCE_MS = 500, LEAST_MS = 400, FULL_MS = 150, ALMOST = .97;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface Bar { word: string; amount: string; share: number; small: boolean; failed?: Progress['failed'] }

export class Wait {
  private steps = new Map<Step, Progress>();
  /** Until the first true picture stands. */ private first = false;
  private since = Infinity; private patience = 0; private up = Infinity; private over = Infinity; private high = 0;
  private usual: Measured = USUAL; private began: Partial<Record<Step, number>> = {}; private ended: Partial<Record<Step, number>> = {};
  constructor(private readonly now: () => number, private readonly store?: Store) {}

  /** The page opens. Files that are in the browser's store come so fast that a bar would only flash: it is held back a moment. */
  begin(stored = false) {
    try { const m = JSON.parse(this.store?.getItem(KEY) ?? 'null') as Partial<Measured> | null; if (m && Object.keys(USUAL).every(k => Number.isFinite(m[k as 'load']) && m[k as 'load']! >= 0)) this.usual = m as Measured; } catch { /* the usual times */ }
    if (!stored) this.usual = { ...this.usual, load: Math.max(this.usual.load, USUAL.load) };
    this.first = true; this.small = false; this.since = this.now(); this.patience = stored ? PATIENCE_MS : 0; this.high = 0; this.steps.clear();
    for (const step of FIRST) this.steps.set(step, { step, done: 0, of: 1 });
    this.began.load = this.since;
  }
  hear(p: Progress) {
    const t = this.now(), done = p.done >= p.of && !p.failed;
    if (!this.first && this.done()) { if (done) return; this.steps.clear(); this.small = true; this.high = 0; this.since = t; this.patience = PATIENCE_MS; this.up = this.over = Infinity; }
    this.steps.set(p.step, p);
    this.began[p.step] ??= t; if (done) this.ended[p.step] ??= t;
    this.high = Math.max(this.high, this.reached());
    if (!this.first && this.done()) this.end(t);
  }
  /** The first true picture is on the screen. */
  stands() {
    if (!this.first) return;
    const t = this.now(), took = (a = t, b = t) => Math.max(0, b - a) / 1000, m = { load: took(this.began.load, this.ended.load), make: took(this.began.make, this.ended.make), prepare: took(this.ended.load, t), shaders: this.steps.get('prepare')!.of };
    try { this.store?.setItem(KEY, JSON.stringify(m)); } catch { /* next time as usual */ }
    this.first = false; for (const [k, p] of this.steps) this.steps.set(k, { ...p, done: p.of, failed: undefined }); this.end(t);
  }
  /** No picture will come: something else says why. */
  stop() { this.first = false; this.steps.clear(); this.since = this.up = this.over = Infinity; }
  private end(t: number) { this.over = t; if (t - this.since < this.patience && this.up === Infinity) this.since = Infinity; }
  private done() { return [...this.steps.values()].every(p => p.done >= p.of && !p.failed); }
  private part(p: Progress) { const of = this.first && p.step === 'prepare' ? Math.max(p.of, this.usual.shaders) : p.of; return of > 0 ? Math.min(1, Math.max(0, p.done / of)) : 1; }
  private reached() {
    const all = [...this.steps.values()], of = (p: Progress) => this.first ? this.usual[p.step as 'load'] ?? 0 : 1, sum = all.reduce((n, p) => n + of(p), 0) || 1;
    return Math.min(ALMOST, all.reduce((n, p) => n + of(p) * this.part(p), 0) / sum);
  }
  /** What is drawn now, or nothing. */
  get bar(): Bar | null {
    const t = this.now();
    if (this.since === Infinity) return null;
    if (this.over < Infinity && t >= Math.max(this.up + LEAST_MS, this.over + FULL_MS)) return null;
    const failed = [...this.steps.values()].find(p => p.failed)?.failed;
    if (this.up === Infinity) { if (t - this.since < this.patience && !failed) return null; this.up = t; }
    const p = [...this.steps.values()].find(p => p.done < p.of || p.failed), full = this.over < Infinity;
    return { word: this.word = p ? WORDS[p.step] : this.word || WORDS.prepare, amount: !full && p?.megabytes ? `${p.megabytes[0].toFixed(1)} of ${p.megabytes[1].toFixed(1)} MB` : '', share: full ? 1 : this.high, small: this.small, failed };
  }
  private small = false; private word = '';
  /** ms until it looks different by itself, or Infinity. */
  get next(): number {
    const t = this.now();
    if (this.since === Infinity) return Infinity;
    if (this.over < Infinity) { const end = Math.max((this.up === Infinity ? 0 : this.up) + LEAST_MS, this.over + FULL_MS); return end > t ? end - t : Infinity; }
    return this.up === Infinity ? Math.max(1, this.since + this.patience - t) : Infinity;
  }
}
