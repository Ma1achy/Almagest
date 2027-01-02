import { attempt } from '../../../core/result';
import { serveChip, type ChipHand } from './chip';
import { pieceBegins } from '../../../core/tape/pieces';
import { spawn } from '../../../core/workers/spawn';
import { browserShelf } from '../memory/held';
import type { PageWord, WorkPort, WorkState } from '../memory/port';

type FrameMessage<Reading, Opening, WebOpening, Beside> = Reading | Beside | { opened: Opening } | { webOpened: WebOpening } | { refused: string } | { openingFault: string } | { inquiryId: number; told: unknown } | { aside: number; told: unknown } | { wake: true; news?: unknown; behind?: boolean };

const isTransferablePort = (port: unknown): port is MessagePort =>
  typeof MessagePort !== 'undefined' ? port instanceof MessagePort : typeof (port as { close?: unknown } | undefined)?.close === 'function';

export class FrameWorker<Reading extends { reading: unknown; coarse: boolean }, Opening, WebOpening = never, Beside extends object = never> {
  readonly worker: Worker;
  private statePort?: MessagePort;
  private receiver?: (message: FrameMessage<Reading, Opening, WebOpening, Beside>) => void;
  private refused?: string;
  private early: FrameMessage<Reading, Opening, WebOpening, Beside>[] = [];
  private pending = false;
  private discard = false;
  chip?: ChipHand;

  constructor(private readonly parts: { worker(): Worker; learn(news: unknown): void }) {
    this.worker = spawn('Bare', () => parts.worker(), refused => this.receive({ refused }));
    this.worker.onmessage = ({ data }: MessageEvent<FrameMessage<Reading, Opening, WebOpening, Beside>>) => { pieceBegins(`word of the frame worker, ${'reading' in data ? 'answer' : Object.keys(data)[0]}`); this.receive(data); };
  }

  private receive(message: FrameMessage<Reading, Opening, WebOpening, Beside>) {
    if ('refused' in message) this.refused = message.refused;
    if ('reading' in message && !message.coarse) this.pending = false;
    if (this.discard && 'reading' in message) {
      this.discard = this.pending;
      if (!this.pending) this.receiver?.({ wake: true });
      return;
    }
    if (this.receiver) this.receiver(message);
    else if ('wake' in message) { if (message.news) this.parts.learn(message.news); } else if (!('refused' in message) && !('reading' in message)) this.early.push(message);
  }

  attach(receiver: (message: FrameMessage<Reading, Opening, WebOpening, Beside>) => void) {
    this.receiver = receiver;
    if (this.refused) receiver({ refused: this.refused });
    for (const message of this.early.splice(0)) receiver(message);
  }

  detach() {
    this.receiver = this.chip = undefined;
    this.discard = this.pending;
  }

  get draining() { return this.discard; }

  control(state: WorkState) { this.tell({ state }); }

  private tell(word: PageWord) {
    const sent = attempt(() => this.statePort?.postMessage(word), cause => ({ kind: 'work-control', cause } as const));
    if (!sent.ok) this.receive({ refused: 'Cannot change the worker state. ' + String(sent.error.cause) });
  }

  ask(question: object) { return attempt(() => { this.worker.postMessage(question); }, cause => ({ kind: 'frame-copy', cause } as const)); }

  send(request: object, state?: WorkState) {
    const opened: MessagePort[] = [];
    const channel = () => {
      const { port1, port2 } = new MessageChannel();
      if (!isTransferablePort(port2)) return;
      opened.push(port1, port2);
      return { port1, port2 };
    };
    const sent = attempt(() => {
      const saved = browserShelf();
      if (this.statePort || !saved && !state) { this.worker.postMessage(request); return; }
      const states = channel(), work = saved && channel(), chips = this.chip && channel();
      const link: WorkPort = { ...state && { workState: state }, ...states && { statePort: states.port2 }, ...work && { savedPort: work.port2 }, ...chips && { chipPort: chips.port2 } };
      if (chips) serveChip(chips.port1, () => this.chip);
      if (work) saved!.share(work.port1, shelfLost => { this.tell({ shelfLost }); });
      const ports = [states?.port2, work?.port2, chips?.port2].filter(port => port !== undefined);
      if (ports.length) this.worker.postMessage({ ...request, ...link }, ports); else this.worker.postMessage({ ...request, ...link });
      this.statePort = states?.port1;
    }, cause => ({ kind: 'frame-copy', cause } as const));
    if (!sent.ok) for (const port of opened) port.close();
    this.pending = sent.ok;
    return sent;
  }

  close() {
    this.statePort?.close?.();
    this.worker.terminate();
  }
}
