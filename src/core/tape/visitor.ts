import { profileMs } from './profile';

interface Paced { readonly on?: boolean; readonly stats: { readonly sent: number }; idle(): Promise<void> }
interface Guarded { paced?: Paced; gpuPiece?: (what: string, ms: number, compiled: number) => void }
export interface PictureCost { readonly atMs: number; readonly gapMs: number; readonly pieces: number; readonly pageMs: number; readonly chipMs: number; readonly toolMs: number; readonly visitorMs: number }

// source: OURS, the last minutes of an arrival
const MOST = 2000, TOLD = 8;

// source: tools/cli/gpu-safe/paced.js, under the guard each piece of work goes alone and is waited for, and the next picture waits for all of them. A visitor's page has the thread and the chip at work beside each other, so there a picture stands as long as the longer of the two
export class PicturesUnderGuard {
  private readonly rows: PictureCost[] = [];
  private open?: { startMs: number; sent: number; chipMs: number; pageMs: number; doneMs?: number };

  constructor(private readonly paced: Paced, private readonly nowMs = profileMs) {}

  piece(ms: number): void { if (this.open) this.open.chipMs += ms; }

  begin(): void {
    const { open, paced: { stats } } = this, startMs = this.nowMs();
    if (open) {
      const { chipMs, pageMs } = open, doneMs = open.doneMs ?? startMs;
      this.rows.push({ atMs: open.startMs, gapMs: startMs - open.startMs, pieces: stats.sent - open.sent, pageMs, chipMs,
        toolMs: Math.max(0, doneMs - open.startMs - pageMs - chipMs), visitorMs: Math.max(pageMs, chipMs) });
      if (this.rows.length > MOST) this.rows.shift();
    }
    this.open = { startMs, sent: stats.sent, chipMs: 0, pageMs: 0 };
  }

  async end(): Promise<void> {
    const { open } = this;
    if (!open) return;
    open.pageMs = this.nowMs() - open.startMs;
    await this.paced.idle();
    open.doneMs = this.nowMs();
  }

  tell(sinceMs = 0): readonly PictureCost[] { return this.rows.filter(({ atMs, pieces }) => atMs >= sinceMs && pieces > 0); }
}

export function visitorLines(rows: readonly PictureCost[]): string[] {
  const last = rows.at(-1);
  if (!last) return ['No picture has been made under the guard yet'];
  const sum = (key: keyof PictureCost) => rows.reduce((all, row) => all + row[key], 0), mean = (key: keyof PictureCost) => (sum(key) / rows.length).toFixed(1);
  const waits = rows.map(({ visitorMs }) => visitorMs).sort((a, b) => a - b), at = (share: number) => waits[Math.min(waits.length - 1, Math.floor(share * waits.length))]!.toFixed(1);
  const says = ({ pieces, chipMs, pageMs, toolMs, gapMs }: PictureCost) => `${pieces} pieces, chip ${chipMs.toFixed(1)} ms, page ${pageMs.toFixed(1)} ms, the tool's waiting ${toolMs.toFixed(1)} ms, next picture after ${gapMs.toFixed(0)} ms`;
  return [
    `ESTIMATE: a visitor would wait about ${last.visitorMs.toFixed(1)} ms for this picture: ${says(last)}`,
    `ESTIMATE: of ${rows.length} pictures a visitor would wait ${at(.5)} ms for the middle one, ${at(.95)} ms for one in twenty, ${at(1)} ms for the longest; a mean of ${mean('pieces')} pieces, chip ${mean('chipMs')} ms, page ${mean('pageMs')} ms, the tool's waiting ${mean('toolMs')} ms`,
    ...[...rows].sort((a, b) => b.visitorMs - a.visitorMs).slice(0, TOLD).sort((a, b) => a.atMs - b.atMs).map(row => `at ${Math.round(row.atMs)} ms a visitor would wait about ${row.visitorMs.toFixed(1)} ms: ${says(row)}`),
  ];
}

let here: PicturesUnderGuard | undefined, sinceMs = 0;
export function watchPictures(nowMs = profileMs): PicturesUnderGuard | undefined {
  const page = globalThis as Guarded;
  if (!page.paced?.on) return undefined;
  const pictures = here = new PicturesUnderGuard(page.paced, nowMs), heard = page.gpuPiece;
  page.gpuPiece = (what, ms, compiled) => { pictures.piece(ms); heard?.(what, ms, compiled); };
  return pictures;
}
export function startPictures(): void { sinceMs = profileMs(); }
// source: a page without the guard has the visitor's own times already
export const tellPictures = () => here ? visitorLines(here.tell(sinceMs)) : undefined;
