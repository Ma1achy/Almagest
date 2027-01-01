import { attempt, type Result } from '../../../../core/result';
import { profileMs } from '../../../../core/tape/profile';

import { lastWords, refusedPipelines } from './last-words';
import { logMessage } from '../../../../core/messages/log';

export const CAREFUL_FRAMES = 60;
export const STRIKES = 2;
export const RETRY_MS = 500;
const LAST = new Set(['compose-display', 'film']);
const KEPT = 40;
const FRAME = 'the frame';

export interface Refusal { readonly frames: number; readonly why: string }
// source: OURS, a refusal may be heard after the frame that follows it has ended well
const HEARD_LATE = 3;

export interface PassGuard {
  skips(pass: string): boolean;
  run<T>(pass: string, encode: () => T): Result<T, { kind: 'encode'; pass: string; cause: unknown }>;
}

export class Faults {
  careful = 0;
  refused = 0; dropped = 0; leftOut = 0;
  lastAt = -Infinity;
  stopped = '';
  private why = '';
  private untold = 0;
  private strikes = new Map<string, number>();
  private out = new Map<string, string>();
  private said = new Set<string>();
  private frameAt = ''; private viewAt = '';
  private outAt = ''; private stoppedAt = ''; private triedAt = -Infinity;
  private threw = new WeakMap<object, string>();

  constructor(private readonly tell: (text: string) => void = text => { console.error('[Almagest GPU]', text); logMessage(text, 'error'); },
    private readonly now: () => number = profileMs) {}

  get passesOut(): string[] { return [...this.out.keys()]; }
  get reasons(): Record<string, string> { return Object.fromEntries(this.out); }
  readonly log: string[] = [];
  get refusal(): Refusal | undefined {
    return this.untold > 0 || this.stopped ? { frames: this.refused + this.dropped, why: this.why || this.stopped } : undefined;
  }
  get told(): { count: number; said: readonly string[] } { return { count: this.refused + this.dropped, said: this.log }; }
  get active(): boolean { return this.careful > 0 || this.out.size > 0; }

  say(text: string, what = text): void { if (!this.said.has(what)) { this.said.add(what); if (this.log.length < KEPT) this.log.push(text); this.tell(text); } }

  mark(error: unknown, pass: string): void { if (error && typeof error === 'object' && !this.threw.has(error)) this.threw.set(error, pass); }
  passOf(error: unknown): string | null {
    for (let e = error, i = 0; e && typeof e === 'object' && i < 5; e = (e as Error).cause, i++) { const p = this.threw.get(e); if (p) return p; }
    return null;
  }

  refuse(where: string, said: string): boolean {
    const message = [lastWords(said), ...(/invalid/i.test(said) ? refusedPipelines : [])].join('\n');
    this.refused++;
    this.why = message;
    const named = /^(?:Display frame, )?pass '(.+)'$/.exec(where)?.[1];
    const hint = named ?? /PassEncoder "([^":]+)/.exec(message)?.[1];
    this.say(`The device refused ${named ? `pass '${named}'` : hint ? `the frame, at pass '${hint}'` : where || 'a command'}. ${message}`);
    const first = !this.careful;
    this.trouble();
    return named ? this.strike(named, message) : first;
  }

  throw(error: unknown): boolean {
    this.dropped++;
    const pass = this.passOf(error);
    let cause = error; while (cause instanceof Error && cause.cause instanceof Error) cause = cause.cause;
    const message = error instanceof Error ? error.message : String(error);
    this.why = message;
    this.say(`Error while drawing ${pass ? `pass '${pass}'` : 'a frame'}: ${message}\n${cause instanceof Error ? cause.stack ?? '' : ''}`, `${pass}: ${(cause instanceof Error ? cause.message : message).replace(/^pass '[^']*': /, '')}`);
    this.trouble();
    if (this.strike(pass ?? FRAME, message) && !pass && this.strikes.get(FRAME)! >= STRIKES) this.stopped = message;
    return !this.stopped;
  }

  private trouble() { this.careful = CAREFUL_FRAMES; this.untold = HEARD_LATE; this.lastAt = this.now(); }
  private strike(pass: string, message: string): boolean {
    if (this.out.has(pass)) return false;
    const n = (this.strikes.get(pass) ?? 0) + 1;
    this.strikes.set(pass, n);
    if (n < STRIKES || pass === FRAME) return true;
    this.out.set(pass, message);
    this.leftOut++; this.outAt = this.frameAt;
    if (LAST.has(pass)) this.stopped = message;
    this.say(`Pass '${pass}' failed twice and is left out until the scene or a setting changes.`);
    return true;
  }

  blank(pass: string): void {
    const why = [...this.out].find(([p]) => p === pass || p === `${pass}, plain`)?.[1] ?? [...this.out.values()][0] ?? '';
    this.stopped ||= `pass '${pass}' is left out${why ? `: ${why}` : ''}`;
  }

  clean(): void { if (this.untold) this.untold--; if (this.careful && !--this.careful) for (const p of [...this.strikes.keys()]) if (!this.out.has(p)) this.strikes.delete(p); }

  changed(scene: () => string): boolean {
    if (!this.active) { this.frameAt = ''; return false; }
    const key = this.frameAt = scene();
    if (!this.out.size) return false;
    if (!this.outAt) { this.outAt = key; return false; }
    if (key === this.outAt) return false;
    for (const p of this.out.keys()) this.strikes.set(p, STRIKES - 1);
    this.stopped = this.stoppedAt = '';
    this.out.clear(); this.outAt = '';
    this.careful = CAREFUL_FRAMES;
    return true;
  }

  mayDraw(view: () => string): boolean {
    if (!this.stopped) { this.viewAt = this.active ? view() : ''; return true; }
    const now = this.now();
    if (!this.stoppedAt) { this.stoppedAt = this.viewAt || view(); this.triedAt = now; return false; }
    if (now - this.triedAt < RETRY_MS) return false;
    this.triedAt = now;
    if (view() === this.stoppedAt) return false;
    this.stopped = this.stoppedAt = '';
    this.strikes.set(FRAME, STRIKES - 1);
    for (const p of [...this.out.keys()]) { this.out.delete(p); this.strikes.set(p, STRIKES - 1); this.careful = CAREFUL_FRAMES; }
    return true;
  }

  reset(): void { this.careful = 0; this.strikes.clear(); this.out.clear(); this.stopped = this.stoppedAt = this.outAt = this.frameAt = this.viewAt = ''; }

  guard(scope: <T>(label: string, run: () => T) => T, send: () => void): PassGuard {
    return {
      skips: pass => this.out.has(pass),
      run: (pass, encode) => {
        return attempt(() => {
          if (!this.careful) return encode();
          return scope(`pass '${pass}'`, () => { const made = encode(); send(); return made; });
        }, cause => {
          this.mark(cause, pass);
          return { kind: 'encode', pass, cause } as const;
        });
      },
    };
  }
}
