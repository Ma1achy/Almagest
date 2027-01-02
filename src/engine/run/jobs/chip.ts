import { attempt, attemptAsync, failed, type Result } from '../../../core/result';
import { pieceBegins } from '../../../core/tape/pieces';
import { answering } from '../../../core/workers/spawn';
export interface ChipMade { readonly texels: ArrayBuffer; readonly chipMs?: number }
export interface ChipHand {
  sky?(id: number, ask: object, signal: AbortSignal, page: (index: number) => void): Promise<Result<void, ChipFault>>;
  releaseSky?(id: number): void;
  readonly numbers?: Readonly<Record<string, number>>;
  open(program: string): Promise<void>;
  make(program: string, ask: object, errorPx: number): Promise<ChipMade>;
}
type Asked = { sky: number; ask: object } | { cancelSky: number } | { releaseSky: number } | { open: string } | { id: number; program: string; ask: object; errorPx: number };
type Told = { sky: number; page: number } | { sky: number; result: Result<void, ChipFault> } | { opened: string } | { id: number; reply: Result<ChipMade, ChipFault> };
export interface ChipFault { readonly kind: 'chip'; readonly why: string }
const chipFault = (cause: unknown): ChipFault => ({ kind: 'chip', why: String(cause) });

export function serveChip(port: MessagePort, hand: () => ChipHand | undefined) {
  const active = new Map<number, AbortController>();
  const tell = (told: Told, move: Transferable[] = []) => { port.postMessage(told, move); };
  port.onmessage = answering(async ({ data }: MessageEvent<Asked>) => {
    const at = hand();
    if ('cancelSky' in data) { active.get(data.cancelSky)?.abort(); return; }
    if ('releaseSky' in data) { at?.releaseSky?.(data.releaseSky); return; }
    if ('sky' in data) {
      const { sky, ask } = data, stop = new AbortController();
      active.set(sky, stop);
      const result = at?.sky ? await attemptAsync(() => at.sky!(sky, ask, stop.signal, page => tell({ sky, page })), chipFault)
        : failed(chipFault('The page has no sky writer'));
      active.delete(sky);
      tell({ sky, result: result.ok ? result.value : result });
      return;
    }
    if ('open' in data) {
      const opened = at && await attemptAsync(() => at.open(data.open), chipFault);
      if (opened?.ok) tell({ opened: data.open });
      return;
    }
    const { id, program, ask, errorPx } = data;
    const reply = at ? await attemptAsync(() => at.make(program, ask, errorPx), chipFault) : failed(chipFault('The page has no chip now'));
    tell({ id, reply }, reply.ok ? [reply.value.texels] : []);
  });
}

export class Chip {
  private readonly skies = new Map<number, { page(index: number): void; done(result: Result<void, ChipFault>): void }>();
  private readonly opened = new Set<string>();
  private readonly asked = new Set<string>();
  private readonly waiting = new Map<number, { program: string; done(reply: Result<ChipMade, ChipFault>): void }>();
  private readonly times = new Map<string, number>();
  private next = 0;
  constructor(private readonly port: MessagePort) {
    port.onmessage = ({ data }: MessageEvent<Told>) => {
      pieceBegins('word of the chip');
      if ('sky' in data) {
        const pending = this.skies.get(data.sky);
        if ('page' in data) pending?.page(data.page);
        else { this.skies.delete(data.sky); pending?.done(data.result); }
        return;
      }
      if ('opened' in data) { this.opened.add(data.opened); return; }
      const wish = this.waiting.get(data.id);
      if (!wish) return;
      this.waiting.delete(data.id);
      const { reply } = data;
      if (reply.ok && reply.value.chipMs !== undefined) this.times.set(wish.program, reply.value.chipMs);
      wish.done(reply);
    };
  }
  releaseSky(id: number) {
    this.port.postMessage({ releaseSky: id } satisfies Asked);
  }
  laySky(ask: object, move: ArrayBuffer[], signal: AbortSignal, page: (id: number, index: number) => void) {
    const sky = ++this.next;
    const cancel = () => this.port.postMessage({ cancelSky: sky } satisfies Asked);
    return new Promise<{ id: number; result: Result<void, ChipFault> }>(done => {
      this.skies.set(sky, { page: index => page(sky, index), done: result => {
        signal.removeEventListener('abort', cancel);
        done({ id: sky, result });
      } });
      const sent = attempt(() => this.port.postMessage({ sky, ask } satisfies Asked, move), chipFault);
      if (!sent.ok) { this.skies.delete(sky); done({ id: sky, result: sent }); }
      else if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, { once: true });
    });
  }
  open(program: string): void {
    if (this.asked.has(program)) return;
    this.asked.add(program);
    this.port.postMessage({ open: program } satisfies Asked);
  }
  has(program: string): boolean { return this.opened.has(program); }
  estimateMs(program: string): number | undefined { return this.times.get(program); }
  make(program: string, ask: object, errorPx: number): Promise<Result<ChipMade, ChipFault>> {
    const id = ++this.next;
    return new Promise(done => { this.waiting.set(id, { program, done }); this.port.postMessage({ id, program, ask, errorPx } satisfies Asked); });
  }
}

let chip: Chip | undefined;
export const chipNow = () => chip;
export const connectChip = (port: MessagePort | undefined) => { if (port) chip = new Chip(port); };
