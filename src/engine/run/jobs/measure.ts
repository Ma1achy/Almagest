import { ERROR_PX } from '../level/choose';

export const makerMs = new WeakMap<object, number>();

export interface WorkSample {
  maker: string;
  level: number | null;
  made: number;
  ms: number;
  bytes: number;
  unsized: number;
  hits: number;
  guesses: number;
  used: number;
}

export class WorkMeasures {
  private readonly rows = new Map<string, WorkSample>();
  private readonly unused = new WeakMap<object, { row?: WorkSample; firstUse?: () => void }>();
  private excessPx = 0;
  private batchMs = 0;
  private longestMs = 0;
  private leadMs?: number;
  private latePxS = 0;

  row(source: string, job: string, data: unknown, declaredLevel?: number) {
    const maker = source + '/' + job;
    const level = declaredLevel ?? (data && typeof data === 'object' && 'level' in data && typeof data.level === 'number' ? data.level : null);
    const key = maker + '/' + level;
    let row = this.rows.get(key);
    if (!row) this.rows.set(key, row = { maker, level, made: 0, ms: 0, bytes: 0, unsized: 0, hits: 0, guesses: 0, used: 0 });
    return row;
  }

  made(row: WorkSample, value: object, ms: number, bytes: number | undefined, guessed: boolean, firstUse?: () => void) {
    this.batchMs += ms;
    this.longestMs = Math.max(this.longestMs, ms);
    row.ms += ms;
    if (bytes === undefined) row.unsized++;
    else row.bytes += bytes;
    row.made++;
    if (guessed) {
      row.guesses++;
      const guess = { row, firstUse };
      this.unused.set(value, guess);
      if (!ArrayBuffer.isView(value)) for (const part of Object.values(value)) {
        if (part && typeof part === 'object') this.unused.set(part, guess);
      }
    }
  }

  used(value: object) {
    const guess = this.unused.get(value);
    if (guess?.row) {
      guess.row.used++;
      guess.firstUse?.();
      delete guess.firstUse;
      delete guess.row;
    }
  }

  shown(errorsPx: Iterable<number>, hands = 1) {
    if (this.batchMs > 0) this.leadMs = Math.max(this.longestMs, this.batchMs / hands);
    this.longestMs = this.batchMs = 0;
    this.excessPx = 0;
    for (const px of errorsPx) if (Number.isFinite(px)) this.excessPx += Math.max(0, px - ERROR_PX);
    return this.leadMs;
  }

  elapsed(ms: number) { this.latePxS += this.excessPx * Math.max(0, ms) / 1000; }

  report() {
    const makers = Array.from(this.rows.values(), row => ({ ...row }));
    let guesses = 0, used = 0, hits = 0, made = 0;
    for (const row of makers) {
      guesses += row.guesses; used += row.used; hits += row.hits; made += row.made;
    }
    return { makers, workMs: this.leadMs, latePxS: this.latePxS, hits, hitShare: made + hits ? hits / (made + hits) : null,
      guesses, used, usedShare: guesses ? used / guesses : null };
  }
}
