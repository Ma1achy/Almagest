import { holdPieces } from './pieces';
import { profileMs } from './profile';

export interface Part { readonly what: string; readonly ms: number }
export interface Piece { readonly what: string; readonly startMs: number; readonly ms: number; readonly parts: readonly Part[] }

// source: W3C Long Tasks API, work that holds a thread for 50 ms is long; a worker has no observer for it, so each says itself what it begins
const LONG_MS = 50;
// source: OURS, the last minutes of an arrival
const MOST = 400, PARTS = 6;
// source: OURS, a turn that comes this much later than it was due tells of work that nobody named
const BEAT_MS = 25;

// source: OURS, a piece lasts until the next one begins or the thread has come round to the word it sent to itself, so that what follows on a message counts to it
export class Pieces {
  private readonly rows: Piece[] = [];
  private open?: { what: string; startMs: number; parts: Part[] };
  private endedMs = 0;
  private readonly sums = new Map<string, { times: number; ms: number; mostMs: number }>();
  private readonly fromMs: number;
  private readonly word: MessagePort;
  private readonly beat: ReturnType<typeof setInterval>;
  private dueMs: number;

  constructor(private readonly nowMs = profileMs) {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { this.close(this.nowMs()); };
    this.word = port2;
    this.fromMs = this.endedMs = nowMs();
    this.dueMs = this.fromMs + BEAT_MS;
    this.beat = setInterval(() => { this.turned(); }, BEAT_MS);
  }

  begin(what: string): void {
    const now = this.nowMs();
    this.close(now);
    this.open = { what, startMs: now, parts: [] };
    this.word.postMessage(0);
  }
  part(what: string, ms: number): void { if (ms >= 1) this.open?.parts.push({ what, ms }); }

  private turned(): void {
    const now = this.nowMs(), fromMs = Math.max(this.dueMs - BEAT_MS, this.endedMs);
    if (!this.open && now - fromMs - BEAT_MS >= LONG_MS) this.note({ what: 'not named', startMs: fromMs, ms: now - fromMs, parts: [] });
    this.dueMs = now + BEAT_MS;
  }
  private close(now: number): void {
    const { open } = this;
    if (!open) return;
    this.open = undefined;
    this.endedMs = now;
    const ms = now - open.startMs;
    const sum = this.sums.get(open.what) ?? { times: 0, ms: 0, mostMs: 0 };
    this.sums.set(open.what, { times: sum.times + 1, ms: sum.ms + ms, mostMs: Math.max(sum.mostMs, ms) });
    if (ms >= LONG_MS) this.note({ what: open.what, startMs: open.startMs, ms, parts: gathered(open.parts) });
  }
  private note(piece: Piece): void {
    this.rows.push(piece);
    if (this.rows.length > MOST) this.rows.shift();
  }

  tell() { return { fromMs: this.fromMs, nowMs: this.nowMs(), sums: [...this.sums].map(([what, sum]) => ({ what, ...sum })).sort((a, b) => b.ms - a.ms), rows: [...this.rows] }; }
  stop(): void { clearInterval(this.beat); this.word.close(); }
}

function gathered(parts: readonly Part[]): Part[] {
  const sums = new Map<string, number>();
  for (const { what, ms } of parts) sums.set(what, (sums.get(what) ?? 0) + ms);
  return [...sums].map(([what, ms]) => ({ what, ms })).sort((a, b) => b.ms - a.ms).slice(0, PARTS);
}

let here: Pieces | undefined;
export function watchPieces(): void { here?.stop(); holdPieces(here = new Pieces()); }
export const tellPieces = () => here?.tell();
