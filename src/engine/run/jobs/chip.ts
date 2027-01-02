import { attemptAsync, failed, type Result } from '../../../core/result';
import { pieceBegins } from '../../../core/tape/pieces';
import { answering } from '../../../core/workers/spawn';
export interface ChipMade { readonly texels: ArrayBuffer; readonly chipMs?: number }
export interface ChipHand {
  readonly numbers?: Readonly<Record<string, number>>;
  open(program: string): Promise<void>;
  make(program: string, ask: object, errorPx: number): Promise<ChipMade>;
}
type Asked = { open: string } | { id: number; program: string; ask: object; errorPx: number };
type Told = { opened: string } | { id: number; reply: Result<ChipMade, ChipFault> };
export interface ChipFault { readonly kind: 'chip'; readonly why: string }
const chipFault = (cause: unknown): ChipFault => ({ kind: 'chip', why: String(cause) });

export function serveChip(port: MessagePort, hand: () => ChipHand | undefined) {
  const tell = (told: Told, move: Transferable[] = []) => { port.postMessage(told, move); };
  port.onmessage = answering(async ({ data }: MessageEvent<Asked>) => {
    const at = hand();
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
  private readonly opened = new Set<string>();
  private readonly asked = new Set<string>();
  private readonly waiting = new Map<number, { program: string; done(reply: Result<ChipMade, ChipFault>): void }>();
  private readonly times = new Map<string, number>();
  private next = 0;
  constructor(private readonly port: MessagePort) {
    port.onmessage = ({ data }: MessageEvent<Told>) => {
      pieceBegins('word of the chip');
      if ('opened' in data) { this.opened.add(data.opened); return; }
      const wish = this.waiting.get(data.id);
      if (!wish) return;
      this.waiting.delete(data.id);
      const { reply } = data;
      if (reply.ok && reply.value.chipMs !== undefined) this.times.set(wish.program, reply.value.chipMs);
      wish.done(reply);
    };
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
