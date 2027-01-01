import { attemptAsync, failed, type Result } from '../../../core/result';
import { answering } from '../../../core/workers/spawn';
export interface ChipHand { open(program: string): Promise<void>; make(program: string, ask: object, errorPx: number): Promise<ArrayBuffer> }
type Asked = { open: string } | { id: number; program: string; ask: object; errorPx: number };
type Told = { opened: string } | { id: number; reply: Result<ArrayBuffer, ChipFault> };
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
    tell({ id, reply }, reply.ok ? [reply.value] : []);
  });
}

export class Chip {
  private readonly opened = new Set<string>();
  private readonly asked = new Set<string>();
  private readonly waiting = new Map<number, (reply: Result<ArrayBuffer, ChipFault>) => void>();
  private next = 0;
  constructor(private readonly port: MessagePort) {
    port.onmessage = ({ data }: MessageEvent<Told>) => {
      if ('opened' in data) { this.opened.add(data.opened); return; }
      this.waiting.get(data.id)?.(data.reply);
      this.waiting.delete(data.id);
    };
  }
  has(program: string): boolean {
    if (!this.asked.has(program)) { this.asked.add(program); this.port.postMessage({ open: program } satisfies Asked); }
    return this.opened.has(program);
  }
  make(program: string, ask: object, errorPx: number): Promise<Result<ArrayBuffer, ChipFault>> {
    const id = ++this.next;
    return new Promise(done => { this.waiting.set(id, done); this.port.postMessage({ id, program, ask, errorPx } satisfies Asked); });
  }
}

let chip: Chip | undefined;
export const chipNow = () => chip;
export const connectChip = (port: MessagePort | undefined) => { if (port) chip = new Chip(port); };
